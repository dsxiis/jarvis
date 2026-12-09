import { Client, GatewayIntentBits, TextChannel } from "discord.js";

interface DCOpts {
  webBase: string;
  secret: string;
}

const TOKEN = process.env.DISCORD_BOT_TOKEN ?? "";
const OWNER = process.env.OWNER_DISCORD_ID ?? "";

async function forwardToBrain(opts: DCOpts, channelId: string, text: string) {
  try {
    const res = await fetch(`${opts.webBase}/api/inbox`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${opts.secret}` },
      body: JSON.stringify({ channel: "discord", from: channelId, text }),
    });
    if (!res.ok) console.error("[discord] inbox failed:", res.status, await res.text());
  } catch (e) {
    console.error("[discord] inbox fetch failed:", e);
  }
}

export function startDiscord(opts: DCOpts) {
  if (!TOKEN) {
    console.warn("[discord] DISCORD_BOT_TOKEN not set — discord bot disabled");
    return {
      async send(_channelId: string, _text: string) {
        throw new Error("discord not configured");
      },
    };
  }

  const client = new Client({
    intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMessages, GatewayIntentBits.MessageContent],
  });

  client.on("ready", () => {
    console.log(`[discord] connected as ${client.user?.tag} ✅`);
  });

  client.on("messageCreate", async (msg) => {
    if (msg.author.bot) return;
    if (msg.author.id !== OWNER) return; // só obedece o dono
    if (!msg.content) return;
    console.log("[discord] message:", msg.content);
    forwardToBrain(opts, msg.channelId, msg.content);
  });

  client.login(TOKEN).catch((e) => console.error("[discord] login failed:", e));

  return {
    async send(channelId: string, text: string) {
      const ch = await client.channels.fetch(channelId);
      if (!ch || !("send" in ch)) throw new Error("invalid discord channel");
      await (ch as TextChannel).send(text);
    },
  };
}
