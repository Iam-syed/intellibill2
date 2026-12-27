const { test } = require('node:test');
const assert = require('node:assert/strict');
const { getInvoiceDeliveryConfig } = require('../config/whatsappInvoiceDelivery');
const { sendInvoiceDocument } = require('../services/whatsappInvoiceTransport');
const { createInvoiceDeliveryService, invoiceEligibility } = require('../services/whatsappInvoiceDeliveryService');
const { createInvoiceWebhook } = require('../services/whatsappInvoiceDeliveryWebhook');
const { createInvoiceDeliveryWorker } = require('../services/whatsappInvoiceDeliveryWorker');
const { WhatsAppError } = require('../services/whatsappService');
const USER = '507f1f77bcf86cd799439011', OTHER = '507f1f77bcf86cd799439012', ID = '507f1f77bcf86cd799439013', CUSTOMER = '507f1f77bcf86cd799439014';
const PDF = Buffer.from('%PDF-1.7\nMOCK PDF FIXTURE ONLY\n%%EOF');
const CONFIG = { mode: 'test', sendingEnabled: true, ownerId: USER, phoneNumberId: '123', businessAccountId: '456', apiVersion: 'v27.0', accessToken: 'TEST_FIXTURE_ONLY', templateName: 'invoice_document', templateLanguage: 'en', testRecipients: ['919876543210'] };
function query(value) { return { populate() { return this; }, lean() { return this; }, sort() { return this; }, select() { return this; }, limit() { return this; }, then(resolve, reject) { return Promise.resolve(value).then(resolve, reject); } }; }
function matches(row, q) { return Object.entries(q).every(([k, v]) => { if (k === '$or')
    return v.some(p => matches(row, p)); if (v && typeof v === 'object') {
    if ('$in' in v)
        return v.$in.includes(row[k]);
    if ('$exists' in v)
        return (row[k] !== undefined) === v.$exists;
} return String(row[k]) === String(v); }); }
function harness(options = {}) {
    const invoice = { _id: ID, invoiceNumber: 'INV-TEST', grandTotal: 118, paidAmount: 118, balanceAmount: 0, paymentStatus: 'PAID', status: 'ISSUED', updatedAt: new Date('2026-11-29T10:00:00Z'), customer: { _id: CUSTOMER, name: 'Test customer', whatsappNumber: '9876543210' } };
    const consent = { optedIn: true, recipient: '919876543210' };
    const records = [];
    let sends = 0, renders = 0;
    const Delivery = { async create(data) { if (data.dedupeKey && records.some(r => r.dedupeKey === data.dedupeKey))
            throw Object.assign(Error('Duplicate'), { code: 11000 }); const row = { ...data, _id: String(records.length + 1).padStart(24, '0') }; records.push(row); return row; }, findOne(q) { return query(records.find(r => matches(r, q))); }, async findOneAndUpdate(q, u) { const row = records.find(r => matches(r, q)); if (row)
            Object.assign(row, u.$set); return row; }, async updateOne(q, u) { const row = records.find(r => matches(r, q)); if (row) {
            Object.assign(row, u.$set);
            for (const key of Object.keys(u.$unset || {}))
                delete row[key];
        } } };
    const service = createInvoiceDeliveryService({ Delivery, Invoice: { findOne(q) { assert.equal(String(q._id), ID); return query(q._id === ID ? invoice : null); } }, Consent: { findOne: () => query(consent) }, Company: { findOne: () => query({ companyName: 'Test business' }) }, User: { exists: async () => true }, getConfig: () => options.config || CONFIG,
        render: async (saved, settings) => { renders++; assert.equal(saved.invoiceNumber, 'INV-TEST'); assert.equal(settings.companyName, 'Test business'); if (options.renderError)
            throw Error('Render failed'); return { pdf: PDF, filename: 'Invoice-INV-TEST.pdf' }; }, transport: async (payload) => { sends++; if (options.onTransport)
            await options.onTransport(payload); await payload.beforeSend(); if (options.error)
            throw options.error; const normalized = require('../utils/whatsapp').normalizeIndianNumber(payload.recipient); return options.config?.mode === 'dry-run' || (options.config?.mode === 'test' && (!normalized || !options.config.testRecipients.includes(normalized))) ? { simulated: true } : { simulated: false, messageId: 'wamid.INVOICE_MOCK', mediaId: '789' }; } });
    return { service, records, invoice, consent, get sends() { return sends; }, get renders() { return renders; } };
}
test('invoice delivery defaults to dry-run independently of reminder production settings', () => {
    const config = getInvoiceDeliveryConfig({ WHATSAPP_MODE: 'production', WHATSAPP_SENDING_ENABLED: 'true' });
    assert.equal(config.mode, 'dry-run');
    assert.equal(config.sendingEnabled, false);
});
test('paid invoices are eligible; cancelled, walk-in, invalid number, opt-out and changed-number consent are rejected', () => {
    const h = harness();
    assert.equal(invoiceEligibility(h.invoice, h.consent), null);
    assert.equal(invoiceEligibility({ ...h.invoice, status: 'CANCELLED' }, h.consent), 'INVOICE_CANCELLED');
    assert.equal(invoiceEligibility({ ...h.invoice, customer: null }, h.consent), 'CUSTOMER_REQUIRED');
    assert.equal(invoiceEligibility({ ...h.invoice, customer: { name: 'A', whatsappNumber: 'bad' } }, h.consent), 'INVALID_NUMBER');
    assert.equal(invoiceEligibility(h.invoice, { ...h.consent, optedIn: false }), 'INVOICE_CONSENT_REQUIRED');
    assert.equal(invoiceEligibility(h.invoice, { ...h.consent, recipient: '919999999999' }), 'NUMBER_CHANGED_RECONSENT_REQUIRED');
    assert.equal(invoiceEligibility(h.invoice, { ...h.consent, optedOutAt: new Date() }), 'INVOICE_CONSENT_REQUIRED');
    assert.equal(invoiceEligibility(h.invoice, null, { dryRun: true }), null);
    assert.equal(invoiceEligibility({ ...h.invoice, customer: { name: 'A', whatsappNumber: 'bad' } }, null, { dryRun: true }), null);
    assert.equal(invoiceEligibility({ ...h.invoice, customer: { name: 'A', whatsappNumber: 'DEMO-NUMBER' } }, null, { allowTestSimulation: true }), null);
    assert.equal(invoiceEligibility({ ...h.invoice, status: 'CANCELLED', customer: { name: 'A', whatsappNumber: 'DEMO-NUMBER' } }, null, { allowTestSimulation: true }), 'INVOICE_CANCELLED');
});
test('reminder consent alone never grants invoice PDF consent', () => { const h = harness(); assert.equal(invoiceEligibility(h.invoice, null), 'INVOICE_CONSENT_REQUIRED'); });
test("live invoice PDF is sent as an attachment through the owner's Baileys session", async () => {
    let call, beforeSend = 0;
    const result = await sendInvoiceDocument({
        ownerId: USER, recipient: '919876543210', pdf: PDF, filename: 'Invoice.pdf',
        values: ['Customer', 'Business', 'INV-1', 'INR 118.00'],
        beforeSend: async () => { beforeSend++; },
    }, {
        config: CONFIG,
        sendDocument: async (...args) => { call = args; return { simulated: false, messageId: 'BAILEYS-INVOICE-MOCK' }; },
    });
    assert.equal(beforeSend, 1);
    assert.equal(call[0], USER);
    assert.equal(call[1], '919876543210');
    assert.deepEqual(call[2], PDF);
    assert.equal(call[3], 'Invoice.pdf');
    assert.match(call[4], /GST invoice INV-1/);
    assert.equal(result.messageId, 'BAILEYS-INVOICE-MOCK');
});
test('dry-run generates no WhatsApp document send and no fake message ID', async () => {
    let calls = 0, checked = 0;
    const result = await sendInvoiceDocument({
        ownerId: USER, recipient: '', pdf: PDF, filename: 'I.pdf', values: [],
        beforeSend: async () => { checked++; },
    }, { config: { ...CONFIG, mode: 'dry-run' }, sendDocument: async () => { calls++; } });
    assert.deepEqual(result, { simulated: true });
    assert.equal(calls, 0);
    assert.equal(checked, 1);
});
test('invalid demo invoice recipients in test mode are simulated and never reach Baileys', async () => {
    let calls = 0, checks = 0;
    const result = await sendInvoiceDocument({
        ownerId: USER, recipient: 'DEMO-NUMBER-NOT-ON-WHATSAPP', pdf: PDF, filename: 'I.pdf', values: [],
        beforeSend: async () => { checks++; },
    }, {
        config: { ...CONFIG, sendingEnabled: false, testRecipients: [] },
        sendDocument: async () => { calls++; throw Error('Invalid demo number must never be sent'); },
    });
    assert.equal(result.simulated, true);
    assert.equal(result.simulationReason, 'INVALID_DEMO_NUMBER');
    assert.equal(checks, 1);
    assert.equal(calls, 0);
});
test('invalid PDF and disabled sending are blocked while non-allowlisted test recipients are simulated', async () => {
    const data = { ownerId: USER, recipient: '919876543210', pdf: PDF, filename: 'I.pdf', values: [] };
    const sender = async () => assert.fail('Unexpected WhatsApp send');
    await assert.rejects(() => sendInvoiceDocument({ ...data, pdf: Buffer.from('not PDF') }, { config: CONFIG, sendDocument: sender }), e => e.code === 'INVALID_PDF');
    await assert.rejects(() => sendInvoiceDocument(data, { config: { ...CONFIG, sendingEnabled: false }, sendDocument: sender }), e => e.code === 'SENDING_DISABLED');
    const demo = await sendInvoiceDocument({ ...data, recipient: '919999999999' }, { config: CONFIG, sendDocument: sender });
    assert.equal(demo.simulated, true);
    assert.equal(demo.simulationReason, 'NOT_ALLOWLISTED_TEST_RECIPIENT');
});
test('uncertain Baileys document send remains uncertain and is not retried', async () => {
    let calls = 0;
    await assert.rejects(() => sendInvoiceDocument({
        ownerId: USER, recipient: '919876543210', pdf: PDF, filename: 'I.pdf', values: [],
    }, {
        config: CONFIG,
        sendDocument: async () => { calls++; throw new WhatsAppError('DELIVERY_UNCERTAIN', 'Uncertain', true); },
    }), e => e.code === 'DELIVERY_UNCERTAIN' && e.uncertain);
    assert.equal(calls, 1);
});
test('consent recheck failure prevents the Baileys document send', async () => {
    let calls = 0;
    await assert.rejects(() => sendInvoiceDocument({
        ownerId: USER, recipient: '919876543210', pdf: PDF, filename: 'I.pdf', values: [],
        beforeSend: async () => { throw new WhatsAppError('OPTED_OUT', 'Stopped'); },
    }, {
        config: CONFIG,
        sendDocument: async () => { calls++; return { messageId: 'SHOULD_NOT_SEND' }; },
    }), e => e.code === 'OPTED_OUT');
    assert.equal(calls, 0);
});
test('automatic/manual queue race reserves one delivery for an invoice and mode', async () => {
    const h = harness();
    const results = await Promise.all([h.service.enqueue(USER, ID, 'automatic'), h.service.enqueue(USER, ID, 'manual')]);
    assert.equal(results.filter(r => r.queued).length, 1);
    assert.equal(results.find(r => !r.queued).code, 'DUPLICATE_DELIVERY');
    assert.equal(h.records.length, 1);
});
test('another owner cannot enqueue, inspect or generate an invoice PDF', async () => {
    const h = harness();
    await assert.rejects(() => h.service.enqueue(OTHER, ID), e => e.code === 'NOT_FOUND');
    assert.equal(h.records.length, 0);
    assert.equal(h.renders, 0);
});
test('queue records skipped consent failures without reserving a send', async () => {
    const h = harness();
    h.consent.optedIn = false;
    const result = await h.service.enqueue(USER, ID);
    assert.equal(result.code, 'INVOICE_CONSENT_REQUIRED');
    assert.equal(result.delivery.dedupeKey, undefined);
    assert.equal(h.sends, 0);
});
test('worker stores PDF bytes/hash and acceptance without claiming delivery', async () => {
    const h = harness();
    const { delivery } = await h.service.enqueue(USER, ID);
    const result = await h.service.dispatch(delivery._id);
    assert.equal(h.renders, 1);
    assert.equal(h.sends, 1);
    assert.deepEqual(result.pdf, PDF);
    assert.equal(result.pdfSha256.length, 64);
    assert.equal(result.status, 'queued');
    assert.equal(result.outcome, 'accepted');
    assert.equal(result.messageId, 'wamid.INVOICE_MOCK');
    await h.service.dispatch(delivery._id);
    assert.equal(h.sends, 1);
});
test('invalid demo invoice numbers pass test workflow but PDF delivery is simulated', async () => {
    const h = harness({ config: { ...CONFIG, sendingEnabled: false, testRecipients: [] } });
    h.invoice.customer.whatsappNumber = 'DEMO-NOT-A-REAL-NUMBER';
    h.consent.optedIn = false;
    const queued = await h.service.enqueue(USER, ID);
    assert.equal(queued.queued, true);
    const result = await h.service.dispatch(queued.delivery._id);
    assert.equal(result.outcome, 'simulated');
    assert.equal(result.messageId, undefined);
    assert.equal(result.mediaId, undefined);
});
test('valid-format unapproved invoice recipient is simulated without WhatsApp consent', async () => {
    const h = harness({ config: { ...CONFIG, sendingEnabled: false, testRecipients: ['919876543210'] } });
    h.invoice.customer.whatsappNumber = '9333333333';
    h.consent.optedIn = false;
    const queued = await h.service.enqueue(USER, ID);
    assert.equal(queued.queued, true);
    const result = await h.service.dispatch(queued.delivery._id);
    assert.equal(result.outcome, 'simulated');
    assert.equal(result.messageId, undefined);
    assert.equal(result.mediaId, undefined);
});
test('dry-run renders/stores the actual PDF without WhatsApp consent or a recipient', async () => {
    const h = harness({ config: { ...CONFIG, mode: 'dry-run' } });
    h.consent.optedIn = false;
    h.invoice.customer = null;
    const { delivery } = await h.service.enqueue(USER, ID);
    const result = await h.service.dispatch(delivery._id);
    assert.equal(h.renders, 1);
    assert.equal(result.outcome, 'simulated');
    assert.equal(result.messageId, undefined);
    assert.equal(result.mediaId, undefined);
});
test('dry-run can be repeated for the same invoice', async () => {
    const h = harness({ config: { ...CONFIG, mode: 'dry-run' } });
    const first = await h.service.enqueue(USER, ID);
    const second = await h.service.enqueue(USER, ID);
    assert.equal(first.queued, true);
    assert.equal(second.queued, true);
    assert.equal(h.records.length, 2);
});
test('PDF-generation failure never invokes transport', async () => {
    const h = harness({ renderError: true });
    const { delivery } = await h.service.enqueue(USER, ID);
    const result = await h.service.dispatch(delivery._id);
    assert.equal(result.status, 'failed');
    assert.equal(result.error.code, 'PDF_GENERATION_FAILED');
    assert.equal(h.sends, 0);
});
test('consent recheck at dispatch blocks previously queued work', async () => {
    const h = harness();
    const { delivery } = await h.service.enqueue(USER, ID);
    h.consent.optedIn = false;
    const result = await h.service.dispatch(delivery._id);
    assert.equal(result.error.code, 'INVOICE_CONSENT_REQUIRED');
    assert.equal(h.sends, 0);
});
test('updated invoice between rendering and messaging is blocked', async () => {
    let h;
    h = harness({ onTransport: async () => { h.invoice.updatedAt = new Date('2026-11-29T11:00:00Z'); } });
    const { delivery } = await h.service.enqueue(USER, ID);
    const result = await h.service.dispatch(delivery._id);
    assert.equal(result.status, 'failed');
    assert.equal(result.error.code, 'INVOICE_CHANGED');
});
test('uncertain attempts retain reservation and are not dispatched twice', async () => {
    const h = harness({ error: new WhatsAppError('DELIVERY_UNCERTAIN', 'Uncertain', true) });
    const { delivery } = await h.service.enqueue(USER, ID);
    const result = await h.service.dispatch(delivery._id);
    assert.equal(result.outcome, 'uncertain');
    assert.equal(result.status, 'queued');
    await h.service.dispatch(delivery._id);
    assert.equal(h.sends, 1);
    assert.equal((await h.service.enqueue(USER, ID)).code, 'DUPLICATE_DELIVERY');
});
test('existing GST renderer generates real PDF bytes server-side', async () => {
    const { renderSavedInvoicePdf } = require('../services/invoicePdfService');
    const result = await renderSavedInvoicePdf({ invoiceNumber: 'PDF-TEST', items: [{ productName: 'Soap', hsnCode: '1234', quantity: 1, rate: 30, gstRate: 5, amount: 30 }], taxableAmount: 28.57, cgst: .72, sgst: .71, totalTax: 1.43, grandTotal: 30 }, { companyName: 'PDF TEST SELLER' });
    assert.equal(result.pdf.subarray(0, 5).toString(), '%PDF-');
    assert.ok(result.pdf.length > 1000);
    assert.equal(result.filename, 'Invoice-PDF-TEST.pdf');
    assert.ok(result.pdf.toString('latin1').includes('PDF TEST SELLER'));
});
function webhookHarness() {
    const jobs = [{ _id: ID, workspaceId: USER, mode: 'test', recipient: '919876543210', phoneNumberId: '123', businessAccountId: '456', status: 'queued', outcome: 'accepted', dispatchStartedAt: new Date(), messageId: 'wamid.INVOICE_MOCK' }], events = [], stops = [];
    const Delivery = { findOne: q => query(jobs.find(j => matches(j, q))), exists: async (q) => jobs.some(j => matches(j, q)), async updateOne(q, u) { const row = jobs.find(j => matches(j, q)); if (row) {
            Object.assign(row, u.$set);
            for (const key of Object.keys(u.$unset || {}))
                delete row[key];
        } } };
    const Event = { async findOneAndUpdate(q, u) { let e = events.find(e => e.eventKey === q.eventKey); if (!e) {
            e = { ...u.$setOnInsert, _id: String(events.length + 1) };
            events.push(e);
        } return e; }, async updateOne(q, u) { Object.assign(events.find(e => e._id === q._id), u.$set); }, find: () => query(events.filter(e => !e.processedAt)) };
    const service = createInvoiceWebhook({ Delivery, Event, Consent: { updateMany: async (q, u) => stops.push({ q, u }) } });
    const payload = (status = 'delivered') => ({ object: 'whatsapp_business_account', entry: [{ id: '456', changes: [{ field: 'messages', value: { metadata: { phone_number_id: '123' }, statuses: [{ id: 'wamid.INVOICE_MOCK', recipient_id: '919876543210', status, timestamp: '1795950000', biz_opaque_callback_data: `invoice:${ID}` }] } }] }] });
    return { service, jobs, events, stops, payload };
}
test('invoice webhooks deduplicate and never downgrade read to sent/failed', async () => {
    const h = webhookHarness();
    await h.service.handle(h.payload(), CONFIG);
    await h.service.handle(h.payload(), CONFIG);
    assert.equal(h.events.length, 1);
    assert.equal(h.jobs[0].status, 'delivered');
    await h.service.handle(h.payload('read'), CONFIG);
    await h.service.handle(h.payload('sent'), CONFIG);
    await h.service.handle(h.payload('failed'), CONFIG);
    assert.equal(h.jobs[0].status, 'read');
});
test('early invoice callback identifies delivery before message ID persistence', async () => {
    const h = webhookHarness();
    delete h.jobs[0].messageId;
    await h.service.handle(h.payload('read'), CONFIG);
    assert.equal(h.jobs[0].status, 'read');
    assert.equal(h.jobs[0].messageId, 'wamid.INVOICE_MOCK');
});
test('foreign account/recipient and reminder callback IDs cannot mutate invoice jobs', async () => {
    const h = webhookHarness();
    const foreign = h.payload();
    foreign.entry[0].id = 'other';
    await h.service.handle(foreign, CONFIG);
    assert.equal(h.events.length, 0);
    const other = h.payload();
    other.entry[0].changes[0].value.statuses[0].recipient_id = '919999999999';
    await h.service.handle(other, CONFIG);
    assert.equal(h.jobs[0].status, 'queued');
    const reminder = h.payload();
    reminder.entry[0].changes[0].value.statuses[0].id = 'wamid.REMINDER';
    reminder.entry[0].changes[0].value.statuses[0].biz_opaque_callback_data = ID;
    await h.service.handle(reminder, CONFIG);
    assert.equal(h.jobs[0].status, 'queued');
});
test('signed STOP processing revokes only the configured invoice-consent owner', async () => {
    const h = webhookHarness();
    const p = h.payload();
    p.entry[0].changes[0].value.messages = [{ from: '919876543210', timestamp: '1795950000', text: { body: 'STOP' } }];
    await h.service.handle(p, CONFIG);
    assert.equal(h.stops.length, 1);
    assert.equal(h.stops[0].q.workspaceId, USER);
    assert.equal(h.stops[0].u.$set.optedIn, false);
});
test('invoice routes require JWT and a still-existing user', () => {
    const { router } = require('../routes/whatsappInvoiceDeliveryRoutes');
    assert.equal(router.stack[0].handle.name, 'protect');
    assert.equal(router.stack[2].handle.name, 'requireInvoiceDeliveryUser');
});
test('worker limits a tick and ignores overlapping invocations', async () => {
    let resolve, dispatches = 0;
    const barrier = new Promise(r => { resolve = r; });
    const worker = createInvoiceDeliveryWorker({ Delivery: { find: () => query([{ _id: ID }]) }, reconcile: async () => { }, dispatch: async () => { dispatches++; await barrier; } });
    const first = worker.tick();
    await new Promise(r => setImmediate(r));
    await worker.tick();
    assert.equal(dispatches, 1);
    resolve();
    await first;
});
test('automatic queue failure does not turn a saved sale into an error', async (t) => {
    const Invoice = require('../models/Invoice'), Product = require('../models/Product'), Company = require('../models/CompanySettings'), Ledger = require('../models/Ledger');
    t.mock.method(Product, 'findById', async () => ({ _id: ID, name: 'Soap', price: 30, gstRate: 5, stock: 10 }));
    t.mock.method(Product, 'findByIdAndUpdate', async () => ({}));
    t.mock.method(Company, 'findOne', async () => ({ currentInvoiceNumber: 1, financialYear: '2026-27', save: async () => { } }));
    t.mock.method(Invoice, 'create', async (data) => ({ ...data, _id: ID }));
    t.mock.method(Ledger, 'create', async (data) => ({ ...data, _id: ID }));
    t.mock.method(require('../middleware/whatsappInvoiceDeliveryMiddleware'), 'initializeInvoiceDelivery', async () => { });
    t.mock.method(require('../services/whatsappInvoiceDeliveryService'), 'enqueue', async () => { throw Error('Queue down'); });
    const response = { status(n) { this.code = n; return this; }, json(body) { this.body = body; } };
    await require('../controllers/invoiceController').createInvoice({ user: { id: USER }, body: { walkInCustomer: { name: 'Test' }, items: [{ productId: ID, quantity: 1 }], paidAmount: 30, paymentMethod: 'cash' } }, response);
    assert.equal(response.code, 201);
    assert.equal(response.body.invoiceDelivery.code, 'DELIVERY_QUEUE_UNAVAILABLE');
    assert.equal(response.body.invoice.invoiceNumber, '1/2026-27');
});
test('failed invoice webhook stores a sanitized error code', async () => {
    const h = webhookHarness();
    const payload = h.payload('failed');
    payload.entry[0].changes[0].value.statuses[0].errors = [{ code: 131031, message: 'RAW PROVIDER TEXT' }];
    await h.service.handle(payload, CONFIG);
    assert.equal(h.jobs[0].status, 'failed');
    assert.equal(h.jobs[0].error.code, '131031');
    assert.equal(h.jobs[0].error.message.includes('RAW PROVIDER TEXT'), false);
});
