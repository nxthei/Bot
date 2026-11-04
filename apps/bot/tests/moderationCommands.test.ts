import assert from "node:assert/strict";
import { mock, test } from "node:test";

const calls: string[] = [];
let failSanctionCreate = false;
const prismaMock = {
  sanction: {
    create: async () => {
      calls.push("db-create");
      if (failSanctionCreate) throw new Error("Injected database failure");
      return {};
    },
    count: async () => {
      calls.push("db-count");
      return 1;
    },
    findMany: async () => {
      calls.push("db-find-many");
      return [];
    },
  },
  logConfig: {
    findUnique: async () => {
      calls.push("db-log-config");
      return null;
    },
  },
};

mock.module("@bot/database", {
  exports: { default: prismaMock },
});

const MODERATOR_ID = "500000000000000001";
const TARGET_ID = "600000000000000001";

function makeInteraction() {
  const replies: Array<Record<string, unknown>> = [];
  const targetUser = {
    id: TARGET_ID,
    tag: "Target#0001",
    username: "Target",
    bot: false,
    displayAvatarURL: () => "https://example.invalid/avatar.png",
    send: async () => {
      calls.push("send-dm");
    },
  };
  const member = {
    id: TARGET_ID,
    bannable: true,
    kickable: true,
    moderatable: true,
    roles: {
      highest: { comparePositionTo: () => 1 },
    },
    kick: async () => {
      calls.push("kick");
    },
    timeout: async () => {
      calls.push("timeout");
    },
  };
  const moderator = {
    id: MODERATOR_ID,
    permissions: { has: () => false },
    roles: { highest: {} },
  };
  const guild = {
    id: "100000000000000001",
    ownerId: MODERATOR_ID,
    name: "Test guild",
    members: {
      fetch: async (id: string) => {
        calls.push(id === TARGET_ID ? "fetch-target" : "fetch-moderator");
        return id === TARGET_ID ? member : moderator;
      },
      ban: async () => {
        calls.push("ban");
      },
    },
    channels: { cache: new Map() },
  };
  const interaction = {
    guild,
    user: {
      id: MODERATOR_ID,
      tag: "Moderator#0001",
      username: "Moderator",
    },
    options: {
      getUser: () => targetUser,
      getString: () => "Test reason",
      getInteger: () => 60,
    },
    deferReply: async (options?: unknown) => {
      calls.push("defer");
      assert.deepEqual(options, { ephemeral: true });
    },
    editReply: async (payload: Record<string, unknown>) => {
      calls.push("edit");
      replies.push(payload);
      return payload;
    },
    reply: async (payload: Record<string, unknown>) => {
      calls.push("reply");
      replies.push(payload);
      return payload;
    },
  };

  return {
    interaction: interaction as never,
    replies,
  };
}

test("moderation commands defer before Discord and database work", async (t) => {
  const commands = [
    ["ban", async () => (await import("../src/commands/moderation/ban")).banCommand],
    ["kick", async () => (await import("../src/commands/moderation/kick")).kickCommand],
    ["timeout", async () => (await import("../src/commands/moderation/timeout")).timeoutCommand],
    ["warn", async () => (await import("../src/commands/moderation/warn")).warnCommand],
    ["warnings", async () => (await import("../src/commands/moderation/warnings")).warningsCommand],
  ] as const;

  for (const [name, loadCommand] of commands) {
    await t.test(name, async () => {
      calls.length = 0;
      failSanctionCreate = false;
      const { interaction, replies } = makeInteraction();
      const command = await loadCommand();

      await command.execute(interaction, {} as never);

      assert.equal(calls[0], "defer", "interaction must be deferred before remote or DB calls");
      assert.ok(calls.includes("edit"), "command result should edit its deferred response");
      assert.equal(calls.includes("reply"), false, "command must not issue a second initial response");
    });
  }
});

test("moderation database errors are reported by editing the deferred response", async () => {
  calls.length = 0;
  failSanctionCreate = true;
  const originalError = console.error;
  console.error = () => undefined;

  try {
    const { interaction, replies } = makeInteraction();
    const { warnCommand } = await import("../src/commands/moderation/warn");
    await warnCommand.execute(interaction, {} as never);

    assert.equal(calls[0], "defer");
    assert.equal(calls.filter((call) => call === "edit").length, 1);
    assert.equal(calls.includes("reply"), false);
    assert.match(String(replies[0]?.content), /erreur/i);
  } finally {
    failSanctionCreate = false;
    console.error = originalError;
  }
});
