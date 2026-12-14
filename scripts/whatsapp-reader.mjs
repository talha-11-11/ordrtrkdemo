// WhatsApp order-group reader (runs on the laptop next to the app).
//
// Links to a SPARE WhatsApp number like WhatsApp Web, reads new messages in ONE group
// (WA_GROUP_NAME) and hands them to the app, which turns orders into cards on the Calls board.
// Read-only: it never sends messages, ignores every other chat, does not appear "online"
// and does not download old chat history.
//
// Start:  npm run whatsapp   (uses the same .env as the app)
// .env:   WA_GROUP_NAME="Blue Drop Orders"   WA_READER_SECRET=<long random text, same for app>
//         APP_URL=http://localhost:3005 (optional; default http://localhost:$PORT)
process.env.TZ = "UTC";
import { rmSync } from "node:fs";
import makeWASocket, { Browsers, DisconnectReason, fetchLatestBaileysVersion, useMultiFileAuthState } from "baileys";
import pino from "pino";
import QRCode from "qrcode";

const APP = (process.env.APP_URL || `http://localhost:${process.env.PORT || 3000}`).replace(/\/$/, "");
const SECRET = process.env.WA_READER_SECRET || "";
const GROUP = (process.env.WA_GROUP_NAME || "").trim();
const AUTH_DIR = process.env.WA_AUTH_DIR || ".whatsapp-auth"; // login of the linked phone (keep private)

if (SECRET.length < 16) { console.error("Set WA_READER_SECRET (16+ characters) in .env, the same value the app uses."); process.exit(1); }
if (!GROUP) { console.error('Set WA_GROUP_NAME in .env to the exact name of the order group, e.g. WA_GROUP_NAME="Blue Drop Orders"'); process.exit(1); }

const log = (...a) => console.log(new Date().toLocaleTimeString("en-PK", { timeZone: "Asia/Karachi" }), ...a);

async function post(body, tries = 5) {
  for (let i = 0; i < tries; i++) {
    try {
      const r = await fetch(`${APP}/api/whatsapp/intake`, {
        method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${SECRET}` }, body: JSON.stringify(body),
      });
      if (r.status === 401) { log("The app refused the reader: WA_READER_SECRET differs between app and reader."); return null; }
      if (r.ok) return await r.json();
    } catch { /* app not up yet */ }
    await new Promise((res) => setTimeout(res, 2000 * (i + 1)));
  }
  log(`Could not reach the app at ${APP}. Is it running?`);
  return null;
}

/** Text of a message, whatever wrapper WhatsApp put it in. */
function textOf(msg) {
  let m = msg;
  for (let i = 0; i < 4 && m; i++) {
    const inner = m.ephemeralMessage?.message || m.viewOnceMessage?.message || m.viewOnceMessageV2?.message || m.documentWithCaptionMessage?.message;
    if (!inner) break;
    m = inner;
  }
  if (!m) return "";
  return m.conversation || m.extendedTextMessage?.text || m.imageMessage?.caption || m.videoMessage?.caption || m.documentMessage?.caption || "";
}
const phoneOf = (jid) => (jid && jid.endsWith("@s.whatsapp.net") ? jid.split("@")[0].split(":")[0] : "");

let groupJid = null, groupName = "", heartbeat = null;

async function start() {
  const { state, saveCreds } = await useMultiFileAuthState(AUTH_DIR);
  const { version } = await fetchLatestBaileysVersion().catch(() => ({ version: undefined }));
  const sock = makeWASocket({
    version, auth: state, logger: pino({ level: "silent" }), browser: Browsers.windows("Desktop"),
    markOnlineOnConnect: false, syncFullHistory: false, shouldSyncHistoryMessage: () => false,
    shouldIgnoreJid: (jid) => !jid?.endsWith("@g.us"), // personal chats, status: never read
    getMessage: async () => undefined,
  });
  sock.ev.on("creds.update", saveCreds);

  sock.ev.on("connection.update", async ({ connection, lastDisconnect, qr }) => {
    if (qr) {
      log("Scan this QR with the spare phone (WhatsApp → Linked devices → Link a device), or open the app's WhatsApp page:");
      console.log(await QRCode.toString(qr, { type: "terminal", small: true }));
      await post({ type: "status", status: "qr", qr });
    }
    if (connection === "connecting") await post({ type: "status", status: "connecting" }, 1);
    if (connection === "open") {
      const phone = phoneOf(sock.user?.id?.replace(/:\d+@/, "@") ?? "");
      const all = Object.values(await sock.groupFetchAllParticipating().catch(() => ({})));
      const want = GROUP.toLowerCase();
      const g = all.find((x) => (x.subject || "").trim().toLowerCase() === want) || all.find((x) => (x.subject || "").toLowerCase().includes(want));
      if (!g) {
        groupJid = null;
        log(`Linked as +${phone}, but no group named "${GROUP}". Groups on this phone:`, all.map((x) => x.subject).join(", ") || "(none)");
        await post({ type: "status", status: "no_group", phone, groups: all.map((x) => x.subject || "").filter(Boolean) });
        return;
      }
      groupJid = g.id; groupName = g.subject;
      log(`Connected as +${phone}. Reading group "${groupName}" (${g.participants?.length ?? "?"} members).`);
      const ping = () => post({ type: "status", status: "connected", group: groupName, phone }, 1);
      await ping();
      clearInterval(heartbeat); heartbeat = setInterval(ping, 60_000);
    }
    if (connection === "close") {
      clearInterval(heartbeat);
      const code = lastDisconnect?.error?.output?.statusCode;
      if (code === DisconnectReason.loggedOut) {
        log("Logged out from the phone. Removing the old link; a new QR code will follow.");
        await post({ type: "status", status: "logged_out" });
        rmSync(AUTH_DIR, { recursive: true, force: true });
      } else {
        log(`Connection closed (${code ?? "network"}). Reconnecting in 5 s…`);
      }
      setTimeout(() => start().catch((e) => log("Restart failed:", e.message)), 5000);
    }
  });

  sock.ev.on("messages.upsert", async ({ messages, type }) => {
    if (type !== "notify" || !groupJid) return; // only new, live messages
    for (const m of messages) {
      if (m.key?.remoteJid !== groupJid || !m.message) continue;
      const text = textOf(m.message).trim();
      if (!text) continue;
      const sender = m.key.participantAlt || m.key.participantPn || m.key.participant || "";
      const r = await post({
        type: "message", id: m.key.id, chat: groupName, text,
        fromPhone: phoneOf(sender), fromName: m.pushName || "", at: Number(m.messageTimestamp) || undefined,
      });
      if (r) log(`${m.pushName || phoneOf(sender) || "?"}: "${text.slice(0, 60)}" → ${r.status === "order" ? `ORDER for ${r.customer} (${r.items})` : r.status === "check" ? `to check (${r.items})` : r.status}`);
    }
  });
}

log(`WhatsApp reader for group "${GROUP}" → ${APP}`);
start().catch((e) => { console.error(e); process.exit(1); });
