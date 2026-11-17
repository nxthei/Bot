import { getServerSession } from "next-auth";
import { NextResponse } from "next/server";
import { assertDashboardEnvironment, authOptions } from "@/lib/auth";
import { logDiscordException, logDiscordHttpFailure } from "@/lib/guild-access";
import { requestDiscord } from "@/lib/discord-api";

export const dynamic = "force-dynamic";

interface DiscordGuild {
  id: string;
  name: string;
  icon: string | null;
  permissions: string;
  approximate_member_count?: number;
}

const ADMINISTRATOR = 1n << 3n;
const MANAGE_GUILD = 1n << 5n;

export async function GET() {
  assertDashboardEnvironment();
  const session = await getServerSession(authOptions);

  if (!session?.accessToken || session.accessTokenError) {
    return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });
  }

  try {
    const discordResponse = await requestDiscord(
      "https://discord.com/api/users/@me/guilds?with_counts=true",
      {
        headers: { Authorization: `Bearer ${session.accessToken}` },
        cache: "no-store",
      }
    );

    if (discordResponse.status === 401) {
      return NextResponse.json({ error: "SESSION_EXPIRED" }, { status: 401 });
    }
    if (!discordResponse.ok) {
      await logDiscordHttpFailure("GET /api/guilds", discordResponse, [session.accessToken]);
      return NextResponse.json({ error: "DISCORD_UNAVAILABLE" }, { status: 502 });
    }

    const discordGuilds = (await discordResponse.json()) as DiscordGuild[];
    const manageableGuilds = discordGuilds.filter((guild) => {
      try {
        const permissions = BigInt(guild.permissions);
        return Boolean(permissions & (ADMINISTRATOR | MANAGE_GUILD));
      } catch {
        return false;
      }
    });
    const botToken = process.env.DISCORD_TOKEN;
    if (!botToken) {
      return NextResponse.json({ error: "SERVICE_UNAVAILABLE" }, { status: 503 });
    }

    const botPresence = await Promise.all(
      manageableGuilds.map(async (guild) => {
        const response = await requestDiscord(
          `https://discord.com/api/v10/guilds/${guild.id}`,
          {
            headers: { Authorization: `Bot ${botToken}` },
            cache: "no-store",
          }
        );

        if (response.status === 403 || response.status === 404) {
          return [guild.id, false] as const;
        }
        if (!response.ok) {
          await logDiscordHttpFailure(
            "GET /api/guilds bot membership",
            response,
            [botToken]
          );
          throw new Error(`Discord bot membership check failed with HTTP ${response.status}`);
        }
        return [guild.id, true] as const;
      })
    );
    const botPresenceByGuild = new Map(botPresence);

    return NextResponse.json({
      guilds: manageableGuilds.map((guild) => ({
        id: guild.id,
        name: guild.name,
        icon: guild.icon
          ? `https://cdn.discordapp.com/icons/${guild.id}/${guild.icon}.${guild.icon.startsWith("a_") ? "gif" : "png"}?size=128`
          : null,
        approximateMemberCount: guild.approximate_member_count ?? null,
        botPresent: botPresenceByGuild.get(guild.id) ?? false,
      })),
    });
  } catch (error) {
    logDiscordException("GET /api/guilds", error, [
      session.accessToken,
      process.env.DISCORD_TOKEN ?? "",
    ]);
    return NextResponse.json({ error: "GUILDS_UNAVAILABLE" }, { status: 502 });
  }
}