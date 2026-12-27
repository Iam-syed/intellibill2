const Settings = require("../models/WhatsAppSettings");
const Invoice = require("../models/Invoice");
const Reminder = require("../models/WhatsAppReminder");
const { SHOP_WORKSPACE_ID } = require("../config/workspace");
const { getWhatsAppConfig } = require("../config/whatsapp");
const { weeklySlot, weekKey } = require("../utils/whatsapp");
const { attempt } = require("./whatsappReminderService");
const { reconcile } = require("./whatsappWebhookService");
const baileys = require("./whatsappBaileysService");
function createScheduler(deps = {}) {
    const db = { Settings, Invoice, Reminder, ...deps };
    const send = deps.attempt || attempt;
    const getConfig = deps.getConfig || getWhatsAppConfig;
    const recover = deps.reconcile || reconcile;
    const getConnection = deps.getConnection || (deps.attempt ? async () => ({ connected: true }) : baileys.status);
    let running = false;
    async function tick(now = new Date()) {
        if (running)
            return;
        running = true;
        try {
            await recover();
            const config = getConfig();
            if (!config.schedulerEnabled)
                return;
            const settings = await db.Settings.find({ workspaceId: SHOP_WORKSPACE_ID, weeklyEnabled: true });
            let budget = 20;
            for (const setting of settings) {
                if (!weeklySlot(setting, now))
                    continue;
                if (config.mode !== "dry-run" && !((await getConnection(String(SHOP_WORKSPACE_ID))).connected))
                    continue;
                                const cursor = db.Invoice.find({ balanceAmount: { $gt: 0 }, paymentStatus: { $ne: "PAID" } }).sort({ _id: 1 }).cursor();
                try {
                    for await (const invoice of cursor) {
                        const dedupeKey = `${config.mode}:${SHOP_WORKSPACE_ID}:${invoice._id}:${weekKey(now, setting.timezone)}`;
                        if (await db.Reminder.exists({ dedupeKey }))
                            continue;
                        if (budget <= 0)
                            return;
                        try {
                            const result = await send(SHOP_WORKSPACE_ID, String(invoice._id), "weekly");
                            if (result.reminder)
                                budget--;
                        }
                        catch {
                            console.error("WhatsApp scheduler: an invoice attempt failed; continuing safely.");
                        }
                    }
                }
                finally {
                    await cursor.close();
                }
            }
        }
        catch {
            console.error("WhatsApp scheduler: database or configuration unavailable; next tick will recheck.");
        }
        finally {
            running = false;
        }
    }
    return { tick };
}
function startWhatsAppScheduler() {
    const scheduler = createScheduler();
    const timer = setInterval(() => void scheduler.tick(), 60000);
    timer.unref();
    // No startup dispatch. A future tick runs only if explicitly enabled.
    return () => clearInterval(timer);
}
module.exports = { createScheduler, startWhatsAppScheduler };
