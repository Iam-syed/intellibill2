const mongoose = require("mongoose");
const { SHOP_WORKSPACE_ID } = require("../config/workspace");
const Invoice = require("../models/Invoice");
const Settings = require("../models/WhatsAppSettings");
const Contact = require("../models/WhatsAppContact");
const Reminder = require("../models/WhatsAppReminder");
const { getWhatsAppConfig, publicConnection } = require("../config/whatsapp");
const { DEFAULT_SETTINGS, attempt } = require("../services/whatsappReminderService");
const { eligibility, normalizeIndianNumber, signatureValid } = require("../utils/whatsapp");
const { checkConnection, WhatsAppError } = require("../services/whatsappService");
const webhookService = require("../services/whatsappWebhookService");
const { initializeWhatsApp } = require("../middleware/whatsappMiddleware");
const baileys = require("../services/whatsappBaileysService");
const safe = (handler) => async (req, res) => {
    try {
        await handler(req, res);
    }
    catch (error) {
        if (error.code === "NOT_FOUND")
            return res.status(404).json({ success: false, message: "Invoice not found in this shop." });
        res.status(503).json({ success: false, message: "Reminder operation could not complete. Check history before retrying." });
    }
};
const validId = (value) => typeof value === "string" && /^[a-f\d]{24}$/i.test(value) && mongoose.isValidObjectId(value);
function pageNumber(value) { const n = Number(value || 1); return Number.isInteger(n) && n >= 1 && n <= 10000 ? n : null; }
exports.status = safe(async (req, res) => {
    res.set("Cache-Control", "no-store");
    const config = getWhatsAppConfig();
    const settings = await Settings.findOne({ workspaceId: SHOP_WORKSPACE_ID }).lean();
    const connection = await baileys.status(String(SHOP_WORKSPACE_ID));
    res.json({ success: true, ...publicConnection(config), ...connection, mode: config.mode,
        sendingEnabled: config.sendingEnabled, schedulerEnabled: config.schedulerEnabled,
        configured: config.missing.length === 0, missing: config.missing,
        sharedBusinessConnection: true, lastConnectionCheck: settings?.connectionCheck || null });
});
exports.connect = safe(async (req, res) => {
    res.set("Cache-Control", "no-store");
    const connection = await baileys.start(String(SHOP_WORKSPACE_ID));
    res.json({ success: true, ...connection, message: connection.connected ? "WhatsApp is connected." : "Scan the QR code using WhatsApp > Linked devices." });
});
exports.disconnect = safe(async (req, res) => {
    res.json({ success: true, ...(await baileys.disconnect(String(SHOP_WORKSPACE_ID))) });
});
exports.logout = safe(async (req, res) => {
    res.json({ success: true, ...(await baileys.logout(String(SHOP_WORKSPACE_ID))) });
});
exports.getSettings = safe(async (req, res) => {
    const settings = await Settings.findOne({ workspaceId: SHOP_WORKSPACE_ID }).lean();
    res.json({ success: true, settings: settings || DEFAULT_SETTINGS });
});
exports.saveSettings = safe(async (req, res) => {
    const b = req.body || {};
    const times = [b.reminderTime, b.businessStart, b.businessEnd];
    if (typeof b.businessName !== "string" || !b.businessName.trim() || b.businessName.trim().length > 120
        || typeof b.weeklyEnabled !== "boolean" || !Number.isInteger(b.weekday) || b.weekday < 0 || b.weekday > 6
        || times.some((t) => typeof t !== "string" || !/^([01]\d|2[0-3]):[0-5]\d$/.test(t))
        || b.businessStart >= b.businessEnd || b.reminderTime < b.businessStart || b.reminderTime >= b.businessEnd
        || (b.timezone && b.timezone !== "Asia/Kolkata")) {
        return res.status(400).json({ success: false, message: "Provide a business name, weekday 0–6, and valid same-day business hours containing the reminder time (Asia/Kolkata)." });
    }
    const settings = await Settings.findOneAndUpdate({ workspaceId: SHOP_WORKSPACE_ID }, { $set: { businessName: b.businessName.trim(), weeklyEnabled: b.weeklyEnabled, weekday: b.weekday, reminderTime: b.reminderTime, businessStart: b.businessStart, businessEnd: b.businessEnd, timezone: "Asia/Kolkata" } }, { upsert: true, returnDocument: "after", runValidators: true });
    res.json({ success: true, settings });
});
exports.invoices = safe(async (req, res) => {
    const page = pageNumber(req.query.page);
    if (!page)
        return res.status(400).json({ success: false, message: "Invalid page." });
    const filter = { balanceAmount: { $gt: 0 }, paymentStatus: { $ne: "PAID" } };
    const invoices = await Invoice.find(filter).select("invoiceNumber customer customerName balanceAmount dueDate status cancelledAt paymentStatus").populate("customer", "name whatsappNumber").sort({ _id: -1 }).skip((page - 1) * 50).limit(50).lean();
    const contacts = await Contact.find({ workspaceId: SHOP_WORKSPACE_ID, customer: { $in: invoices.map((i) => i.customer?._id).filter(Boolean) } }).lean();
    const map = new Map(contacts.map((c) => [String(c.customer), c]));
    res.json({ success: true, page, total: await Invoice.countDocuments(filter), invoices: invoices.map((invoice) => {
            const contact = map.get(String(invoice.customer?._id));
            return { ...invoice, consent: contact ? { optedIn: contact.optedIn, consentSource: contact.consentSource, consentAt: contact.consentAt, optedOutAt: contact.optedOutAt, numberMatches: contact.recipient === normalizeIndianNumber(invoice.customer?.whatsappNumber) } : null, ineligibleReason: eligibility(invoice, contact) };
        }), workspaceNotice: "All shop invoices are shared across authorized staff accounts." });
});
exports.consent = safe(async (req, res) => {
    if (!validId(req.params.customerId))
        return res.status(400).json({ success: false, message: "Invalid customer ID." });
    const invoice = await Invoice.findOne({ customer: req.params.customerId }).populate("customer", "whatsappNumber");
    if (!invoice?.customer)
        return res.status(404).json({ success: false, message: "Customer not found in your invoices." });
    const b = req.body || {};
    if (typeof b.optedIn !== "boolean" || (b.optedIn && (typeof b.consentSource !== "string" || !b.consentSource.trim() || b.consentSource.length > 300)))
        return res.status(400).json({ success: false, message: "Record explicit consent and its source before enabling reminders." });
    const existing = await Contact.findOne({ workspaceId: SHOP_WORKSPACE_ID, customer: req.params.customerId });
    const recipient = normalizeIndianNumber(invoice.customer.whatsappNumber) || existing?.recipient;
    if (!recipient)
        return res.status(400).json({ success: false, message: "Set a valid customer WhatsApp number in Customers first." });
    const update = { recipient, optedIn: b.optedIn, consentSource: b.optedIn ? b.consentSource.trim() : "Staff recorded opt-out", ...(b.optedIn ? { consentAt: new Date() } : { optedOutAt: new Date() }) };
    const contact = await Contact.findOneAndUpdate({ workspaceId: SHOP_WORKSPACE_ID, customer: req.params.customerId }, { $set: update, ...(b.optedIn ? { $unset: { optedOutAt: 1 } } : {}) }, { upsert: true, returnDocument: "after", runValidators: true });
    res.json({ success: true, contact });
});
exports.sendReminder = safe(async (req, res) => {
    if (!validId(req.params.invoiceId))
        return res.status(400).json({ success: false, message: "Invalid invoice ID." });
    const result = await attempt(SHOP_WORKSPACE_ID, req.params.invoiceId, "manual");
    res.status(result.ok ? 200 : result.code === "DUPLICATE_REMINDER" ? 409 : 422).json({ success: result.ok, ...result, message: result.ok ? result.simulated ? "Dry run recorded. Nothing was sent." : "WhatsApp accepted the message. Delivery status will update from the linked session." : result.reminder?.error?.message || result.code });
});
exports.sendAllReminders = safe(async (req, res) => {
    const filter = { balanceAmount: { $gt: 0 }, paymentStatus: { $ne: "PAID" } };
    const cursor = Invoice.find(filter).select("_id").sort({ _id: 1 }).cursor();
    const summary = { total: 0, accepted: 0, dryRun: 0, skipped: 0, failed: 0, uncertain: 0 };
    for await (const invoice of cursor) {
        summary.total++;
        try {
            const result = await attempt(SHOP_WORKSPACE_ID, String(invoice._id), "manual");
            if (result.ok) {
                if (result.simulated) summary.dryRun++;
                else summary.accepted++;
            } else if (result.reminder?.outcome === "uncertain" || result.code === "DELIVERY_UNCERTAIN") {
                summary.uncertain++;
            } else if (result.reminder?.outcome === "skipped" || result.code === "DUPLICATE_REMINDER") {
                summary.skipped++;
            } else {
                summary.failed++;
            }
        } catch {
            summary.failed++;
        }
    }
    res.json({ success: true, summary, message: "Bulk reminder run completed. Only customers with recorded, current WhatsApp consent and otherwise eligible invoices can receive messages." });
});
exports.history = safe(async (req, res) => {
    const page = pageNumber(req.query.page);
    if (!page)
        return res.status(400).json({ success: false, message: "Invalid page." });
    const filter = { workspaceId: SHOP_WORKSPACE_ID };
    if (req.query.invoiceId) {
        if (!validId(req.query.invoiceId))
            return res.status(400).json({ success: false, message: "Invalid invoice ID." });
        filter.invoice = req.query.invoiceId;
    }
    res.json({ success: true, page, total: await Reminder.countDocuments(filter), reminders: await Reminder.find(filter).select("-dedupeKey -phoneNumberId -businessAccountId").sort({ createdAt: -1 }).skip((page - 1) * 50).limit(50).lean() });
});
exports.verifyWebhook = (req, res) => {
    const config = getWhatsAppConfig();
    if (!config.verifyToken || req.query["hub.mode"] !== "subscribe" || req.query["hub.verify_token"] !== config.verifyToken || typeof req.query["hub.challenge"] !== "string" || req.query["hub.challenge"].length > 1000)
        return res.sendStatus(403);
    res.status(200).type("text/plain").send(req.query["hub.challenge"]);
};
exports.receiveWebhook = async (req, res) => {
    const config = getWhatsAppConfig();
    if (!signatureValid(req.body, req.get("x-hub-signature-256"), config.appSecret))
        return res.sendStatus(401);
    let payload;
    try {
        payload = JSON.parse(req.body.toString("utf8"));
    }
    catch {
        return res.sendStatus(400);
    }
    try {
        await initializeWhatsApp();
        await webhookService.handle(payload, config);
        res.sendStatus(200);
    }
    catch {
        res.sendStatus(503);
    } // Meta may retry; only acknowledge after durable processing.
};
