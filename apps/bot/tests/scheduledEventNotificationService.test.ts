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
const prismaMock = {
  scheduledEventSubscription: {
    upsert: async () => subscription,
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
