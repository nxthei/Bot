import {
  AuditLogEvent,
  EmbedBuilder,
  GuildAuditLogsEntry,
  Message,
  PartialMessage,
  PermissionFlagsBits,
} from "discord.js";
import { LogService } from "../services/logService";

interface DeleteAuditCandidate {
  createdTimestamp: number;
  targetId: string | null;
  executorId: string | null;
  channelId: string | null;
  count: number | null;
}

export function findDeleteExecutor(
  entries: readonly DeleteAuditCandidate[],
  authorId: string,
  channelId: string,
  deletedAt: number,
  maxAgeMs = 5_000
): string | null {
  const matches = entries.filter(
    (entry) =>
      entry.executorId &&
      entry.targetId === authorId &&
      entry.channelId === channelId &&
      entry.count === 1 &&
      deletedAt >= entry.createdTimestamp &&
      deletedAt - entry.createdTimestamp <= maxAgeMs
  );
  return matches.length === 1 ? matches[0].executorId : null;
}

export async function onMessageDelete(message: Message | PartialMessage) {
  if (!message.guild || message.author?.bot) return;

  const content = message.content ? message.content.slice(0, 1024) : "*Contenu indisponible (message ancien ou média uniquement)*";
  const deletedBy = await findRecentDeleteExecutor(message);

  const embed = new EmbedBuilder()
    .setTitle("🗑️ Message supprimé")
    .setColor(0xED4245)
    .addFields(
      { name: "Auteur", value: message.author ? `${message.author.tag} (<@${message.author.id}>)` : "Inconnu", inline: true },
      {
        name: "Auteur possible de la suppression",
        value: deletedBy ? `<@${deletedBy}> (correspondance unique probable)` : "Indéterminé",
        inline: true,
      },
      { name: "Salon", value: `<#${message.channel.id}>`, inline: true },
      { name: "Contenu", value: content, inline: false }
    )
    .setTimestamp();

  await LogService.sendLog(message.guild, "message", embed);
}

async function findRecentDeleteExecutor(message: Message | PartialMessage): Promise<string | null> {
  const guild = message.guild;
  const authorId = message.author?.id;
  if (!guild || !authorId || !guild.members.me?.permissions.has(PermissionFlagsBits.ViewAuditLog)) {
    return null;
  }

  try {
    const auditLogs = await guild.fetchAuditLogs({ type: AuditLogEvent.MessageDelete, limit: 10 });
    const candidates = [...auditLogs.entries.values()].map(toDeleteAuditCandidate);
    return findDeleteExecutor(candidates, authorId, message.channelId, Date.now());
  } catch (error) {
    console.warn(`[MessageDelete] Lecture de l'audit log impossible sur le serveur ${guild.id}:`, error);
    return null;
  }
}

function toDeleteAuditCandidate(entry: GuildAuditLogsEntry): DeleteAuditCandidate {
  const extra = entry.extra as { channel?: { id?: string } | null; count?: number } | null;
  const target = entry.target;
  const targetId = target && "id" in target && typeof target.id === "string" ? target.id : null;
  return {
    createdTimestamp: entry.createdTimestamp,
    targetId,
    executorId: entry.executor?.id ?? null,
    channelId: extra?.channel?.id ?? null,
    count: extra?.count ?? null,
  };
}
