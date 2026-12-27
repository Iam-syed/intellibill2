const { getWhatsAppConfig } = require("../config/whatsapp");
const { normalizeIndianNumber } = require("../utils/whatsapp");
const baileys = require("./whatsappBaileysService");
class WhatsAppError extends Error {
    constructor(code, message, uncertain = false) { super(message); this.code = String(code); this.uncertain = uncertain; }
}
function buildReminderText(values) {
    const [customer, business, invoice, outstanding, dueDate] = values.map(value => String(value || "").replace(/[\r\n\t]+/g, " ").slice(0, 300));
    return [
        "Hello " + customer + ",",
        "This is a payment reminder from " + business + " for invoice " + invoice + ".",
        "Outstanding amount: " + outstanding + ".",
        "Due date: " + dueDate + ".",
        "If you have already paid, please ignore this message.",
        "Reply STOP to opt out of future payment reminders.",
    ].join("\n");
}
async function sendTemplate({ ownerId, recipient, values }, { config = getWhatsAppConfig() } = {}) {
    if (!normalizeIndianNumber(recipient))
        throw new WhatsAppError("INVALID_WHATSAPP_NUMBER", "A valid Indian WhatsApp mobile number is required.");
    if (config.mode === "dry-run") return { simulated: true };
    if (!config.sendingEnabled)
        throw new WhatsAppError("SENDING_DISABLED", "Live WhatsApp sending is disabled or configuration is incomplete.");
    if (config.mode === "test" && !config.testRecipients.includes(recipient))
        throw new WhatsAppError("TEST_RECIPIENT_NOT_ALLOWED", "Recipient is not in the server test allowlist.");
    return baileys.sendText(String(ownerId), recipient, buildReminderText(values));
}
module.exports = { sendTemplate, buildReminderText, WhatsAppError };
