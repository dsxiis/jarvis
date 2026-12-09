import type { ChannelKind } from "@/lib/owner";

export interface IncomingMessage {
  channel: ChannelKind;
  fromIdentifier: string; // user_id Telegram, snowflake Discord, jid WhatsApp
  text: string;
  receivedAt: Date;
  raw: unknown;
  /** id da mensagem no canal de origem (pra responder no thread certo) */
  externalId?: string;
}

export interface OutgoingReply {
  channel: ChannelKind;
  toIdentifier: string;
  text: string;
}
