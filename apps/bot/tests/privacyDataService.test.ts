import assert from "node:assert/strict";
import { mock, test } from "node:test";
import type { ChatInputCommandInteraction } from "discord.js";
import type { BotClient } from "../src/client";

const calls: Array<{ model: string; where: Record<string, unknown> }> = [];
const counts: Record<string, number> = {
  birthdayEntry: 1,
  birthdayDelivery: 2,
  userLevel: 1,
  scheduledEventSubscription: 3,
  sanction: 4,
  ticket: 5,
};

function delegate(model: string) {
  return {
    deleteMany: async ({ where }: { where: Record<string, unknown> }) => {
      calls.push({ model, where });
      return { count: counts[model] };
    },
  };
}

const transaction = {
  birthdayEntry: delegate("birthdayEntry"),
  birthdayDelivery: delegate("birthdayDelivery"),
  userLevel: delegate("userLevel"),
  scheduledEventSubscription: delegate("scheduledEventSubscription"),
  sanction: delegate("sanction"),
  ticket: delegate("ticket"),
};
const prismaMock = {
  userLevel: delegate("userLevel"),
  $transaction: async <T>(callback: (tx: typeof transaction) => Promise<T>) => callback(transaction),
};

mock.module("@bot/database", { exports: { default: prismaMock } });

test("members can erase only their XP profile in the current guild", async () => {
  calls.length = 0;
  const { deleteOwnLevelProfile } = await import("../src/services/privacyDataService");

  const deleted = await deleteOwnLevelProfile("100000000000000401", "600000000000000401");

  assert.equal(deleted, 1);
  assert.deepEqual(calls, [
    {
      model: "userLevel",
      where: { guildId: "100000000000000401", userId: "600000000000000401" },
    },
  ]);
});

test("administrator erasure is guild-scoped and preserves active ticket metadata", async () => {
  calls.length = 0;
  const { deleteMemberDataForGuild } = await import("../src/services/privacyDataService");

  const deleted = await deleteMemberDataForGuild("100000000000000402", "600000000000000402");

  assert.deepEqual(deleted, {
    birthdays: 1,
    birthdayDeliveries: 2,
    levelProfiles: 1,
    eventSubscriptions: 3,
    sanctions: 4,
    closedTickets: 5,
  });
  assert.equal(calls.length, 6);
  assert.ok(calls.every(({ where }) => where.guildId === "100000000000000402"));
  assert.deepEqual(calls.find(({ model }) => model === "ticket")?.where, {
    guildId: "100000000000000402",
    userId: "600000000000000402",
    status: "CLOSED",
  });
  assert.deepEqual(calls.find(({ model }) => model === "sanction")?.where, {
    guildId: "100000000000000402",
    OR: [{ userId: "600000000000000402" }, { moderatorId: "600000000000000402" }],
  });
});

test("member data deletion command rejects non-administrators before database access", async () => {
  calls.length = 0;
  const { privacyDataCommand } = await import("../src/commands/moderation/privacy-data");
  const replies: Array<Record<string, unknown>> = [];
  const interaction = {
    guild: { id: "100000000000000403" },
    memberPermissions: { has: () => false },
    reply: async (payload: Record<string, unknown>) => {
      replies.push(payload);
    },
  } as unknown as ChatInputCommandInteraction;

  await privacyDataCommand.execute(interaction, {} as BotClient);

  assert.deepEqual(replies, [
    {
      content: "❌ Seuls les administrateurs peuvent supprimer les données d'un membre.",
      ephemeral: true,
    },
  ]);
  assert.equal(calls.length, 0);
});
