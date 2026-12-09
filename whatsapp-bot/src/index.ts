/**
 * Jarvis Bots — processo persistente que roda no Fly.io.
 * Hospeda 2 bots: WhatsApp (Baileys) + Discord (discord.js).
 *
 * Ambos:
 *   - Recebem mensagens
 *   - Encaminham pro Next.js (WEB_API_BASE_URL/api/inbox) com bearer auth
 *   - Expõem POST /send pra Next.js mandar resposta de volta
 */
import express from "express";
import { startWhatsApp } from "./whatsapp";
import { startDiscord } from "./discord";

const PORT = Number(process.env.PORT ?? 8080);
const SECRET = process.env.WHATSAPP_BRIDGE_SECRET ?? "";
const WEB = process.env.WEB_API_BASE_URL ?? "";

if (!SECRET || !WEB) {
  console.error("WHATSAPP_BRIDGE_SECRET and WEB_API_BASE_URL must be set");
  process.exit(1);
}

const app = express();
app.use(express.json({ limit: "2mb" }));

function authed(req: express.Request, res: express.Response, next: express.NextFunction) {
  if (req.headers.authorization !== `Bearer ${SECRET}`) {
    res.status(401).json({ error: "unauthorized" });
    return;
  }
  next();
}

// Healthcheck
app.get("/health", (_req, res) => res.json({ ok: true }));

const wa = startWhatsApp({ webBase: WEB, secret: SECRET });
const dc = startDiscord({ webBase: WEB, secret: SECRET });

// Endpoint pra Next.js mandar mensagem
app.post("/send", authed, async (req, res) => {
  const { channel, to, text } = req.body as { channel: "whatsapp" | "discord"; to: string; text: string };
  try {
    if (channel === "whatsapp") await wa.send(to, text);
    else if (channel === "discord") await dc.send(to, text);
    else throw new Error("invalid channel");
    res.json({ ok: true });
  } catch (e) {
    console.error("send failed:", e);
    res.status(500).json({ error: (e as Error).message });
  }
});

app.listen(PORT, () => console.log(`[bots] HTTP bridge on :${PORT}`));
