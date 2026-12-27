const crypto = require("node:crypto");
const Invoice = require("../models/Invoice"), Company = require("../models/CompanySettings");
const Consent = require("../models/WhatsAppInvoiceConsent"), Delivery = require("../models/WhatsAppInvoiceDelivery");
const { getInvoiceDeliveryConfig } = require("../config/whatsappInvoiceDelivery");
const { normalizeIndianNumber } = require("../utils/whatsapp");
const { WhatsAppError } = require("./whatsappService");
const { renderSavedInvoicePdf } = require("./invoicePdfService");
const { sendInvoiceDocument } = require("./whatsappInvoiceTransport");
const baileys = require("./whatsappBaileysService");
function invoiceEligibility(invoice, consent, { dryRun = false, allowTestSimulation = false } = {}) {
    if (!invoice)
        return "NOT_FOUND";
    if (invoice.status === "CANCELLED" || invoice.cancelledAt)
        return "INVOICE_CANCELLED";
    // A dry run only renders a local PDF; it does not need a recipient or WhatsApp consent.
    if (dryRun)
        return null;
    if (!invoice.customer?.name)
        return "CUSTOMER_REQUIRED";
    const recipient = normalizeIndianNumber(invoice.customer?.whatsappNumber) || "";
    // Test-mode recipients outside the approved real-send allowlist are simulated only.
    if (allowTestSimulation)
        return null;
    if (!recipient)
        return "INVALID_NUMBER";
    if (!consent?.optedIn || consent.optedOutAt)
        return "INVOICE_CONSENT_REQUIRED";
    if (consent.recipient !== recipient)
        return "NUMBER_CHANGED_RECONSENT_REQUIRED";
    return null; // Paid invoices are eligible for delivery; this is not a payment reminder.
}
function createInvoiceDeliveryService(deps = {}) {
    const db = { Invoice, Company, Consent, Delivery, ...deps };
    const getConfig = deps.getConfig || getInvoiceDeliveryConfig;
    const render = deps.render || renderSavedInvoicePdf, transport = deps.transport || sendInvoiceDocument;
    const getConnection = deps.getConnection || (deps.transport ? async () => ({ connected: true }) : baileys.status);
    async function snapshot(workspaceId, id) {
        const invoice = await db.Invoice.findOne({ _id: id }).populate("customer").lean();
        if (!invoice)
            throw new WhatsAppError("NOT_FOUND", "Invoice not found in your account.");
        const consent = invoice.customer?._id ? await db.Consent.findOne({ workspaceId, customer: invoice.customer._id }) : null;
        return { invoice, consent };
    }
    async function enqueue(workspaceId, id, source = "manual") {
        const { invoice, consent } = await snapshot(workspaceId, id), config = getConfig();
        const dryRun = config.mode === "dry-run";
        const normalizedRecipient = normalizeIndianNumber(invoice.customer?.whatsappNumber);
        const testSimulationOnly = config.mode === "test" && (!normalizedRecipient || !config.testRecipients.includes(normalizedRecipient));
        const connection = !dryRun && !testSimulationOnly ? await getConnection(String(workspaceId)) : null;
        const reason = invoiceEligibility(invoice, consent, { dryRun, allowTestSimulation: testSimulationOnly })
            || (!dryRun && !testSimulationOnly && !config.sendingEnabled ? "SENDING_DISABLED" : null)
            || (!dryRun && !testSimulationOnly && !connection?.connected ? "WHATSAPP_NOT_CONNECTED" : null)
            || (!testSimulationOnly && config.mode === "test" && !config.testRecipients.includes(normalizeIndianNumber(invoice.customer.whatsappNumber)) ? "TEST_RECIPIENT_NOT_ALLOWED" : null);
        const data = { workspaceId, invoice: id, customer: invoice.customer?._id, invoiceNumber: invoice.invoiceNumber, recipient: normalizeIndianNumber(invoice.customer?.whatsappNumber) || String(invoice.customer?.whatsappNumber || "").trim(), mode: config.mode, source,
             };
        if (reason) {
            const delivery = await db.Delivery.create({ ...data, status: "failed", outcome: "skipped", error: { code: reason, message: reason.replaceAll("_", " ") } });
            return { queued: false, code: reason, delivery };
        }
        try {
            return { queued: true, delivery: await db.Delivery.create({ ...data, ...(dryRun ? {} : { dedupeKey: `${workspaceId}:${id}:${config.mode}` }), status: "queued", outcome: "pending" }) };
        }
        catch (error) {
            if (error.code !== 11000)
                throw error;
            return { queued: false, code: "DUPLICATE_DELIVERY", delivery: await db.Delivery.findOne({ dedupeKey: `${workspaceId}:${id}:${config.mode}` }) };
        }
    }
    async function dispatch(id) {
        // Durable, atomic claim shared by automatic and manual requests and all worker processes.
        const job = await db.Delivery.findOneAndUpdate({ _id: id, status: "queued", outcome: "pending", dispatchStartedAt: { $exists: false } }, { $set: { dispatchStartedAt: new Date() } }, { returnDocument: "after" });
        if (!job)
            return;
        try {
            const config = getConfig();
            if (config.mode !== job.mode)
                throw new WhatsAppError("MODE_CHANGED", "Delivery mode changed. This job will not be sent.");
                        const { invoice, consent } = await snapshot(job.workspaceId, job.invoice);
            const normalizedRecipient = normalizeIndianNumber(invoice.customer?.whatsappNumber);
            const testSimulationOnly = config.mode === "test" && (!normalizedRecipient || !config.testRecipients.includes(normalizedRecipient));
            const reason = invoiceEligibility(invoice, consent, { dryRun: config.mode === "dry-run", allowInvalidNumberSimulation: testSimulationOnly });
            if (reason)
                throw new WhatsAppError(reason, reason.replaceAll("_", " "));
            const company = await db.Company.findOne().lean();
            if (!company?.companyName)
                throw new WhatsAppError("COMPANY_REQUIRED", "Company settings are required to generate the GST PDF.");
            let generated;
            try {
                generated = await render(invoice, company);
            }
            catch {
                throw new WhatsAppError("PDF_GENERATION_FAILED", "GST invoice PDF could not be generated. No message was sent.");
            }
            const recipient = normalizeIndianNumber(invoice.customer?.whatsappNumber) || String(invoice.customer?.whatsappNumber || "").trim();
            const invoiceVersion = String(invoice.updatedAt), customerSnapshot = JSON.stringify(invoice.customer);
            await db.Delivery.updateOne({ _id: job._id }, { $set: { pdf: generated.pdf, filename: generated.filename, pdfSha256: crypto.createHash("sha256").update(generated.pdf).digest("hex"), invoiceUpdatedAt: invoice.updatedAt, recipient } });
            const beforeSend = async () => {
                const latest = await snapshot(job.workspaceId, job.invoice);
                const latestNormalizedRecipient = normalizeIndianNumber(latest.invoice.customer?.whatsappNumber);
                const latestTestSimulationOnly = config.mode === "test" && (!latestNormalizedRecipient || !config.testRecipients.includes(latestNormalizedRecipient));
                const blocked = invoiceEligibility(latest.invoice, latest.consent, { dryRun: config.mode === "dry-run", allowTestSimulation: latestTestSimulationOnly });
                if (blocked)
                    throw new WhatsAppError(blocked, blocked.replaceAll("_", " "));
                if ((normalizeIndianNumber(latest.invoice.customer?.whatsappNumber) || String(latest.invoice.customer?.whatsappNumber || "").trim()) !== recipient || String(latest.invoice.updatedAt) !== invoiceVersion || JSON.stringify(latest.invoice.customer) !== customerSnapshot)
                    throw new WhatsAppError("INVOICE_CHANGED", "Invoice/customer changed during PDF generation. No message was sent.");
            };
            const values = [invoice.customer?.name || invoice.customerName || "Walk-in customer", company.companyName, invoice.invoiceNumber, `INR ${Number(invoice.grandTotal).toFixed(2)}`].map(v => String(v).replace(/[\r\n\t]+/g, " ").slice(0, 300));
            const result = await transport({ ownerId: job.workspaceId, recipient, pdf: generated.pdf, filename: generated.filename, values, callbackId: String(job._id), beforeSend }, { config });
            if (result.simulated)
                await db.Delivery.updateOne({ _id: job._id, status: "queued" }, { $set: { outcome: "simulated" } });
            else {
                await db.Delivery.updateOne({ _id: job._id }, { $set: { messageId: result.messageId, mediaId: result.mediaId, acceptedAt: new Date() } });
                await baileys.flushReceipt(String(job.workspaceId), result.messageId);
                await db.Delivery.updateOne({ _id: job._id, status: "queued" }, { $set: { outcome: "accepted" } });
            }
        }
        catch (error) {
            const known = error instanceof WhatsAppError, uncertain = !known || error.uncertain;
            await db.Delivery.updateOne({ _id: job._id, status: "queued" }, { $set: { status: uncertain ? "queued" : "failed", outcome: uncertain ? "uncertain" : "failed", error: { code: known ? error.code : "DELIVERY_UNCERTAIN", message: known ? error.message : "Delivery state is uncertain. Reconcile before retrying." }, ...(uncertain ? {} : { failedAt: new Date() }) } });
        }
        return db.Delivery.findOne({ _id: job._id, workspaceId: job.workspaceId });
    }
    return { enqueue, dispatch, snapshot };
}
module.exports = { createInvoiceDeliveryService, invoiceEligibility, ...createInvoiceDeliveryService() };
