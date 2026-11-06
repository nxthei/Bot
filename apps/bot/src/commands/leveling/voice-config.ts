import {
  ChannelType,
  ChatInputCommandInteraction,
  PermissionFlagsBits,
  SlashCommandBuilder,
} from "discord.js";
import { Command, BotClient } from "../../client";
import prisma from "@bot/database";

export const voiceConfigCommand: Command = {
  data: new SlashCommandBuilder()
    .setName("vocal")
    .setDescription("Configurer l'XP et les salons vocaux")
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
    .addSubcommand((subcommand) =>
      subcommand
        .setName("configurer")
        .setDescription("Activer l'XP vocale et le déplacement après mute/deaf")
        .addBooleanOption((option) =>
          option.setName("xp_active").setDescription("Attribuer de l'XP par minute en vocal").setRequired(true)
        )
        .addIntegerOption((option) =>
          option
            .setName("xp_par_minute")
            .setDescription("XP attribuée par minute (1 à 100)")
            .setMinValue(1)
            .setMaxValue(100)
            .setRequired(true)
        )
        .addBooleanOption((option) =>
          option
            .setName("deplacement_actif")
            .setDescription("Déplacer après un mute/deaf continu vers le salon AFK")
            .setRequired(true)
        )
        .addIntegerOption((option) =>
          option
            .setName("delai_minutes")
            .setDescription("Délai avant le déplacement (1 à 1440 minutes)")
            .setMinValue(1)
            .setMaxValue(1440)
            .setRequired(true)
        )
    )
    .addSubcommand((subcommand) =>
      subcommand
        .setName("ignorer")
        .setDescription("Exclure un salon vocal de l'XP")
        .addChannelOption((option) =>
          option
            .setName("salon")
            .setDescription("Salon vocal à ignorer")
            .addChannelTypes(ChannelType.GuildVoice, ChannelType.GuildStageVoice)
            .setRequired(true)
        )
    )
    .addSubcommand((subcommand) =>
      subcommand
        .setName("autoriser")
        .setDescription("Autoriser de nouveau l'XP dans un salon")
        .addChannelOption((option) =>
          option
            .setName("salon")
            .setDescription("Salon vocal à autoriser")
            .addChannelTypes(ChannelType.GuildVoice, ChannelType.GuildStageVoice)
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
      if (subcommand === "configurer") {
        await prisma.levelConfig.upsert({
          where: { guildId: interaction.guild.id },
          create: {
            guildId: interaction.guild.id,
            voiceXpEnabled: interaction.options.getBoolean("xp_active", true),
            voiceXpPerMinute: interaction.options.getInteger("xp_par_minute", true),
            voiceMoveEnabled: interaction.options.getBoolean("deplacement_actif", true),
            voiceMoveAfterMuteMinutes: interaction.options.getInteger("delai_minutes", true),
          },
          update: {
            voiceXpEnabled: interaction.options.getBoolean("xp_active", true),
            voiceXpPerMinute: interaction.options.getInteger("xp_par_minute", true),
            voiceMoveEnabled: interaction.options.getBoolean("deplacement_actif", true),
            voiceMoveAfterMuteMinutes: interaction.options.getInteger("delai_minutes", true),
          },
        });
        await interaction.editReply("✅ Configuration vocale enregistrée.");
        return;
      }

      const channel = interaction.options.getChannel("salon", true);
      const config = await prisma.levelConfig.findUnique({ where: { guildId: interaction.guild.id } });
      const ignored: unknown = JSON.parse(config?.voiceIgnoredChannelIds || "[]");
      if (!Array.isArray(ignored) || !ignored.every((id) => typeof id === "string")) {
        throw new Error("La liste des salons vocaux ignorés en base est invalide.");
      }

      const channels = new Set(ignored);
      if (subcommand === "ignorer") channels.add(channel.id);
      else channels.delete(channel.id);
      await prisma.levelConfig.upsert({
        where: { guildId: interaction.guild.id },
        create: { guildId: interaction.guild.id, voiceIgnoredChannelIds: JSON.stringify([...channels]) },
        update: { voiceIgnoredChannelIds: JSON.stringify([...channels]) },
      });
      await interaction.editReply(
        subcommand === "ignorer"
          ? `✅ L'XP est désactivée dans <#${channel.id}>.`
          : `✅ L'XP est réactivée dans <#${channel.id}>.`
      );
    } catch (error) {
      console.error(`[VoiceConfigCommand] Échec de la sous-commande ${subcommand}:`, error);
      await interaction.editReply("❌ Impossible d'enregistrer la configuration vocale.");
    }
  },
};
