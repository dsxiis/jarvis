import {
  makeWASocket,
  useMultiFileAuthState,
  DisconnectReason,
  fetchLatestBaileysVersion,
  WASocket,
} from "@whiskeysockets/baileys";
import qrcode from "qrcode-terminal";
import pino from "pino";

interface WAOpts {
  webBase: string;
  secret: string;
}

const log = pino({ level: "info" });

let sock: WASocket | null = null;
let starting = false;

async function forwardToBrain(opts: WAOpts, jid: string, text: string, raw: unknown) {
  try {
    const res = await fetch(`${opts.webBase}/api/inbox`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${opts.secret}` },
      body: JSON.stringify({ channel: "whatsapp", from: jid, text, externalId: undefined, raw }),
    });
    if (!res.ok) log.error({ status: res.status, body: await res.text() }, "[wa] inbox failed");
  } catch (e) {
    log.error({ err: e }, "[wa] inbox fetch failed");
  }
}

async function connect(opts: WAOpts): Promise<WASocket> {
  const { state, saveCreds } = await useMultiFileAuthState("./auth_state");
  const { version } = await fetchLatestBaileysVersion();
  const s = makeWASocket({
    version,
    auth: state,
    printQRInTerminal: false,
    logger: pino({ level: "warn" }) as never,
  });

  s.ev.on("creds.update", saveCreds);
  s.ev.on("connection.update", (u) => {
    const { connection, lastDisconnect, qr } = u;
    if (qr) {
      console.log("\n[wa] escaneia esse QR no WhatsApp → Aparelhos conectados → Conectar aparelho:\n");
      qrcode.generate(qr, { small: true });
    }
    if (connection === "close") {
      const status = (lastDisconnect?.error as { output?: { statusCode?: number } } | undefined)?.output?.statusCode;
      const shouldReconnect = status !== DisconnectReason.loggedOut;
      log.warn({ status }, "[wa] disconnected");
      if (shouldReconnect) setTimeout(() => start(opts), 3000);
    } else if (connection === "open") {
      log.info("[wa] connected ✅");
    }
  });

  s.ev.on("messages.upsert", async ({ messages, type }) => {
    if (type !== "notify") return;
    for (const m of messages) {
      if (!m.message || m.key.fromMe) continue;
      const jid = m.key.remoteJid;
      if (!jid) continue;
      const text =
        m.message.conversation ||
        m.message.extendedTextMessage?.text ||
        "";
      if (!text) continue;
      log.info({ from: jid, text }, "[wa] message");
      forwardToBrain(opts, jid, text, m);
    }
  });

  return s;
}

async function start(opts: WAOpts) {
  if (starting) return;
  starting = true;
  try {
    sock = await connect(opts);
  } finally {
    starting = false;
  }
}

export function startWhatsApp(opts: WAOpts) {
  start(opts);

  return {
    async send(jid: string, text: string) {
      if (!sock) throw new Error("whatsapp not connected yet");
      await sock.sendMessage(jid, { text });
    },
  };
}
