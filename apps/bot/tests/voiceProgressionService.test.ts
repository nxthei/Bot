import assert from "node:assert/strict";
import { mock, test } from "node:test";
import type { Client, VoiceState } from "discord.js";

const config = {
  voiceXpEnabled: true,
  voiceXpPerMinute: 4,
  voiceIgnoredChannelIds: "[]",
  voiceMoveEnabled: false,
  voiceMoveAfterMuteMinutes: 10,
  announceChannelId: null,
  announceMessage: "",
};
let updatedXp = 0;
const upsertInputs: Array<Record<string, unknown>> = [];
const prismaMock = {
  levelConfig: {
    findUnique: async () => config,
  },
  userLevel: {
    findUnique: async () => null,
    upsert: async ({ create }: { create: { xp: number } }) => {
      upsertInputs.push({ ...create });
      updatedXp += create.xp;
      return { id: "level-row", xp: updatedXp, level: 0 };
    },
    update: async () => undefined,
  },
};

mock.module("@bot/database", { exports: { default: prismaMock } });

function makeVoiceState(options: {
  guildId: string;
  userId: string;
  channelId: string;
  muted?: boolean;
  afkChannelId?: string | null;
}) {
  let movedTo: string | null = null;
  const member = {
    id: options.userId,
    user: { id: options.userId, tag: "member#0001", bot: false },
    displayAvatarURL: () => "https://example.invalid/avatar.png",
    guild: undefined as unknown,
  };
  const guild = {
    id: options.guildId,
    name: "Voice test guild",
    afkChannelId: options.afkChannelId ?? null,
    members: {
      cache: new Map([[options.userId, member]]),
      me: { permissions: { has: () => true } },
    },
    channels: { cache: new Map() },
  };
  member.guild = guild;
  const state = {
    id: options.userId,
    channelId: options.channelId,
    guild,
    member,
    selfMute: false,
    serverMute: options.muted ?? false,
    selfDeaf: false,
    serverDeaf: false,
    setChannel: async (channelId: string) => {
      movedTo = channelId;
    },
  };

  return {
    guild,
    state: state as unknown as VoiceState,
    movedTo: () => movedTo,
    client: {
      guilds: {
        cache: new Map([
          [
            options.guildId,
            {
              ...guild,
              voiceStates: { cache: new Map([[options.userId, state]]) },
            },
          ],
        ]),
      },
    } as unknown as Client,
  };
}

test("XP is awarded for full eligible voice minutes and not to muted members", async () => {
  updatedXp = 0;
  upsertInputs.length = 0;
  const fixture = makeVoiceState({
    guildId: "100000000000000101",
    userId: "600000000000000101",
    channelId: "200000000000000101",
  });
  const { processVoiceProgression } = await import("../src/services/voiceProgressionService");

  await processVoiceProgression(fixture.client, 1_000_000);
  await processVoiceProgression(fixture.client, 1_120_000);
  assert.equal(updatedXp, 8);

  const muted = makeVoiceState({
    guildId: "100000000000000102",
    userId: "600000000000000102",
    channelId: "200000000000000102",
    muted: true,
  });
  await processVoiceProgression(muted.client, 2_000_000);
  await processVoiceProgression(muted.client, 2_120_000);
  assert.equal(updatedXp, 8);
});

test("continuous mute/deaf moves a member to the configured AFK channel once", async () => {
  config.voiceMoveEnabled = true;
  config.voiceMoveAfterMuteMinutes = 2;
  const fixture = makeVoiceState({
    guildId: "100000000000000103",
    userId: "600000000000000103",
    channelId: "200000000000000103",
    muted: true,
    afkChannelId: "200000000000000199",
  });
  const { processVoiceProgression } = await import("../src/services/voiceProgressionService");

  await processVoiceProgression(fixture.client, 3_000_000);
  await processVoiceProgression(fixture.client, 3_120_000);
  await processVoiceProgression(fixture.client, 3_180_000);

  assert.equal(fixture.movedTo(), "200000000000000199");
});
