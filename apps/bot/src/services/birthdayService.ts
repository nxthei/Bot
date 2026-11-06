import { Client, Guild, TextChannel } from "discord.js";
import prisma from "@bot/database";

export const BIRTHDAY_DELIVERY_RETENTION_MS = 30 * 24 * 60 * 60 * 1000;

export function isValidBirthday(month: number, day: number): boolean {
  if (!Number.isInteger(month) || !Number.isInteger(day) || month < 1 || month > 12) {
    return false;
  }

  return day >= 1 && day <= new Date(Date.UTC(2000, month, 0)).getUTCDate();
}

export function getLocalDateParts(date: Date, timezone: string) {
  const parts = new Intl.DateTimeFormat("en", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));

  return {
    year: Number(values.year),
    month: Number(values.month),
    day: Number(values.day),
    hour: Number(values.hour),
    minute: Number(values.minute),
  };
}

export async function processBirthdayAnnouncements(client: Client, now = new Date()): Promise<void> {
  const configs = await prisma.birthdayConfig.findMany({ where: { enabled: true } });

  for (const config of configs) {
    let localDate: ReturnType<typeof getLocalDateParts>;
    try {
      localDate = getLocalDateParts(now, config.timezone);
    } catch (error) {
      console.error(`[BirthdayService] Fuseau horaire invalide pour le serveur ${config.guildId}:`, error);
      continue;
    }

    if (localDate.hour !== 0 || localDate.minute > 2) continue;

    const guild = client.guilds.cache.get(config.guildId);
    if (!guild) continue;

    const channel = guild.channels.cache.get(config.channelId ?? "") as TextChannel | undefined;
    if (!channel || !channel.isTextBased() || !channel.isSendable()) {
      console.error(`[BirthdayService] Salon d'anniversaire indisponible pour le serveur ${guild.id}.`);
      continue;
    }

    const birthdays = await prisma.birthdayEntry.findMany({
      where: { guildId: guild.id, month: localDate.month, day: localDate.day },
    });

    for (const birthday of birthdays) {
      const delivery = await claimBirthdayDelivery(guild.id, birthday.userId, localDate.year);
      if (!delivery) continue;

      try {
        await channel.send({
          content: config.message
            .replaceAll("{user}", `<@${birthday.userId}>`)
            .replaceAll("{server}", guild.name),
          allowedMentions: { parse: [], users: [birthday.userId] },
        });
        await prisma.birthdayDelivery.update({
          where: { id: delivery.id },
          data: { sentAt: new Date() },
        });
      } catch (error) {
        console.error(
          `[BirthdayService] Impossible d'envoyer l'annonce d'anniversaire pour ${birthday.userId} sur ${guild.id}:`,
          error
        );
      }
    }
  }
}

export async function purgeExpiredBirthdayDeliveries(now = new Date()): Promise<number> {
  const result = await prisma.birthdayDelivery.deleteMany({
    where: {
      createdAt: {
        lte: new Date(now.getTime() - BIRTHDAY_DELIVERY_RETENTION_MS),
      },
    },
  });
  return result.count;
}

async function claimBirthdayDelivery(guildId: string, userId: string, year: number) {
  try {
    return await prisma.birthdayDelivery.create({
      data: { guildId, userId, year },
    });
  } catch (error) {
    if (typeof error === "object" && error !== null && "code" in error && error.code === "P2002") {
      return null;
    }
    throw error;
  }
}

export function startBirthdayScheduler(client: Client): () => void {
  let running = false;
  const timer = setInterval(() => {
    if (running) return;
    running = true;
    void processBirthdayAnnouncements(client)
      .catch((error: unknown) => {
        console.error("[BirthdayService] Échec du traitement des anniversaires:", error);
      })
      .finally(() => {
        running = false;
      });
  }, 60_000);
  timer.unref();
  let retentionRunning = false;
  const purgeExpiredDeliveries = () => {
    if (retentionRunning) return;
    retentionRunning = true;
    void purgeExpiredBirthdayDeliveries()
      .then((count) => {
        if (count > 0) {
          console.info(`[BirthdayService] Purge de ${count} marqueur(s) d'annonce expiré(s).`);
        }
      })
      .catch((error: unknown) => {
        console.error("[BirthdayService] Échec de la purge des marqueurs d'annonce expirés:", error);
      })
      .finally(() => {
        retentionRunning = false;
      });
  };
  const retentionTimer = setInterval(purgeExpiredDeliveries, 24 * 60 * 60 * 1000);
  retentionTimer.unref();
  purgeExpiredDeliveries();
  return () => {
    clearInterval(timer);
    clearInterval(retentionTimer);
  };
}

export function validateBirthdayTimezone(timezone: string): boolean {
  try {
    new Intl.DateTimeFormat("en", { timeZone: timezone });
    return true;
  } catch {
    return false;
  }
}

export async function ensureBirthdayConfig(guild: Guild): Promise<void> {
  await prisma.birthdayConfig.upsert({
    where: { guildId: guild.id },
    create: { guildId: guild.id },
    update: {},
  });
}
