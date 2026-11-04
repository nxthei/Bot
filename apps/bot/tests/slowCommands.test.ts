import assert from "node:assert/strict";
import { mock, test } from "node:test";

const calls: string[] = [];
let failLevelLookup = false;
const prismaMock = {
  userLevel: {
    findUnique: async () => {
      calls.push("db-find");
      if (failLevelLookup) throw new Error("Injected level lookup failure");
      return { xp: 100, level: 1, messagesCount: 10 };
    },
    count: async () => {
      calls.push("db-count");
      return 2;
    },
  },
};

mock.module("@bot/database", {
  exports: { default: prismaMock },
});

function makeInteraction() {
  const replies: Array<Record<string, unknown>> = [];
  const user = {
    id: "600000000000000001",
    tag: "Test#0001",
    username: "Test",
    bot: false,
    createdTimestamp: 1_700_000_000_000,
    displayAvatarURL: () => "https://example.invalid/avatar.png",
  };
  const interaction = {
    guild: {
      id: "100000000000000001",
      members: {
        fetch: async () => {
          calls.push("fetch-member");
          return null;
        },
      },
    },
    user,
    options: { getUser: () => null },
    deferReply: async () => {
      calls.push("defer");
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

  return { interaction: interaction as never, replies };
}

test("rank defers before database queries and edits its initial response", async () => {
  calls.length = 0;
  failLevelLookup = false;
  const { interaction, replies } = makeInteraction();
  const { rankCommand } = await import("../src/commands/leveling/rank");

  await rankCommand.execute(interaction, {} as never);

  assert.deepEqual(calls, ["defer", "db-find", "db-count", "edit"]);
  assert.ok(replies[0]?.embeds);
});

test("rank reports database failures through the deferred response", async () => {
  calls.length = 0;
  failLevelLookup = true;
  const originalError = console.error;
  console.error = () => undefined;
  try {
    const { interaction, replies } = makeInteraction();
    const { rankCommand } = await import("../src/commands/leveling/rank");

    await rankCommand.execute(interaction, {} as never);

    assert.deepEqual(calls, ["defer", "db-find", "edit"]);
    assert.match(String(replies[0]?.content), /Impossible de récupérer/);
  } finally {
    failLevelLookup = false;
    console.error = originalError;
  }
});

test("userinfo defers before fetching the guild member and edits its response", async () => {
  calls.length = 0;
  const { interaction, replies } = makeInteraction();
  const { userinfoCommand } = await import("../src/commands/general/userinfo");

  await userinfoCommand.execute(interaction, {} as never);

  assert.deepEqual(calls, ["defer", "fetch-member", "edit"]);
  assert.ok(replies[0]?.embeds);
});
