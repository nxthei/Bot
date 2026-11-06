import {
  Client,
  PermissionFlagsBits,
  TextChannel,
  VoiceState,
} from "discord.js";
import prisma from "@bot/database";
import { LevelService } from "./levelService";

interface VoiceSession {
  channelId: string;
  lastXpAt: number;
  inactiveSince: number | null;
  movedToAfk: boolean;
}

const sessions = new Map<string, VoiceSession>();
const minute = 60_000;

function sessionKey(guildId: string, userId: string): string {
  return `${guildId}:${userId}`;
}

function isInactive(state: VoiceState): boolean {
  return (
    state.selfMute === true ||
    state.serverMute === true ||
    state.selfDeaf === true ||
    state.serverDeaf === true
  );
}

export function trackVoiceState(state: VoiceState, now = Date.now()): void {
  const key = sessionKey(state.guild.id, state.id);
  if (!state.channelId || state.member?.user.bot) {
    sessions.delete(key);
    return;
  }

  const inactive = isInactive(state);
  const existing = sessions.get(key);
  if (!existing || existing.channelId !== state.channelId) {
    sessions.set(key, {
      channelId: state.channelId,
      lastXpAt: now,
      inactiveSince: inactive ? now : null,
      movedToAfk: false,
    });
    return;
  }

  if (inactive && existing.inactiveSince === null) {
    existing.inactiveSince = now;
    existing.lastXpAt = now;
    existing.movedToAfk = false;
  } else if (!inactive && existing.inactiveSince !== null) {
    existing.inactiveSince = null;
    existing.lastXpAt = now;
    existing.movedToAfk = false;
  }
}

export async function processVoiceProgression(client: Client, now = Date.now()): Promise<void> {
  for (const guild of client.guilds.cache.values()) {
    const config = await prisma.levelConfig.findUnique({ where: { guildId: guild.id } });
    if (!config) continue;

    const ignoredChannels = parseIgnoredChannels(config.voiceIgnoredChannelIds, guild.id);
    for (const state of guild.voiceStates.cache.values()) {
      const member = state.member ?? guild.members.cache.get(state.id);
      if (!member || member.user.bot || !state.channelId) {
        sessions.delete(sessionKey(guild.id, state.id));
        continue;
      }

      trackVoiceState(state, now);
      const session = sessions.get(sessionKey(guild.id, state.id));
      if (!session) continue;

      if (isInactive(state)) {
        session.lastXpAt = now;
        if (session.inactiveSince === null) session.inactiveSince = now;
        await moveInactiveMember(state, session, config.voiceMoveEnabled, config.voiceMoveAfterMuteMinutes, now);
        continue;
      }

      session.inactiveSince = null;
      if (!config.voiceXpEnabled || !ignoredChannels || ignoredChannels.has(state.channelId)) {
        session.lastXpAt = now;
        continue;
      }

      const elapsedMinutes = Math.floor((now - session.lastXpAt) / minute);
      if (elapsedMinutes < 1) continue;
      session.lastXpAt += elapsedMinutes * minute;
      const xp = elapsedMinutes * config.voiceXpPerMinute;
      if (xp > 0) await awardVoiceXp(member, xp, config);
    }
  }
}

async function moveInactiveMember(
  state: VoiceState,
  session: VoiceSession,
  enabled: boolean,
  durationMinutes: number,
  now: number
): Promise<void> {
  if (
    !enabled ||
    session.movedToAfk ||
    session.inactiveSince === null ||
    now - session.inactiveSince < durationMinutes * minute
  ) {
    return;
  }

  const afkChannelId = state.guild.afkChannelId;
  if (!afkChannelId) {
    session.movedToAfk = true;
    console.warn(`[VoiceProgression] Aucun salon AFK configuré pour le serveur ${state.guild.id}.`);
    return;
  }
  if (afkChannelId === state.channelId) {
    session.movedToAfk = true;
    return;
  }

  const botMember = state.guild.members.me;
  if (!botMember?.permissions.has(PermissionFlagsBits.MoveMembers)) {
    session.movedToAfk = true;
    console.error(`[VoiceProgression] Permission MoveMembers manquante sur le serveur ${state.guild.id}.`);
    return;
  }

  try {
    await state.setChannel(afkChannelId, "Déplacement après une période continue de mute/deaf");
    session.movedToAfk = true;
  } catch (error) {
    session.movedToAfk = true;
    console.error(`[VoiceProgression] Échec du déplacement de ${state.id} sur ${state.guild.id}:`, error);
  }
}

async function awardVoiceXp(
  member: NonNullable<VoiceState["member"]>,
  xp: number,
  config: NonNullable<Awaited<ReturnType<typeof prisma.levelConfig.findUnique>>>
): Promise<void> {
  const guildId = member.guild.id;
  const userId = member.id;
  const existing = await prisma.userLevel.findUnique({
    where: { guildId_userId: { guildId, userId } },
  });
  const oldLevel = existing?.level ?? 0;
  const userLevel = await prisma.userLevel.upsert({
    where: { guildId_userId: { guildId, userId } },
    create: {
      guildId,
      userId,
      userTag: member.user.tag,
      avatarUrl: member.displayAvatarURL(),
      xp,
      level: LevelService.getLevelFromXp(xp),
      messagesCount: 0,
    },
    update: {
      xp: { increment: xp },
      userTag: member.user.tag,
      avatarUrl: member.displayAvatarURL(),
    },
  });
  const newLevel = LevelService.getLevelFromXp(userLevel.xp);
  if (newLevel !== userLevel.level) {
    await prisma.userLevel.update({ where: { id: userLevel.id }, data: { level: newLevel } });
  }

  if (newLevel > oldLevel && config.announceChannelId) {
    const channel = member.guild.channels.cache.get(config.announceChannelId) as TextChannel | undefined;
    if (channel?.isTextBased() && channel.isSendable()) {
      const message = (config.announceMessage || "Bravo {user} ! Tu as atteint le niveau **{level}** ! 🎉")
        .replace("{user}", `<@${userId}>`)
        .replace("{level}", String(newLevel))
        .replace("{server}", member.guild.name);
      await channel.send({ content: message, allowedMentions: { parse: [], users: [userId] } });
    }
  }
}

function parseIgnoredChannels(serialized: string, guildId: string): Set<string> | null {
  try {
    const parsed: unknown = JSON.parse(serialized || "[]");
    if (Array.isArray(parsed) && parsed.every((id) => typeof id === "string")) {
      return new Set(parsed);
    }
  } catch (error) {
    console.error(`[VoiceProgression] Liste des salons ignorés invalide sur ${guildId}:`, error);
    return null;
  }
  console.error(`[VoiceProgression] Liste des salons ignorés invalide sur ${guildId}.`);
  return null;
}

export function startVoiceProgressionScheduler(client: Client): () => void {
  let running = false;
  const timer = setInterval(() => {
    if (running) return;
    running = true;
    void processVoiceProgression(client)
      .catch((error: unknown) => {
        console.error("[VoiceProgression] Échec du traitement vocal:", error);
      })
      .finally(() => {
        running = false;
      });
  }, minute);
  timer.unref();
  return () => clearInterval(timer);
}
