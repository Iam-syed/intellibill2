const Invoice = require("../models/Invoice");
const Contact = require("../models/WhatsAppContact");
const Settings = require("../models/WhatsAppSettings");
const Reminder = require("../models/WhatsAppReminder");
const { getWhatsAppConfig } = require("../config/whatsapp");
const { normalizeIndianNumber, eligibility, inBusinessHours, weeklySlot, weekKey, templateValues } = require("../utils/whatsapp");
const { sendTemplate, WhatsAppError } = require("./whatsappService");
const baileys = require("./whatsappBaileysService");
const DEFAULT_SETTINGS = { businessName: "", weeklyEnabled: false, timezone: "Asia/Kolkata", weekday: 6, reminderTime: "10:00", businessStart: "09:00", businessEnd: "18:00" };
function createReminderService(deps = {}) {
    const db = { Invoice, Contact, Settings, Reminder, ...deps };
    const send = deps.sendTemplate || sendTemplate;
    const configProvider = deps.getConfig || getWhatsAppConfig;
    const nowProvider = deps.now || (() => new Date());
    const getConnection = deps.getConnection || (deps.sendTemplate ? async () => ({ connected: true }) : baileys.status);
    async function snapshot(workspaceId, invoiceId) {
        const invoice = await db.Invoice.findOne({ _id: invoiceId }).populate("customer");
        if (!invoice)
            throw new WhatsAppError("NOT_FOUND", "Invoice not found in your account.");
        const contact = invoice.customer?._id ? await db.Contact.findOne({ workspaceId, customer: invoice.customer._id }) : null;
        const settings = await db.Settings.findOne({ workspaceId }) || { ...DEFAULT_SETTINGS };
        return { invoice, contact, settings };
    }
    async function attempt(workspaceId, invoiceId, source = "manual") {
        const now = nowProvider(), config = configProvider();
        let { invoice, contact, settings } = await snapshot(workspaceId, invoiceId);
        const normalizedRecipient = normalizeIndianNumber(invoice.customer?.whatsappNumber);
        const demoSimulation = config.mode === "test" && (!normalizedRecipient || !config.testRecipients.includes(normalizedRecipient));
        const connection = config.mode !== "dry-run" && !demoSimulation ? await getConnection(String(workspaceId)) : null;
        const baseKey = `${config.mode}:${workspaceId}:${invoiceId}:${weekKey(now, settings.timezone)}`;
        const reason = eligibility(invoice, contact, { allowTestSimulation: demoSimulation })
            || (!settings.businessName.trim() ? "BUSINESS_NAME_REQUIRED" : null)
            || (!inBusinessHours(settings, now) ? "OUTSIDE_BUSINESS_HOURS" : null)
            || (source === "weekly" && (!settings.weeklyEnabled || !weeklySlot(settings, now)) ? "SCHEDULE_NOT_DUE" : null)
            || (!demoSimulation && config.mode !== "dry-run" && !config.sendingEnabled ? "SENDING_DISABLED" : null)
            || (!demoSimulation && config.mode !== "dry-run" && !connection?.connected ? "WHATSAPP_NOT_CONNECTED" : null)
            || (!demoSimulation && config.mode === "test" && !config.testRecipients.includes(normalizeIndianNumber(invoice.customer.whatsappNumber)) ? "TEST_RECIPIENT_NOT_ALLOWED" : null);
        const values = invoice.customer?.name ? templateValues(invoice, settings.businessName) : [];
        const data = { workspaceId, invoice: invoice._id, customer: invoice.customer?._id, invoiceNumber: invoice.invoiceNumber,
            recipient: normalizeIndianNumber(invoice.customer?.whatsappNumber) || String(invoice.customer?.whatsappNumber || "").trim(), businessName: settings.businessName,
            template: { name: config.templateName, language: config.templateLanguage, parameters: values },
            outstandingAmount: invoice.balanceAmount, dueDate: invoice.dueDate, source, mode: config.mode,
            phoneNumberId: config.phoneNumberId, businessAccountId: config.businessAccountId };
        if (reason) {
            const log = { ...data, status: "failed", outcome: "skipped", error: { code: reason, message: reason.replaceAll("_", " ") } };
            if (source === "weekly")
                log.dedupeKey = `skip:${baseKey}:${reason}`;
            let reminder;
            try {
                reminder = await db.Reminder.create(log);
            }
            catch (error) {
                if (error.code !== 11000)
                    throw error;
            }
            return { ok: false, code: reason, reminder };
        }
        let reminder;
        try {
            reminder = await db.Reminder.create({ ...data, dedupeKey: baseKey, status: "queued", outcome: "pending" });
        }
        catch (error) {
            if (error.code !== 11000)
                throw error;
            if (source === "manual")
                await db.Reminder.create({ ...data, status: "failed", outcome: "skipped", error: { code: "DUPLICATE_REMINDER", message: "This invoice already has an attempt reserved for this week and mode." } });
            return { ok: false, code: "DUPLICATE_REMINDER" };
        }
        try {
            // Refresh after the unique claim, immediately before dispatch: payments, cancellation,
            // opt-outs, changed phone numbers and settings must take effect on queued work.
            ({ invoice, contact, settings } = await snapshot(workspaceId, invoiceId));
            const currentNormalizedRecipient = normalizeIndianNumber(invoice.customer?.whatsappNumber);
            const currentDemoSimulation = config.mode === "test" && (!currentNormalizedRecipient || !config.testRecipients.includes(currentNormalizedRecipient));
            const changed = eligibility(invoice, contact, { allowTestSimulation: currentDemoSimulation })
                || (!settings.businessName.trim() ? "BUSINESS_NAME_REQUIRED" : null)
                || (!inBusinessHours(settings, nowProvider()) ? "OUTSIDE_BUSINESS_HOURS" : null)
                || (source === "weekly" && (!settings.weeklyEnabled || !weeklySlot(settings, nowProvider())) ? "SCHEDULE_NOT_DUE" : null);
            if (changed)
                throw new WhatsAppError(changed, changed.replaceAll("_", " "));
            const recipient = normalizeIndianNumber(invoice.customer.whatsappNumber) || String(invoice.customer.whatsappNumber || "").trim();
            const currentValues = templateValues(invoice, settings.businessName);
            reminder.recipient = recipient;
            reminder.outstandingAmount = invoice.balanceAmount;
            reminder.businessName = settings.businessName;
            reminder.dueDate = invoice.dueDate;
            reminder.template.parameters = currentValues;
            reminder.dispatchStartedAt = nowProvider();
            await reminder.save();
            const result = await send({ ownerId: workspaceId, recipient, values: currentValues, callbackId: String(reminder._id) }, { config });
            // Atomic update avoids overwriting an early delivered/read webhook.
            if (result.simulated)
                await db.Reminder.updateOne({ _id: reminder._id, status: "queued" }, { $set: { outcome: "simulated" } });
            else {
                await db.Reminder.updateOne({ _id: reminder._id }, { $set: { messageId: result.messageId, acceptedAt: nowProvider() } });
                await baileys.flushReceipt(String(workspaceId), result.messageId);
                await db.Reminder.updateOne({ _id: reminder._id, status: "queued" }, { $set: { outcome: "accepted" } });
            }
            reminder = await db.Reminder.findOne({ _id: reminder._id, workspaceId });
            return { ok: true, simulated: result.simulated, reminder };
        }
        catch (error) {
            const known = error instanceof WhatsAppError;
            const uncertain = !known || error.uncertain;
            const code = known ? error.code : "DELIVERY_UNCERTAIN";
            const message = known ? error.message : "Dispatch state could not be persisted. Reconcile before retrying; this reservation will not be resent.";
            await db.Reminder.updateOne({ _id: reminder._id, status: "queued" }, { $set: {
                    outcome: uncertain ? "uncertain" : "failed", status: uncertain ? "queued" : "failed",
                    error: { code, message }, ...(uncertain ? {} : { failedAt: nowProvider() }),
                } });
            const stored = await db.Reminder.findOne({ _id: reminder._id, workspaceId });
            if (stored && ["sent", "delivered", "read"].includes(stored.status))
                return { ok: true, simulated: false, reminder: stored };
            return { ok: false, code, reminder: stored };
        }
    }
    return { attempt, snapshot };
}
module.exports = { createReminderService, DEFAULT_SETTINGS, ...createReminderService() };
