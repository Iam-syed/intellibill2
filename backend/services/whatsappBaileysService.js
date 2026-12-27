const fs = require("node:fs");
const path = require("node:path");
const mongoose = require("mongoose");
const QRCode = require("qrcode");
const Reminder = require("../models/WhatsAppReminder");
const Delivery = require("../models/WhatsAppInvoiceDelivery");
const Contact = require("../models/WhatsAppContact");
const InvoiceConsent = require("../models/WhatsAppInvoiceConsent");
const { normalizeIndianNumber } = require("../utils/whatsapp");
const { WhatsAppError } = require("./whatsappError");

const SESSION_ROOT = path.resolve(__dirname, "../uploads/whatsapp-agent-sessions");
const sessions = new Map();
const startPromises = new Map();
const queues = new Map();
const lastDispatchAt = new Map();
const pendingReceipts = new Map();
const SEND_GAP_MS = 3000;

function validOwner(ownerId) {
    return typeof ownerId === "string" && mongoose.isValidObjectId(ownerId);
}
function sessionPath(ownerId) {
    if (!validOwner(ownerId)) throw new WhatsAppError("INVALID_OWNER", "A valid shared workspace identifier is required.");
    const resolved = path.resolve(SESSION_ROOT, ownerId);
    if (!resolved.startsWith(SESSION_ROOT + path.sep)) throw new WhatsAppError("INVALID_OWNER", "Invalid shared workspace session identifier.");
    return resolved;
}
function getEntry(ownerId) { return sessions.get(String(ownerId)); }
function publicStatus(ownerId) {
    const entry = getEntry(ownerId);
    return {
        provider: "baileys", mode: entry?.status === "connected" ? "production" : "disconnected",
        hasSession: Boolean(entry) || (validOwner(String(ownerId)) && fs.existsSync(path.join(SESSION_ROOT, String(ownerId), "creds.json"))),
        connectionStatus: entry?.status || "disconnected", connected: entry?.status === "connected",
        phoneNumber: entry?.phoneNumber || null,
        qrCode: entry?.status === "connecting" ? entry?.qrCode || null : null,
        lastError: entry?.lastError || null,
        note: "Linked WhatsApp Web session. Send only to customers who have explicitly agreed to receive messages.",
    };
}
function delay(ms) { return new Promise(resolve => setTimeout(resolve, ms)); }
function serialize(ownerId, task) {
    const key = String(ownerId), previous = queues.get(key) || Promise.resolve();
    const current = previous.catch(() => {}).then(async () => {
        const wait = SEND_GAP_MS - (Date.now() - (lastDispatchAt.get(key) || 0));
        if (wait > 0) await delay(wait);
        try { return await task(); } finally { lastDispatchAt.set(key, Date.now()); }
    });
    queues.set(key, current);
    return current.finally(() => { if (queues.get(key) === current) queues.delete(key); });
}
function mapReceiptStatus(status) {
    const value = Number(status);
    if (value >= 4) return "read";
    if (value >= 3) return "delivered";
    if (value >= 2) return "sent";
    return null;
}
async function recordReceipt(ownerId, update) {
    const id = update?.key?.id, status = mapReceiptStatus(update?.update?.status);
    if (!id || !status) return;
    const prior = status === "read" ? ["queued", "sent", "delivered"] : status === "delivered" ? ["queued", "sent"] : ["queued"];
    const at = new Date();
    const results = await Promise.all([
        Reminder.updateOne({ workspaceId: ownerId, messageId: id, status: { $in: prior } }, { $set: { status, outcome: "accepted", [status + "At"]: at } }),
        Delivery.updateOne({ workspaceId: ownerId, messageId: id, status: { $in: prior } }, { $set: { status, outcome: "accepted", [status + "At"]: at } }),
    ]);
    if (results.every(result => !result.matchedCount)) pendingReceipts.set(id, { ownerId: String(ownerId), update });
}
async function flushReceipt(ownerId, messageId) {
    const pending = pendingReceipts.get(String(messageId));
    if (!pending || pending.ownerId !== String(ownerId)) return;
    pendingReceipts.delete(String(messageId));
    await recordReceipt(ownerId, pending.update);
}
async function applyOptOut(ownerId, message, socket) {
    if (message?.key?.fromMe) return;
    const body = String(message?.message?.conversation || message?.message?.extendedTextMessage?.text || "").trim();
    if (!/^(stop|unsubscribe|opt out)$/i.test(body)) return;
    let senderJid = message.key?.remoteJidAlt || message.key?.remoteJid || "";
    if (String(senderJid).endsWith("@lid")) {
        try {
            senderJid = await socket?.signalRepository?.lidMapping?.getPNForLID(senderJid) || senderJid;
        } catch {}
    }
    const recipient = normalizeIndianNumber(String(senderJid).split("@")[0].split(":")[0]);
    if (!recipient) return;
    const at = new Date(Number(message.messageTimestamp || Math.floor(Date.now() / 1000)) * 1000);
    await Promise.all([
        Contact.updateMany({ workspaceId: ownerId, recipient, $or: [{ consentAt: { $lte: at } }, { consentAt: { $exists: false } }] }, { $set: { optedIn: false, optedOutAt: at } }),
        InvoiceConsent.updateMany({ workspaceId: ownerId, recipient, $or: [{ consentAt: { $lte: at } }, { consentAt: { $exists: false } }] }, { $set: { optedIn: false, optedOutAt: at } }),
    ]);
}
async function start(ownerId) {
    const key = String(ownerId);
    if (!validOwner(key)) throw new WhatsAppError("INVALID_OWNER", "A valid owner account is required.");
    const existing = getEntry(key);
    if (existing && ["connecting", "connected"].includes(existing.status)) return publicStatus(key);
    if (startPromises.has(key)) return startPromises.get(key);
    const pending = (async () => {
        const directory = sessionPath(key);
        fs.mkdirSync(directory, { recursive: true, mode: 0o700 });
        try { fs.chmodSync(directory, 0o700); } catch {}
        const baileys = await import("@whiskeysockets/baileys");
        const makeWASocket = baileys.default;
        if (typeof makeWASocket !== "function") throw new WhatsAppError("BAILEYS_UNAVAILABLE", "WhatsApp connection library could not be loaded.");
        const { state, saveCreds } = await baileys.useMultiFileAuthState(directory);
        const entry = { status: "connecting", qrCode: null, phoneNumber: null, socket: null, lastError: null, manualDisconnect: false };
        sessions.set(key, entry);
        try {
            const socket = makeWASocket({
                auth: state, printQRInTerminal: false, markOnlineOnConnect: false,
                syncFullHistory: false, logger: require("pino")({ level: "silent" }),
            });
            entry.socket = socket;
            socket.ev.on("creds.update", async () => {
                try { await saveCreds(); } catch { entry.lastError = "Session credentials could not be saved."; }
            });
            socket.ev.on("connection.update", async ({ connection, qr, lastDisconnect }) => {
                if (qr) {
                    try { entry.qrCode = await QRCode.toDataURL(qr, { errorCorrectionLevel: "M", margin: 2, width: 280 }); }
                    catch { entry.lastError = "QR code could not be generated."; }
                }
                if (connection === "open") {
                    entry.status = "connected"; entry.qrCode = null; entry.lastError = null;
                    const ownJid = String(socket.user?.id || "");
                    entry.phoneNumber = socket.user?.phoneNumber
                        || (ownJid.endsWith("@s.whatsapp.net") ? ownJid.split("@")[0].split(":")[0] : null);
                } else if (connection === "close") {
                    const code = lastDisconnect?.error?.output?.statusCode;
                    entry.status = "disconnected"; entry.qrCode = null; entry.phoneNumber = null;
                    if (code === baileys.DisconnectReason?.loggedOut) {
                        sessions.delete(key);
                        entry.lastError = "WhatsApp logged out this linked session. Connect again with a new QR code.";
                    } else entry.lastError = "WhatsApp connection closed. Reconnect from IntelliBill.";
                }
            });
            socket.ev.on("messages.update", updates => {
                for (const update of updates || []) void recordReceipt(key, update).catch(() => {});
            });
            socket.ev.on("messages.upsert", event => {
                for (const message of event?.messages || []) void applyOptOut(key, message, socket).catch(() => {});
            });
            return publicStatus(key);
        } catch (error) {
            sessions.delete(key);
            try { entry.socket?.end(new Error("WhatsApp socket initialization failed")); } catch {}
            throw error;
        }
    })();
    startPromises.set(key, pending);
    try { return await pending; }
    finally { if (startPromises.get(key) === pending) startPromises.delete(key); }
}
async function status(ownerId) {
    const key = String(ownerId);
    if (!validOwner(key)) throw new WhatsAppError("INVALID_OWNER", "A valid owner account is required.");
    const entry = getEntry(key);
    const canRestore = !entry || (entry.status === "disconnected" && !entry.manualDisconnect);
    if (canRestore && fs.existsSync(path.join(sessionPath(key), "creds.json"))) {
        try { await start(key); } catch { return publicStatus(key); }
    }
    return publicStatus(key);
}
async function resolveRecipient(socket, number) {
    const pnJid = number + "@s.whatsapp.net";
    let matches;
    try { matches = await socket.onWhatsApp(pnJid); }
    catch { throw new WhatsAppError("WHATSAPP_LOOKUP_FAILED", "Could not verify this customer number on WhatsApp. No message was sent."); }
    const match = Array.isArray(matches) ? matches[0] : null;
    if (!match?.exists) throw new WhatsAppError("WHATSAPP_NUMBER_NOT_FOUND", "This customer number is not registered on WhatsApp.");
    return match.jid || match.lid || pnJid;
}
async function requireSocket(ownerId) {
    const entry = getEntry(ownerId);
    if (!entry || entry.status !== "connected" || !entry.socket)
        throw new WhatsAppError("WHATSAPP_NOT_CONNECTED", "Connect this owner's WhatsApp account using the QR code before sending.");
    return entry.socket;
}
async function sendText(ownerId, recipient, text) {
    await status(String(ownerId));
    const number = normalizeIndianNumber(recipient);
    if (!number) throw new WhatsAppError("INVALID_WHATSAPP_NUMBER", "A valid Indian WhatsApp mobile number is required.");
    return serialize(ownerId, async () => {
        const socket = await requireSocket(ownerId);
        const jid = await resolveRecipient(socket, number);
        try {
            const result = await socket.sendMessage(jid, { text: String(text).slice(0, 4000) });
            if (!result?.key?.id) throw new Error("Message ID missing");
            return { simulated: false, messageId: result.key.id };
        } catch {
            throw new WhatsAppError("DELIVERY_UNCERTAIN", "WhatsApp send result is uncertain. Check history and the recipient chat before retrying.", true);
        }
    });
}
async function sendDocument(ownerId, recipient, pdf, filename, caption) {
    await status(String(ownerId));
    const number = normalizeIndianNumber(recipient);
    if (!number) throw new WhatsAppError("INVALID_WHATSAPP_NUMBER", "A valid Indian WhatsApp mobile number is required.");
    if (!Buffer.isBuffer(pdf) || !pdf.subarray(0, 5).equals(Buffer.from("%PDF-")) || pdf.length > 5 * 1024 * 1024)
        throw new WhatsAppError("INVALID_PDF", "A generated PDF under 5 MB is required.");
    return serialize(ownerId, async () => {
        const socket = await requireSocket(ownerId);
        const jid = await resolveRecipient(socket, number);
        try {
            const result = await socket.sendMessage(jid, {
                document: pdf, mimetype: "application/pdf", fileName: String(filename || "invoice.pdf").slice(0, 120),
                caption: String(caption || "").slice(0, 1000),
            });
            if (!result?.key?.id) throw new Error("Message ID missing");
            return { simulated: false, messageId: result.key.id };
        } catch {
            throw new WhatsAppError("DELIVERY_UNCERTAIN", "WhatsApp document send result is uncertain. Check history and the recipient chat before retrying.", true);
        }
    });
}
async function disconnect(ownerId) {
    const key = String(ownerId), entry = getEntry(key);
    if (!entry) return publicStatus(key);
    entry.manualDisconnect = true;
    entry.status = "disconnected";
    entry.qrCode = null;
    entry.phoneNumber = null;
    const socket = entry.socket;
    entry.socket = null;
    try { socket?.end(new Error("Owner disconnected WhatsApp session")); } catch {}
    return { ...publicStatus(key), connectionStatus: "disconnected", connected: false, qrCode: null };
}
async function logout(ownerId) {
    const key = String(ownerId), entry = getEntry(key);
    sessions.delete(key);
    try { if (entry?.socket) await entry.socket.logout(); } catch {}
    fs.rmSync(sessionPath(key), { recursive: true, force: true });
    return { ...publicStatus(key), connectionStatus: "logged-out", connected: false, qrCode: null };
}
module.exports = { start, status, disconnect, logout, sendText, sendDocument, publicStatus, flushReceipt };
