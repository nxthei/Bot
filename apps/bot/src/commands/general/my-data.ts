import {
  ChatInputCommandInteraction,
  SlashCommandBuilder,
} from "discord.js";
import { Command, BotClient } from "../../client";
import { deleteOwnLevelProfile } from "../../services/privacyDataService";

export const myDataCommand: Command = {
  data: new SlashCommandBuilder()
    .setName("mes-donnees")
    .setDescription("Gérer vos données de niveaux dans ce serveur")
    .addSubcommand((subcommand) =>
      subcommand
        .setName("supprimer-xp")
        .setDescription("Effacer votre profil de niveau et votre score XP sur ce serveur")
    ),

  async execute(interaction: ChatInputCommandInteraction, _client: BotClient) {
    if (!interaction.guild) {
      await interaction.reply({
        content: "Cette commande doit être utilisée dans un serveur.",
        ephemeral: true,
      });
      return;
    }

    await interaction.deferReply({ ephemeral: true });
    try {
      const deletedProfiles = await deleteOwnLevelProfile(
        interaction.guild.id,
        interaction.user.id
      );
      await interaction.editReply(
        deletedProfiles > 0
          ? "✅ Ton profil XP a été supprimé dans ce serveur."
          : "Tu n'as pas de profil XP enregistré dans ce serveur."
      );
    } catch (error) {
      console.error(`[MyDataCommand] Échec de la suppression du profil XP de ${interaction.user.id}:`, error);
      await interaction.editReply("❌ Impossible de supprimer ton profil XP pour le moment.");
    }
  },
};
