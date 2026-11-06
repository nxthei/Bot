import {
  Client,
  GuildScheduledEvent,
  PartialGuildScheduledEvent,
  GuildScheduledEventStatus,
  User,
} from "discord.js";
import prisma from "@bot/database";

export const EVENT_REMINDER_WINDOW_MS = 60 * 60 * 1000;
export const EVENT_SUBSCRIPTION_RETENTION_MS = 30 * 24 * 60 * 60 * 1000;

export function isWithinEventReminderWindow(startAt: Date | null, now: Date): boolean {
  if (!startAt) return false;
  const untilStart = startAt.getTime() - now.getTime();
  return untilStart > 0 && untilStart <= EVENT_REMINDER_WINDOW_MS;
}

export async function onScheduledEventUserAdd(
  event: GuildScheduledEvent | PartialGuildScheduledEvent,
  user: User
): Promise<void> {
  const subscription = await prisma.scheduledEventSubscription.upsert({
    where: {
      guildId_eventId_userId: {
        guildId: event.guildId,
        eventId: event.id,
        userId: user.id,
      },
    },
    create: {
      guildId: event.guildId,
      eventId: event.id,
      userId: user.id,
      eventEndsAt: getEventRetentionDate(event),
      subscribed: true,
    },
    update: {
      subscribed: true,
      subscribedAt: new Date(),
      eventEndsAt: getEventRetentionDate(event),
    },
  });

  if (subscription.notifiedAt || subscription.initialAttemptedAt) return;
  const claim = await prisma.scheduledEventSubscription.updateMany({
    where: { id: subscription.id, subscribed: true, initialAttemptedAt: null, notifiedAt: null },
    data: { initialAttemptedAt: new Date() },
  });
  if (claim.count === 0) return;

  try {
    await user.send({
      content: `✅ Tu es intéressé(e) par l'événement **${event.name ?? "Événement Discord"}**. Début prévu : ${formatEventStart(event)}.`,
      allowedMentions: { parse: [] },
    });
    await prisma.scheduledEventSubscription.update({
      where: { id: subscription.id },
      data: { notifiedAt: new Date() },
    });
  } catch (error) {
    console.error(
      `[ScheduledEventNotifications] Impossible d'envoyer le MP d'inscription pour l'événement ${event.id} à ${user.id}:`,
      error
    );
  }
}

export async function onScheduledEventUserRemove(
  event: GuildScheduledEvent | PartialGuildScheduledEvent,
  user: User
): Promise<void> {
  await prisma.scheduledEventSubscription.updateMany({
    where: { guildId: event.guildId, eventId: event.id, userId: user.id },
    data: { subscribed: false },
  });
}

export async function onScheduledEventUpdate(
  event: GuildScheduledEvent | PartialGuildScheduledEvent
): Promise<void> {
  const eventEndsAt =
    event.status === GuildScheduledEventStatus.Canceled
      ? new Date()
      : getEventRetentionDate(event);
  if (!eventEndsAt) return;

  await prisma.scheduledEventSubscription.updateMany({
    where: { guildId: event.guildId, eventId: event.id },
    data: { eventEndsAt },
  });
}

export async function onScheduledEventDelete(
  event: GuildScheduledEvent | PartialGuildScheduledEvent,
  now = new Date()
): Promise<void> {
  await prisma.scheduledEventSubscription.updateMany({
    where: { guildId: event.guildId, eventId: event.id },
    data: { eventEndsAt: now },
  });
}

export async function purgeExpiredEventSubscriptions(
  now = new Date(),
  client?: Client
): Promise<number> {
  if (client) await populateMissingEventRetentionDates(client, now);
  const cutoff = new Date(now.getTime() - EVENT_SUBSCRIPTION_RETENTION_MS);
  const result = await prisma.scheduledEventSubscription.deleteMany({
    where: { eventEndsAt: { lte: cutoff } },
  });
  return result.count;
}

export async function processScheduledEventReminders(client: Client, now = new Date()): Promise<void> {
  const subscriptions = await prisma.scheduledEventSubscription.findMany({
    where: { subscribed: true, reminderAttemptedAt: null },
  });
  const groupedSubscriptions = new Map<string, typeof subscriptions>();

  for (const subscription of subscriptions) {
    const key = `${subscription.guildId}:${subscription.eventId}`;
    const group = groupedSubscriptions.get(key) ?? [];
    group.push(subscription);
    groupedSubscriptions.set(key, group);
  }

  for (const group of groupedSubscriptions.values()) {
    const subscription = group[0];
    const guild = client.guilds.cache.get(subscription.guildId);
    if (!guild) continue;

    let event: GuildScheduledEvent;
    try {
      event = await guild.scheduledEvents.fetch(subscription.eventId);
    } catch (error) {
      console.error(
        `[ScheduledEventNotifications] Impossible de récupérer l'événement ${subscription.eventId} du serveur ${guild.id}:`,
        error
      );
      continue;
    }

    if (
      event.status !== GuildScheduledEventStatus.Scheduled ||
      !event.scheduledStartAt ||
      event.scheduledStartAt.getTime() <= now.getTime()
    ) {
      await prisma.scheduledEventSubscription.updateMany({
        where: {
          guildId: subscription.guildId,
          eventId: subscription.eventId,
          subscribed: true,
          reminderAttemptedAt: null,
        },
        data: { reminderAttemptedAt: now },
      });
      continue;
    }

    if (!isWithinEventReminderWindow(event.scheduledStartAt, now)) {
      continue;
    }

    for (const interestedMember of group) {
      const claim = await prisma.scheduledEventSubscription.updateMany({
        where: {
          id: interestedMember.id,
          subscribed: true,
          reminderAttemptedAt: null,
        },
        data: { reminderAttemptedAt: now },
      });
      if (claim.count === 0) continue;

      try {
        const user = await client.users.fetch(interestedMember.userId);
        await user.send({
          content: `⏰ L'événement **${event.name}** commence dans moins d'une heure.`,
          allowedMentions: { parse: [] },
        });
        await prisma.scheduledEventSubscription.update({
          where: { id: interestedMember.id },
          data: { reminderSentAt: now },
        });
      } catch (error) {
        console.error(
          `[ScheduledEventNotifications] Impossible d'envoyer le rappel pour l'événement ${event.id} à ${interestedMember.userId}:`,
          error
        );
      }
    }
  }
}

export function startScheduledEventReminderScheduler(client: Client): () => void {
  let running = false;
  const timer = setInterval(() => {
    if (running) return;
    running = true;
    void processScheduledEventReminders(client)
      .catch((error: unknown) => {
        console.error("[ScheduledEventNotifications] Échec du traitement des rappels:", error);
      })
      .finally(() => {
        running = false;
      });
  }, 60_000);
  timer.unref();
  return () => clearInterval(timer);
}

export function startEventSubscriptionPurgeScheduler(client: Client): () => void {
  const runPurge = () => {
    void purgeExpiredEventSubscriptions(new Date(), client)
      .then((count) => {
        if (count > 0) {
          console.info(`[ScheduledEventNotifications] Purge de ${count} abonnement(s) expiré(s).`);
        }
      })
      .catch((error: unknown) => {
        console.error("[ScheduledEventNotifications] Échec de la purge des abonnements expirés:", error);
      });
  };
  const timer = setInterval(runPurge, 24 * 60 * 60 * 1000);
  timer.unref();
  runPurge();
  return () => clearInterval(timer);
}

async function populateMissingEventRetentionDates(client: Client, now: Date): Promise<void> {
  const missingDates = await prisma.scheduledEventSubscription.findMany({
    where: { eventEndsAt: null },
    select: { id: true, guildId: true, eventId: true },
  });

  for (const subscription of missingDates) {
    const guild = client.guilds.cache.get(subscription.guildId);
    if (!guild) continue;

    try {
      const event = await guild.scheduledEvents.fetch(subscription.eventId);
      const eventEndsAt =
        event.status === GuildScheduledEventStatus.Canceled
          ? now
          : getEventRetentionDate(event);
      if (!eventEndsAt) continue;
      await prisma.scheduledEventSubscription.updateMany({
        where: { id: subscription.id, eventEndsAt: null },
        data: { eventEndsAt },
      });
    } catch (error) {
      console.error(
        `[ScheduledEventNotifications] Impossible de compléter la rétention de l'événement ${subscription.eventId} du serveur ${subscription.guildId}:`,
        error
      );
    }
  }
}

function formatEventStart(event: GuildScheduledEvent | PartialGuildScheduledEvent): string {
  return event.scheduledStartAt
    ? `<t:${Math.floor(event.scheduledStartAt.getTime() / 1000)}:F>`
    : "date à confirmer";
}

function getEventRetentionDate(
  event: GuildScheduledEvent | PartialGuildScheduledEvent
): Date | null {
  return event.scheduledEndAt ?? event.scheduledStartAt ?? null;
}
