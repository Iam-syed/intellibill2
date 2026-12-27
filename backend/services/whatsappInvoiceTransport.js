const { getInvoiceDeliveryConfig } = require("../config/whatsappInvoiceDelivery");
const { normalizeIndianNumber } = require("../utils/whatsapp");
const { WhatsAppError } = require("./whatsappService");
const baileys = require("./whatsappBaileysService");

async function sendInvoiceDocument({ ownerId, recipient, pdf, filename, values, beforeSend = async () => {} }, { config = getInvoiceDeliveryConfig(), sendDocument = baileys.sendDocument } = {}) {
    if (!Buffer.isBuffer(pdf) || !pdf.subarray(0, 5).equals(Buffer.from("%PDF-")) || pdf.length > 5 * 1024 * 1024)
        throw new WhatsAppError("INVALID_PDF", "A generated PDF under 5 MB is required.");
    const normalizedRecipient = normalizeIndianNumber(recipient);
    if (config.mode === "dry-run" || (config.mode === "test" && (!normalizedRecipient || !config.testRecipients.includes(normalizedRecipient)))) {
        await beforeSend();
        return { simulated: true, ...(config.mode === "test" ? { simulationReason: normalizedRecipient ? "NOT_ALLOWLISTED_TEST_RECIPIENT" : "INVALID_DEMO_NUMBER" } : {}) };
    }
    if (!normalizedRecipient)
        throw new WhatsAppError("INVALID_NUMBER", "A valid customer WhatsApp number is required.");
    if (!config.sendingEnabled)
        throw new WhatsAppError("SENDING_DISABLED", "Invoice sending is disabled or configuration is incomplete.");
    if (config.mode === "test" && !config.testRecipients.includes(recipient))
        throw new WhatsAppError("TEST_RECIPIENT_NOT_ALLOWED", "Recipient is not in the server test allowlist.");
    await beforeSend();
    const [customer, business, invoice, total] = values.map(value => String(value || "").replace(/[\r\n\t]+/g, " ").slice(0, 300));
    const caption = "GST invoice " + invoice + " from " + business + ". Total: " + total + ". Thank you. Reply STOP to opt out of WhatsApp invoice messages.";
    return sendDocument(String(ownerId), recipient, pdf, filename, caption);
}
module.exports = { sendInvoiceDocument };
