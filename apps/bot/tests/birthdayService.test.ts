import assert from "node:assert/strict";
import { mock, test } from "node:test";
import type { Client } from "discord.js";

const configs: Array<Record<string, unknown>> = [];
const birthdays: Array<Record<string, unknown>> = [];
const deliveries = new Map<string, { id: string }>();
const sent: Array<Record<string, unknown>> = [];
let lastDeliveryCleanup: Record<string, unknown> | null = null;

const prismaMock = {
  birthdayConfig: {
    findMany: async () => configs,
    upsert: async () => undefined,
  },
  birthdayEntry: {
    findMany: async () => birthdays,
  },
  birthdayDelivery: {
    create: async ({ data }: { data: { guildId: string; userId: string; year: number } }) => {
      const key = `${data.guildId}:${data.userId}:${data.year}`;
      if (deliveries.has(key)) throw { code: "P2002" };
      const delivery = { id: key };
      deliveries.set(key, delivery);
      return delivery;
    },
    update: async () => undefined,
    deleteMany: async (input: Record<string, unknown>) => {
      lastDeliveryCleanup = input;
      return { count: 2 };
    },
  },
};

mock.module("@bot/database", { exports: { default: prismaMock } });

test("birthday date validation accepts leap day and rejects impossible dates", async () => {
  const { isValidBirthday } = await import("../src/services/birthdayService");
  assert.equal(isValidBirthday(2, 29), true);
  assert.equal(isValidBirthday(2, 30), false);
  assert.equal(isValidBirthday(13, 1), false);
});

test("birthday local date honors the configured server timezone", async () => {
  const { getLocalDateParts } = await import("../src/services/birthdayService");
  assert.deepEqual(
    getLocalDateParts(new Date("2026-03-29T22:00:00.000Z"), "Europe/Paris"),
    { year: 2026, month: 3, day: 30, hour: 0, minute: 0 }
  );
});

test("birthday anti-duplicate markers expire 30 days after creation", async () => {
  const { purgeExpiredBirthdayDeliveries } = await import("../src/services/birthdayService");
  const now = new Date("2026-12-10T12:00:00.000Z");

  assert.equal(await purgeExpiredBirthdayDeliveries(now), 2);
  assert.deepEqual(lastDeliveryCleanup, {
    where: { createdAt: { lte: new Date("2026-11-10T12:00:00.000Z") } },
  });
});

test("birthday announcement is sent once with only the intended member mention", async () => {
  configs.splice(0, configs.length, {
    guildId: "100000000000000001",
    enabled: true,
    timezone: "Europe/Paris",
    channelId: "200000000000000001",
    message: "Bon anniversaire {user} sur {server}",
  });
  birthdays.splice(0, birthdays.length, {
    guildId: "100000000000000001",
    userId: "600000000000000001",
    month: 3,
    day: 30,
  });
  deliveries.clear();
  sent.length = 0;

  const channel = {
    isTextBased: () => true,
    isSendable: () => true,
    send: async (payload: Record<string, unknown>) => {
      sent.push(payload);
    },
  };
  const guild = {
    id: "100000000000000001",
    name: "Test guild",
    channels: { cache: new Map([["200000000000000001", channel]]) },
  };
  const client = {
    guilds: { cache: new Map([[guild.id, guild]]) },
  } as unknown as Client;
  const { processBirthdayAnnouncements } = await import("../src/services/birthdayService");
  const now = new Date("2026-03-29T22:00:00.000Z");

  await processBirthdayAnnouncements(client, now);
  await processBirthdayAnnouncements(client, now);

  assert.equal(sent.length, 1);
  assert.equal(sent[0].content, "Bon anniversaire <@600000000000000001> sur Test guild");
  assert.deepEqual(sent[0].allowedMentions, {
    parse: [],
    users: ["600000000000000001"],
  });
});
