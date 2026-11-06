import {
  ChannelType,
  ChatInputCommandInteraction,
  PermissionFlagsBits,
  SlashCommandBuilder,
} from "discord.js";
import { Command, BotClient } from "../../client";
import {
  ensureBirthdayConfig,
  isValidBirthday,
  validateBirthdayTimezone,
} from "../../services/birthdayService";
import prisma from "@bot/database";

export const birthdayCommand: Command = {
  data: new SlashCommandBuilder()
    .setName("anniversaire")
    .setDescription("Gérer les anniversaires du serveur")
    .addSubcommand((subcommand) =>
      subcommand
        .setName("inscrire")
        .setDescription("Enregistrer votre anniversaire (jour et mois uniquement)")
        .addIntegerOption((option) =>
          option.setName("jour").setDescription("Jour de naissance").setMinValue(1).setMaxValue(31).setRequired(true)
        )
        .addIntegerOption((option) =>
          option.setName("mois").setDescription("Mois de naissance").setMinValue(1).setMaxValue(12).setRequired(true)
        )
    )
    .addSubcommand((subcommand) =>
      subcommand.setName("retirer").setDescription("Supprimer votre anniversaire enregistré")
    )
    .addSubcommand((subcommand) =>
      subcommand.setName("desactiver").setDescription("Désactiver les annonces d'anniversaire (administrateurs)")
    )
    .addSubcommand((subcommand) =>
      subcommand
        .setName("configurer")
        .setDescription("Configurer les annonces d'anniversaire (administrateurs)")
        .addChannelOption((option) =>
          option
            .setName("salon")
            .setDescription("Salon des annonces")
            .addChannelTypes(ChannelType.GuildText)
            .setRequired(true)
        )
        .addStringOption((option) =>
          option
            .setName("fuseau")
            .setDescription("Fuseau IANA, par exemple Europe/Paris")
            .setRequired(true)
        )
        .addStringOption((option) =>
          option
            .setName("message")
            .setDescription("Message; variables disponibles : {user}, {server}")
            .setMaxLength(1000)
            .setRequired(true)
        )
    ),

  async execute(interaction: ChatInputCommandInteraction, _client: BotClient) {
    if (!interaction.guild) {
      await interaction.reply({ content: "Cette commande doit être utilisée dans un serveur.", ephemeral: true });
      return;
    }

    await interaction.deferReply({ ephemeral: true });
    const subcommand = interaction.options.getSubcommand();
    try {
      if (subcommand === "inscrire") {
        const month = interaction.options.getInteger("mois", true);
        const day = interaction.options.getInteger("jour", true);
        if (!isValidBirthday(month, day)) {
          await interaction.editReply("Cette date n'existe pas. Le 29 février est accepté.");
          return;
        }

        await prisma.birthdayEntry.upsert({
          where: { guildId_userId: { guildId: interaction.guild.id, userId: interaction.user.id } },
          create: { guildId: interaction.guild.id, userId: interaction.user.id, month, day },
          update: { month, day },
        });
        await interaction.editReply("✅ Ton anniversaire (jour/mois uniquement) est enregistré.");
        return;
      }

      if (subcommand === "retirer") {
        await prisma.$transaction([
          prisma.birthdayEntry.deleteMany({
            where: { guildId: interaction.guild.id, userId: interaction.user.id },
          }),
          prisma.birthdayDelivery.deleteMany({
            where: { guildId: interaction.guild.id, userId: interaction.user.id },
          }),
        ]);
        await interaction.editReply("✅ Ton anniversaire a été supprimé.");
        return;
      }

      if (!interaction.memberPermissions?.has(PermissionFlagsBits.Administrator)) {
        await interaction.editReply("❌ Seuls les administrateurs peuvent configurer les annonces.");
        return;
      }

      if (subcommand === "desactiver") {
        await prisma.birthdayConfig.updateMany({
          where: { guildId: interaction.guild.id },
          data: { enabled: false },
        });
        await interaction.editReply("✅ Les annonces d'anniversaire sont désactivées.");
        return;
      }

      const channel = interaction.options.getChannel("salon", true);
      const timezone = interaction.options.getString("fuseau", true);
      const message = interaction.options.getString("message", true);
      if (channel.type !== ChannelType.GuildText) {
        await interaction.editReply("❌ Choisis un salon textuel.");
        return;
      }
      if (!validateBirthdayTimezone(timezone)) {
        await interaction.editReply("❌ Ce fuseau horaire IANA est invalide.");
        return;
      }

      await ensureBirthdayConfig(interaction.guild);
      await prisma.birthdayConfig.update({
        where: { guildId: interaction.guild.id },
        data: { enabled: true, channelId: channel.id, timezone, message },
      });
      await interaction.editReply(`✅ Les annonces seront publiées à minuit (${timezone}) dans <#${channel.id}>.`);
    } catch (error) {
      console.error(`[BirthdayCommand] Échec de la sous-commande ${subcommand}:`, error);
      await interaction.editReply("❌ Impossible d'enregistrer cette configuration.");
    }
  },
};
