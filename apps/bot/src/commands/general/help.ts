import { SlashCommandBuilder, ChatInputCommandInteraction, EmbedBuilder } from "discord.js";
import { Command, BotClient } from "../../client";

export const helpCommand: Command = {
  data: new SlashCommandBuilder()
    .setName("help")
    .setDescription("Afficher la liste des commandes et des modules disponibles"),

  async execute(interaction: ChatInputCommandInteraction, client: BotClient) {
    const embed = new EmbedBuilder()
      .setTitle("🤖 Menu d'aide du Bot")
      .setDescription(
        "Plusieurs modules sont configurables depuis le **Dashboard Web** ; d'autres se règlent avec les commandes ci-dessous."
      )
      .setColor(0x5865F2)
      .addFields(
        {
          name: "🛡️ Modération",
          value:
            "`/ban` : Bannir un membre\n`/kick` : Expulser un membre\n`/timeout` : Rendre muet temporairement\n`/warn` : Avertir un membre\n`/warnings` : Historique des avertissements\n`/clear` : Supprimer des messages",
        },
        {
          name: "📩 Support & Tickets",
          value: "`/ticket-setup` : Configurer et déployer le panneau d'ouverture de tickets",
        },
        {
          name: "🏆 Niveaux & XP",
          value:
            "`/rank` : Afficher son niveau et sa progression\n`/leaderboard` : Afficher les meilleurs membres\n`/vocal` : Configurer l'XP vocale et les salons exclus (administrateurs)",
        },
        {
          name: "🎂 Anniversaires",
          value:
            "`/anniversaire inscrire` : Enregistrer jour/mois\n`/anniversaire retirer` : Supprimer ses données\n`/anniversaire configurer` : Configurer le salon, le fuseau et le message (administrateurs)",
        },
        {
          name: "🎭 Rôles & Boutons",
          value: "`/reactionrole-setup` : Créer un panneau d'auto-attribution de rôle avec bouton",
        },
        {
          name: "ℹ️ Général",
          value: "`/ping` : Latence du bot\n`/serverinfo` : Informations du serveur\n`/userinfo` : Profil d'un membre\n`/confidentialite` : Informations sur les données enregistrées\n`/mes-donnees supprimer-xp` : Effacer son profil XP",
        },
        {
          name: "🔒 Données des membres",
          value: "`/donnees supprimer` : Supprimer les données d'un membre dans ce serveur (administrateurs)",
        }
      )
      .setFooter({ text: "Dashboard disponible sur http://localhost:3000" })
      .setTimestamp();

    await interaction.reply({ embeds: [embed] });
  },
};
