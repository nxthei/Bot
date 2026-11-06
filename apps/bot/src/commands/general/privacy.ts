import { ChatInputCommandInteraction, SlashCommandBuilder } from "discord.js";
import { Command, BotClient } from "../../client";

export const privacyCommand: Command = {
  data: new SlashCommandBuilder()
    .setName("confidentialite")
    .setDescription("Consulter les données enregistrées par Bloomera et leur gestion"),

  async execute(interaction: ChatInputCommandInteraction, _client: BotClient) {
    await interaction.reply({
      ephemeral: true,
      content: [
        "**Données Bloomera**",
        "• Les messages supprimés peuvent être publiés dans le salon de logs configuré; le bot n'en conserve pas de copie en base. Les messages déjà envoyés dans Discord ne sont pas purgés automatiquement.",
        "• Les sanctions et les métadonnées des tickets ne sont pas supprimées automatiquement. Un administrateur peut demander leur suppression ciblée avec `/donnees supprimer`.",
        "• Le profil XP conserve le score pendant l'utilisation du module, sans tag ni avatar. Utilise `/mes-donnees supprimer-xp` pour l'effacer dans ce serveur.",
        "• L'anniversaire est facultatif et limité au jour/mois; un marqueur anti-doublon lié à ton compte est supprimé après 30 jours. Utilise `/anniversaire retirer` pour effacer tes données.",
        "• Les abonnements aux événements sont conservés au plus 30 jours après leur date de fin prévue.",
        "Pour une demande concernant les sanctions ou les tickets, contacte un administrateur du serveur.",
      ].join("\n"),
      allowedMentions: { parse: [] },
    });
  },
};
