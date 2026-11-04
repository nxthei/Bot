import assert from "node:assert/strict";
import { test } from "node:test";
import { onInteractionCreate } from "../src/events/interactionCreate";

function makeRoleButton(options: {
  failDefer?: boolean;
  failRoleAdd?: boolean;
} = {}) {
  const calls: string[] = [];
  const replies: Array<Record<string, unknown>> = [];
  let deferred = false;
  const role = {
    id: "300000000000000001",
    name: "Member",
    managed: false,
    position: 1,
  };
  const member = {
    roles: {
      cache: { has: () => false },
      add: async () => {
        calls.push("add-role");
        if (options.failRoleAdd) throw new Error("Missing Permissions");
      },
      remove: async () => {
        calls.push("remove-role");
      },
    },
  };
  const guild = {
    id: "100000000000000001",
    roles: { cache: { get: (roleId: string) => roleId === role.id ? role : undefined } },
    members: {
      fetch: async () => {
        calls.push("fetch-member");
        return member;
      },
      fetchMe: async () => {
        calls.push("fetch-bot");
        return { roles: { highest: { position: 10 } } };
      },
    },
  };
  const interaction = {
    isChatInputCommand: () => false,
    isButton: () => true,
    customId: `reaction_role_${role.id}`,
    guild,
    channelId: "200000000000000001",
    message: { id: "400000000000000001" },
    user: { id: "500000000000000001" },
    get deferred() { return deferred; },
    get replied() { return false; },
    deferReply: async () => {
      calls.push("defer");
      if (options.failDefer) throw new Error("Unknown interaction");
      deferred = true;
    },
    editReply: async (payload: Record<string, unknown>) => {
      calls.push("edit");
      replies.push(payload);
      return payload;
    },
    reply: async (payload: Record<string, unknown>) => {
      calls.push("reply");
      replies.push(payload);
      if (options.failDefer) throw new Error("Unknown interaction");
      return payload;
    },
  };
  const client = {
    db: {
      reactionRole: {
        findFirst: async () => {
          assert.equal(deferred, true, "defer must happen before the database lookup");
          calls.push("db");
          return { id: "panel" };
        },
      },
    },
  };

  return {
    calls,
    replies,
    interaction: interaction as never,
    client: client as never,
  };
}

test("reaction-role button defers before Discord and database work", async () => {
  const fixture = makeRoleButton();

  await onInteractionCreate(fixture.interaction, fixture.client);

  assert.deepEqual(fixture.calls, [
    "defer",
    "db",
    "fetch-member",
    "fetch-bot",
    "add-role",
    "edit",
  ]);
  assert.match(String(fixture.replies[0]?.content), /attribué/);
  assert.equal(fixture.calls.includes("reply"), false);
});

test("reaction-role button reports permission errors by editing the deferred reply once", async () => {
  const fixture = makeRoleButton({ failRoleAdd: true });
  const originalError = console.error;
  const logs: unknown[][] = [];
  console.error = (...args: unknown[]) => {
    logs.push(args);
  };

  try {
    await onInteractionCreate(fixture.interaction, fixture.client);
  } finally {
    console.error = originalError;
  }

  assert.equal(fixture.calls.filter((call) => call === "edit").length, 1);
  assert.equal(fixture.calls.includes("reply"), false);
  assert.match(String(fixture.replies[0]?.content), /permissions et la hiérarchie/);
  assert.equal(logs.length, 1);
});

test("expired reaction-role interaction is logged without throwing or retrying a response", async () => {
  const fixture = makeRoleButton({ failDefer: true });
  const originalError = console.error;
  const logs: unknown[][] = [];
  console.error = (...args: unknown[]) => {
    logs.push(args);
  };

  try {
    await assert.doesNotReject(
      onInteractionCreate(fixture.interaction, fixture.client)
    );
  } finally {
    console.error = originalError;
  }

  assert.deepEqual(fixture.calls, ["defer", "reply"]);
  assert.equal(logs.length, 2, "log both the expired interaction and failed fallback response");
});
