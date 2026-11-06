import assert from "node:assert/strict";
import { mock, test } from "node:test";
import type { GuildScheduledEvent, User } from "discord.js";

const subscription = {
  id: "subscription-row",
  subscribed: true,
  notifiedAt: null as Date | null,
  initialAttemptedAt: null as Date | null,
};
let updateCalls = 0;
let lastUpsertInput: Record<string, unknown> | null = null;
let lastDeleteManyInput: Record<string, unknown> | null = null;
const prismaMock = {
  scheduledEventSubscription: {
    upsert: async (input: Record<string, unknown>) => {
      lastUpsertInput = input;
      return subscription;
    },
    update: async ({ data }: { data: Record<string, Date> }) => {
      updateCalls++;
      Object.assign(subscription, data);
      return subscription;
    },
    updateMany: async ({ data }: { data: Record<string, unknown> }) => {
      if ("initialAttemptedAt" in data && subscription.initialAttemptedAt) return { count: 0 };
      Object.assign(subscription, data);
      return { count: 1 };
    },
    findMany: async () => [],
    deleteMany: async (input: Record<string, unknown>) => {
      lastDeleteManyInput = input;
      return { count: 2 };
    },
  },
};

mock.module("@bot/database", { exports: { default: prismaMock } });

test("event reminders are limited to the hour before a future start", async () => {
  const { isWithinEventReminderWindow } = await import(
    "../src/services/scheduledEventNotificationService"
  );
  const now = new Date("2026-11-05T12:00:00.000Z");
  assert.equal(isWithinEventReminderWindow(new Date("2026-11-05T12:30:00.000Z"), now), true);
  assert.equal(isWithinEventReminderWindow(new Date("2026-11-05T13:00:01.000Z"), now), false);
  assert.equal(isWithinEventReminderWindow(new Date("2026-11-05T11:59:00.000Z"), now), false);
  assert.equal(isWithinEventReminderWindow(null, now), false);
});

test("event subscription sends one initial DM and does not resend after re-subscription", async () => {
  subscription.subscribed = true;
  subscription.notifiedAt = null;
  subscription.initialAttemptedAt = null;
  updateCalls = 0;
  let dmCount = 0;
  const user = {
    id: "600000000000000201",
    send: async () => {
      dmCount++;
    },
  } as unknown as User;
  const event = {
    id: "800000000000000201",
    guildId: "100000000000000201",
    name: "Test event",
    scheduledStartAt: new Date("2026-11-06T12:00:00.000Z"),
  } as GuildScheduledEvent;
  const { onScheduledEventUserAdd } = await import(
    "../src/services/scheduledEventNotificationService"
  );

  await onScheduledEventUserAdd(event, user);
  await onScheduledEventUserAdd(event, user);

  assert.equal(dmCount, 1);
  assert.equal(subscription.notifiedAt instanceof Date, true);
  assert.equal(updateCalls, 1);
});

test("event subscriptions retain only the scheduled end date for 30-day cleanup", async () => {
  subscription.notifiedAt = null;
  subscription.initialAttemptedAt = null;
  const user = {
    id: "600000000000000203",
    send: async () => undefined,
  } as unknown as User;
  const endAt = new Date("2026-11-07T14:00:00.000Z");
  const event = {
    id: "800000000000000203",
    guildId: "100000000000000203",
    name: "Retention test event",
    scheduledStartAt: new Date("2026-11-07T12:00:00.000Z"),
    scheduledEndAt: endAt,
  } as GuildScheduledEvent;
  const { onScheduledEventUserAdd, purgeExpiredEventSubscriptions } = await import(
    "../src/services/scheduledEventNotificationService"
  );

  await onScheduledEventUserAdd(event, user);
  assert.equal(
    ((lastUpsertInput?.create as Record<string, unknown>).eventEndsAt as Date).getTime(),
    endAt.getTime()
  );

  const now = new Date("2026-12-10T12:00:00.000Z");
  assert.equal(await purgeExpiredEventSubscriptions(now), 2);
  assert.deepEqual(lastDeleteManyInput, {
    where: { eventEndsAt: { lte: new Date("2026-11-10T12:00:00.000Z") } },
  });
});

test("event unsubscription disables further event notifications", async () => {
  subscription.subscribed = true;
  const event = {
    id: "800000000000000202",
    guildId: "100000000000000202",
    name: "Test event",
  } as GuildScheduledEvent;
  const user = { id: "600000000000000202" } as User;
  const { onScheduledEventUserRemove } = await import(
    "../src/services/scheduledEventNotificationService"
  );

  await onScheduledEventUserRemove(event, user);
  assert.equal(subscription.subscribed, false);
});
