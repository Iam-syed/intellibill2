// Read at call time so dotenv may load after modules are imported.
const { SHOP_WORKSPACE_ID } = require("./workspace");
function getWhatsAppConfig(env = process.env) {
    const requestedMode = env.WHATSAPP_MODE || "dry-run";
    const validMode = ["dry-run", "test", "production"].includes(requestedMode);
    const mode = validMode ? requestedMode : "disabled";
    const testRecipients = (env.WHATSAPP_TEST_RECIPIENTS || "")
        .split(",").map(n => n.trim().replace(/^\+/, "")).filter(n => /^91[6-9]\d{9}$/.test(n));
    const missing = [];
    if (mode === "test" && !testRecipients.length) missing.push("WHATSAPP_TEST_RECIPIENTS");
    if (env.WHATSAPP_API_VERSION && !/^v\d+\.\d+$/.test(env.WHATSAPP_API_VERSION)) missing.push("valid WHATSAPP_API_VERSION");
    return {
        provider: "baileys",
        mode,
        missing,
        sendingEnabled: ["test", "production"].includes(mode)
            && env.WHATSAPP_SENDING_ENABLED === "true" && missing.length === 0,
        schedulerEnabled: env.WHATSAPP_SCHEDULER_ENABLED === "true",
        // One shop has one shared WhatsApp connection, independent of the staff member logged in.
        ownerId: SHOP_WORKSPACE_ID,
        accessToken: env.WHATSAPP_ACCESS_TOKEN || "",
        phoneNumberId: env.WHATSAPP_PHONE_NUMBER_ID || "",
        businessAccountId: env.WHATSAPP_BUSINESS_ACCOUNT_ID || "",
        apiVersion: env.WHATSAPP_API_VERSION || "",
        appSecret: env.WHATSAPP_APP_SECRET || "",
        verifyToken: env.WHATSAPP_VERIFY_TOKEN || "",
        templateName: env.WHATSAPP_TEMPLATE_NAME || "intellibill_payment_reminder",
        templateLanguage: env.WHATSAPP_TEMPLATE_LANGUAGE || "en",
        testRecipients,
    };
}
function publicConnection(config) {
    return {
        provider: "baileys",
        mode: config.mode,
        sendingEnabled: config.sendingEnabled,
        schedulerEnabled: config.schedulerEnabled,
        configured: config.missing.length === 0,
        missing: config.missing,
        connectionStatus: "disconnected",
        templateName: config.templateName,
        templateLanguage: config.templateLanguage,
        note: config.mode === "dry-run"
            ? "Dry run only. No WhatsApp messages leave IntelliBill."
            : "Connect an owner's WhatsApp account by scanning the QR code. Live sending also requires the server sending flag.",
    };
}
module.exports = { getWhatsAppConfig, publicConnection };
