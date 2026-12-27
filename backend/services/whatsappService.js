const { getWhatsAppConfig } = require("../config/whatsapp");
const { normalizeIndianNumber } = require("../utils/whatsapp");
const baileys = require("./whatsappBaileysService");
const { WhatsAppError } = require("./whatsappError");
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
async function sendTemplate({ ownerId, recipient, values }, { config = getWhatsAppConfig(), sendText = baileys.sendText } = {}) {
    const normalizedRecipient = normalizeIndianNumber(recipient);
    // Only explicitly approved test recipients can trigger a real send. Every other test recipient is simulated.
    if (config.mode === "test" && (!normalizedRecipient || !config.testRecipients.includes(normalizedRecipient)))
        return { simulated: true, simulationReason: normalizedRecipient ? "NOT_ALLOWLISTED_TEST_RECIPIENT" : "INVALID_DEMO_NUMBER" };
    if (!normalizedRecipient)
        throw new WhatsAppError("INVALID_WHATSAPP_NUMBER", "A valid Indian WhatsApp mobile number is required.");
    if (config.mode === "dry-run") return { simulated: true };
    if (!config.sendingEnabled)
        throw new WhatsAppError("SENDING_DISABLED", "Live WhatsApp sending is disabled or configuration is incomplete.");
    if (config.mode === "test" && !config.testRecipients.includes(recipient))
        throw new WhatsAppError("TEST_RECIPIENT_NOT_ALLOWED", "Recipient is not in the server test allowlist.");
    return sendText(String(ownerId), recipient, buildReminderText(values));
}
async function checkConnection({ config = getWhatsAppConfig(), fetchImpl = globalThis.fetch } = {}) {
    if (config.mode === "dry-run" || config.mode === "disabled")
        throw new WhatsAppError("DRY_RUN", "Dry run does not contact Meta.");
    if (config.missing?.length)
        throw new WhatsAppError("CONFIGURATION_REQUIRED", "Complete legacy Meta diagnostic configuration first.");
    async function get(path) {
        let response, body;
        try {
            response = await fetchImpl("https://graph.facebook.com/" + config.apiVersion + "/" + path, {
                headers: { Authorization: "Bearer " + config.accessToken },
                signal: AbortSignal.timeout(15000), redirect: "error",
            });
            body = await response.json();
        } catch {
            throw new WhatsAppError("CONNECTION_CHECK_FAILED", "Legacy Meta read-only check failed. No message was sent.");
        }
        if (!response.ok || body.error)
            throw new WhatsAppError(body.error?.code || response.status, "Legacy Meta read-only check was rejected.");
        return body;
    }
    const phones = await get(config.businessAccountId + "/phone_numbers?fields=id&limit=100");
    if (!phones.data?.some(phone => String(phone.id) === config.phoneNumberId))
        throw new WhatsAppError("PHONE_NOT_IN_ACCOUNT", "Configured phone was not found in this WhatsApp business account.");
    const templates = await get(config.businessAccountId + "/message_templates?name=" + encodeURIComponent(config.templateName) + "&fields=name,status,language,parameter_format,components&limit=100");
    const template = templates.data?.find(item => item.name === config.templateName && item.language === config.templateLanguage && item.status === "APPROVED");
    const body = template?.components?.find(component => component.type === "BODY");
    const placeholders = body?.text?.match(/\{\{\s*\d+\s*\}\}/g) || [];
    const parameters = [...new Set(placeholders.map(value => Number(value.replace(/\D/g, ""))))].sort((a, b) => a - b);
    if (!template || template.parameter_format === "NAMED" || parameters.join(",") !== "1,2,3,4,5"
        || template.components.some(component => !["BODY", "FOOTER"].includes(component.type)))
        throw new WhatsAppError("TEMPLATE_NOT_READY", "Legacy Meta template is not an approved positional five-parameter template.");
    return { connectionStatus: "verified-configuration", note: "Legacy Meta phone/template configuration was checked; it is not used for QR-based sending." };
}
module.exports = { sendTemplate, buildReminderText, checkConnection, WhatsAppError };
