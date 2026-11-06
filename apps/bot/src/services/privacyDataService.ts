import prisma from "@bot/database";

export async function deleteOwnLevelProfile(guildId: string, userId: string): Promise<number> {
  const result = await prisma.userLevel.deleteMany({ where: { guildId, userId } });
  return result.count;
}

export interface DeletedMemberDataCounts {
  birthdays: number;
  birthdayDeliveries: number;
  levelProfiles: number;
  eventSubscriptions: number;
  sanctions: number;
  closedTickets: number;
}

export async function deleteMemberDataForGuild(
  guildId: string,
  userId: string
): Promise<DeletedMemberDataCounts> {
  return prisma.$transaction(async (transaction) => {
    const [birthdays, birthdayDeliveries, levelProfiles, eventSubscriptions, sanctions, closedTickets] =
      await Promise.all([
        transaction.birthdayEntry.deleteMany({ where: { guildId, userId } }),
        transaction.birthdayDelivery.deleteMany({ where: { guildId, userId } }),
        transaction.userLevel.deleteMany({ where: { guildId, userId } }),
        transaction.scheduledEventSubscription.deleteMany({ where: { guildId, userId } }),
        transaction.sanction.deleteMany({
          where: { guildId, OR: [{ userId }, { moderatorId: userId }] },
        }),
        transaction.ticket.deleteMany({
          where: { guildId, userId, status: "CLOSED" },
        }),
      ]);

    return {
      birthdays: birthdays.count,
      birthdayDeliveries: birthdayDeliveries.count,
      levelProfiles: levelProfiles.count,
      eventSubscriptions: eventSubscriptions.count,
      sanctions: sanctions.count,
      closedTickets: closedTickets.count,
    };
  });
}
