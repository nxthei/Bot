import {
  ChatInputCommandInteraction,
  PermissionFlagsBits,
  SlashCommandBuilder,
} from "discord.js";
import { Command, BotClient } from "../../client";
import { deleteMemberDataForGuild } from "../../services/privacyDataService";

export const privacyDataCommand: Command = {
  data: new SlashCommandBuilder()
    .setName("donnees")
    .setDescription("Gérer les données d'un membre de ce serveur")
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
    .addSubcommand((subcommand) =>
      subcommand
        .setName("supprimer")
        .setDescription("Supprimer les données supprimables d'un membre dans ce serveur")
        .addUserOption((option) =>
          option
            .setName("membre")
            .setDescription("Membre concerné par la demande")
            .setRequired(true)
        )
    ),

  async execute(interaction: ChatInputCommandInteraction, _client: BotClient) {
    if (!interaction.guild) {
      await interaction.reply({
        content: "Cette commande doit être utilisée dans un serveur.",
        ephemeral: true,
      });
      return;
    }

    if (!interaction.memberPermissions?.has(PermissionFlagsBits.Administrator)) {
      await interaction.reply({
        content: "❌ Seuls les administrateurs peuvent supprimer les données d'un membre.",
        ephemeral: true,
      });
      return;
    }

    await interaction.deferReply({ ephemeral: true });
    const member = interaction.options.getUser("membre", true);
    try {
      const deleted = await deleteMemberDataForGuild(interaction.guild.id, member.id);
      await interaction.editReply({
        content: [
          `✅ Données supprimées pour <@${member.id}> dans ce serveur :`,
          `• profil XP : ${deleted.levelProfiles}`,
          `• anniversaires et annonces : ${deleted.birthdays + deleted.birthdayDeliveries}`,
          `• abonnements aux événements : ${deleted.eventSubscriptions}`,
          `• sanctions concernant ce membre : ${deleted.sanctions}`,
          `• tickets fermés : ${deleted.closedTickets}`,
          "Les tickets encore ouverts et les messages déjà publiés dans Discord ne sont pas supprimés.",
        ].join("\n"),
        allowedMentions: { parse: [] },
      });
    } catch (error) {
      console.error(
        `[PrivacyDataCommand] Échec de la suppression des données du membre ${member.id} dans ${interaction.guild.id}:`,
        error
      );
      await interaction.editReply("❌ Impossible de supprimer les données demandées.");
    }
  },
};
