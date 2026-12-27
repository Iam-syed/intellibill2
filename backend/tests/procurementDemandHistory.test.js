const { test } = require('node:test');
const assert = require('node:assert/strict');
const { parseHistoryQuery, ProcurementError } = require('../procurement/validation');
const { buildHistoryPipeline, MAX_SOURCE_INVOICES, MAX_SOURCE_LINES } = require('../procurement/aggregation');
const { formatProductHistory, createDemandHistoryService } = require('../procurement/demandHistoryService');
const { createProcurementRouter } = require('../procurement/routes');
const mongoose = require('mongoose');
const OWNER = '507f1f77bcf86cd799439011', OTHER = '507f1f77bcf86cd799439012', PRODUCT = '507f1f77bcf86cd799439013', P2 = '507f1f77bcf86cd799439014';
const NOW = new Date('2026-11-29T08:00:00Z');
function range(overrides = {}) { return parseHistoryQuery({ from: '2026-11-01', to: '2026-11-03', minObservedDays: '2', ...overrides }, PRODUCT, NOW); }
function query(value) { return { select() { return this; }, limit() { return this; }, maxTimeMS() { return this; }, lean() { return Promise.resolve(value); } }; }
function daily(date, overrides = {}) { return { date, quantitySold: 3, candidateInvoiceCount: 1, sourceInvoiceCount: 1, excludedCancelledInvoiceCount: 0, legacyStatusInvoiceCount: 0, duplicateProductLineInvoiceCount: 0, validItemCount: 1, invalidItemCount: 0, ...overrides }; }
const product = { _id: PRODUCT, name: 'Same product name' };
test('default range is the last 30 completed IST dates', () => {
    const parsed = parseHistoryQuery({}, PRODUCT, NOW);
    assert.equal(parsed.from, '2026-10-30');
    assert.equal(parsed.to, '2026-11-28');
    assert.equal(parsed.days, 30);
    assert.equal(parsed.timezone, 'Asia/Kolkata');
    assert.equal(parsed.start.toISOString(), '2026-10-29T18:30:00.000Z');
    assert.equal(parsed.endExclusive.toISOString(), '2026-11-28T18:30:00.000Z');
});
test('strict calendar validation rejects malformed, impossible, future and reversed ranges', () => {
    for (const q of [{ from: '2026-02-30' }, { from: '2026-2-01' }, { to: '2026-11-30' }, { from: '2026-11-04', to: '2026-11-03' }, { to: ['2026-11-03'] }, { from: '0000-01-01' }])
        assert.throws(() => range(q), ProcurementError);
    assert.equal(range({ from: '2024-02-29', to: '2024-03-01' }).days, 2);
});
test('historical bounds enforce maximum 366 inclusive days', () => {
    assert.equal(range({ from: '2025-11-28', to: '2026-11-28' }).days, 366);
    assert.throws(() => range({ from: '2025-11-27', to: '2026-11-28' }), e => e.code === 'RANGE_TOO_LARGE');
});
test('today is explicitly partial and query ends at the request cutoff', () => {
    const r = range({ from: '2026-11-29', to: '2026-11-29' });
    assert.equal(r.endExclusive.toISOString(), NOW.toISOString());
    const result = formatProductHistory(product, { daily: [daily('2026-11-29')] }, r);
    assert.equal(result.daily[0].observation, 'partial');
    assert.equal(result.daily[0].isPartialCalendarDay, true);
    assert.equal(result.summary.usableObservedDays, 0);
    assert.ok(result.dataQuality.flags.includes('CURRENT_DAY_PARTIAL'));
});
test('IST dates advance at 18:30 UTC, not the server local midnight', () => {
    const a = parseHistoryQuery({}, PRODUCT, new Date('2026-11-28T18:29:59Z')), b = parseHistoryQuery({}, PRODUCT, new Date('2026-11-28T18:30:00Z'));
    assert.equal(a.to, '2026-11-27');
    assert.equal(b.to, '2026-11-28');
});
test('product ObjectIds normalize and batches reject invalid/duplicate/excess products', () => {
    const id = 'ABCDEFABCDEFABCDEFABCDEF';
    assert.equal(parseHistoryQuery({}, id, NOW).productIds[0], id.toLowerCase());
    assert.deepEqual(parseHistoryQuery({ productIds: `${PRODUCT},${P2}` }, undefined, NOW).productIds, [PRODUCT, P2]);
    for (const productIds of ['', `${PRODUCT},${PRODUCT}`, 'not-an-id', Array(21).fill(PRODUCT).join(',')])
        assert.throws(() => parseHistoryQuery({ productIds }, undefined, NOW), ProcurementError);
});
test('employee ownership overrides, operators and unsupported query keys are rejected', () => {
    for (const q of [{ user: OTHER }, { ownerId: OTHER }, { paymentStatus: 'PAID' }, { from: { $gte: '2026-01-01' } }, { minObservedDays: ['2'] }])
        assert.throws(() => parseHistoryQuery(q, PRODUCT, NOW), ProcurementError);
    for (const value of ['0', '-1', '1.5', '367', 'abc'])
        assert.throws(() => range({ minObservedDays: value }), e => e.code === 'INVALID_THRESHOLD');
});
test('pipeline matches company-wide invoices, product ObjectIds and date before grouping; payment status is never filtered', () => {
    const id = new mongoose.Types.ObjectId(PRODUCT), pipeline = buildHistoryPipeline([id], range());
    assert.equal(Object.hasOwn(pipeline[0].$match, 'user'), false);
    assert.equal(String(pipeline[0].$match['items.product'].$in[0]), PRODUCT);
    const text = JSON.stringify(pipeline);
    assert.equal(text.includes('paymentStatus'), false);
    assert.equal(text.includes('productName'), false);
    assert.ok(text.includes('CANCELLED'));
    assert.ok(text.includes('cancelledAt'));
    assert.ok(text.includes('Asia/Kolkata'));
    assert.equal(pipeline[1].$limit, MAX_SOURCE_INVOICES + 1);
    assert.equal(pipeline[3].$facet.lineScope[1].$limit, MAX_SOURCE_LINES + 1);
});
test('missing dates remain null; no invoice history is not a zero-demand series', () => {
    const result = formatProductHistory(product, null, range());
    assert.deepEqual(result.daily.map(d => d.quantitySold), [null, null, null]);
    assert.deepEqual(result.daily.map(d => d.observation), ['missing', 'missing', 'missing']);
    assert.equal(result.summary.knownQuantitySold, 0);
    assert.equal(result.summary.quantityComplete, false);
    assert.equal(result.dataQuality.historyAssessment, 'INSUFFICIENT_HISTORY');
    assert.equal(result.summary.missingDates.length, 3);
});
test('valid days preserve quantities and source counts, with gaps and threshold separately assessed', () => {
    const result = formatProductHistory(product, { daily: [daily('2026-11-01'), daily('2026-11-03', { quantitySold: 2 })] }, range());
    assert.deepEqual(result.daily.map(d => d.quantitySold), [3, null, 2]);
    assert.equal(result.summary.knownQuantitySold, 5);
    assert.equal(result.summary.sourceInvoiceCount, 2);
    assert.equal(result.summary.usableObservedDays, 2);
    assert.equal(result.dataQuality.historyAssessment, 'OBSERVED_HISTORY_THRESHOLD_MET');
    assert.equal(result.dataQuality.forecastReadiness, 'NOT_EVALUATED');
    assert.ok(result.dataQuality.flags.includes('MISSING_DATES_NOT_ZERO_FILLED'));
});
test('isolated procurement demo fixtures contribute to forecasts without becoming invoice counts', () => {
    const result = formatProductHistory(product, null, range(), [
        { dateKey: '2026-11-01', quantitySold: 7 },
        { dateKey: '2026-11-03', quantitySold: 4 }
    ]);
    assert.deepEqual(result.daily.map(d => d.quantitySold), [7, null, 4]);
    assert.deepEqual(result.daily.map(d => d.observation), ['observed', 'missing', 'observed']);
    assert.equal(result.summary.demoFixtureCount, 2);
    assert.equal(result.summary.sourceInvoiceCount, 0);
    assert.ok(result.dataQuality.flags.includes('DEMO_FORECAST_FIXTURES_INCLUDED'));
    assert.equal(result.dataQuality.demoFixturesIncluded, true);
});
test('invalid and mixed lines are distinguished instead of claiming complete daily quantities', () => {
    const result = formatProductHistory(product, { daily: [daily('2026-11-01', { quantitySold: 0, validItemCount: 0, invalidItemCount: 1 }), daily('2026-11-02', { quantitySold: 4, validItemCount: 1, invalidItemCount: 1 })] }, range());
    assert.equal(result.daily[0].quantitySold, null);
    assert.equal(result.daily[0].observation, 'invalid');
    assert.equal(result.daily[1].quantitySold, 4);
    assert.equal(result.daily[1].observation, 'partial');
    assert.equal(result.summary.invalidItemCount, 2);
    assert.equal(result.summary.quantityComplete, false);
    assert.equal(result.summary.usableObservedDays, 0);
});
test('cancelled-only source dates remain missing, with explicit exclusion counts', () => {
    const result = formatProductHistory(product, { daily: [daily('2026-11-01', { quantitySold: 0, sourceInvoiceCount: 0, excludedCancelledInvoiceCount: 1, validItemCount: 0 })] }, range());
    assert.equal(result.daily[0].quantitySold, null);
    assert.equal(result.daily[0].observation, 'missing');
    assert.equal(result.summary.excludedCancelledInvoiceCount, 1);
});
test('duplicate product lines and missing legacy statuses remain visible', () => {
    const result = formatProductHistory(product, { daily: [daily('2026-11-01', { quantitySold: 7, validItemCount: 2, duplicateProductLineInvoiceCount: 1, legacyStatusInvoiceCount: 1 })] }, range());
    assert.equal(result.daily[0].quantitySold, 7);
    assert.ok(result.dataQuality.flags.includes('DUPLICATE_PRODUCT_LINES_SUMMED'));
    assert.ok(result.dataQuality.flags.includes('LEGACY_INVOICE_STATUS_MISSING'));
});
test('nonfinite or unsafe aggregates are not returned as credible totals', () => {
    const result = formatProductHistory(product, { daily: [daily('2026-11-01', { quantitySold: Infinity })] }, range());
    assert.equal(result.daily[0].quantitySold, null);
    assert.equal(result.summary.knownQuantitySold, null);
    assert.ok(result.dataQuality.flags.includes('QUANTITY_SUM_UNSAFE'));
});
test('service reads the shared company catalogue without employee ownership filters', async () => {
    let productQuery, aggregates = 0;
    const service = createDemandHistoryService({ ProductModel: { find: q => { productQuery = q; return query([product]); } }, InvoiceModel: { aggregate: () => ({ option: async () => { aggregates++; return [{ invoiceScope: [{ count: 0 }], lineScope: [{ count: 0 }], history: [] }]; } }) } });
    await service.getHistory(range());
    assert.deepEqual(productQuery, { _id: { $in: [new mongoose.Types.ObjectId(PRODUCT)] } });
    assert.equal(aggregates, 1);
});
test('service uses bounded aggregation options and never fetches invoices into application memory', async () => {
    let pipeline, options;
    const service = createDemandHistoryService({ ProductModel: { find: () => query([product]) }, InvoiceModel: { aggregate: p => { pipeline = p; return { option: async (o) => { options = o; return [{ invoiceScope: [{ count: 2 }], lineScope: [{ count: 3 }], history: [{ _id: PRODUCT, daily: [daily('2026-11-01', { validItemCount: 3, quantitySold: 8 })] }] }]; } }; } } });
    const result = await service.getHistory(range());
    assert.ok(pipeline[3].$facet);
    assert.deepEqual(options, { maxTimeMS: 5000, allowDiskUse: false });
    assert.equal(result.source.matchedInvoiceCount, 2);
    assert.equal(result.source.matchedItemCount, 3);
    assert.equal(result.products[0].productId, PRODUCT);
});
test('history service loads isolated demo fixtures separately from invoice aggregation', async () => {
    const fixture = { product: PRODUCT, dateKey: '2026-11-01', quantitySold: 9 };
    const service = createDemandHistoryService({
        ProductModel: { find: () => query([product]) },
        InvoiceModel: { aggregate: () => ({ option: async () => [{ invoiceScope: [{ count: 0 }], lineScope: [{ count: 0 }], history: [] }] }) },
        DemoDemandModel: { find: q => { assert.equal(q.seedKey, 'METROTECH-PROCUREMENT-DEMO'); assert.deepEqual(q.product.$in.map(String), [PRODUCT]); return query([fixture]); } }
    });
    const result = await service.getHistory(range());
    assert.equal(result.source.matchedInvoiceCount, 0);
    assert.deepEqual(result.source.demoForecastFixtures, { included: true, recordCount: 1, isolatedFromFinancialRecords: true });
    assert.equal(result.products[0].daily[0].quantitySold, 9);
    assert.equal(result.products[0].dataQuality.demoFixturesIncluded, true);
});
test('source-volume caps reject requests rather than returning silently truncated data', async () => {
    for (const scope of [{ invoiceScope: [{ count: MAX_SOURCE_INVOICES + 1 }] }, { lineScope: [{ count: MAX_SOURCE_LINES + 1 }] }]) {
        const service = createDemandHistoryService({ ProductModel: { find: () => query([product]) }, InvoiceModel: { aggregate: () => ({ option: async () => [scope] }) } });
        await assert.rejects(() => service.getHistory(range()), e => e.code === 'SOURCE_LIMIT_EXCEEDED' && e.status === 422);
    }
});
test('aggregation timeout is actionable and unrelated DB errors do not expose internals through routes', async () => {
    const service = createDemandHistoryService({ ProductModel: { find: () => query([product]) }, InvoiceModel: { aggregate: () => ({ option: async () => { throw Object.assign(Error('PRIVATE_DB_URI'), { code: 50 }); } }) } });
    await assert.rejects(() => service.getHistory(range()), e => e.code === 'QUERY_RESOURCE_LIMIT' && !e.message.includes('PRIVATE_DB_URI'));
});
test('authenticated HTTP routes validate inputs and sanitize errors for shared company demand', async (t) => {
    const express = require('express'), jwt = require('jsonwebtoken');
    const before = process.env.JWT_SECRET;
    process.env.JWT_SECRET = 'PROCUREMENT_TEST_SECRET_FOR_AUTH_TESTS_32_BYTES';
    const User = require('../models/User');
    t.mock.method(User, 'findById', () => ({ select() { return this; }, lean: async () => ({ _id: new mongoose.Types.ObjectId(OWNER), role: 'ADMIN' }) }));
    let calls = 0, fail = false;
    const app = express();
    app.use('/api/procurement', createProcurementRouter({ now: () => NOW, history: async (parsed) => { calls++; assert.deepEqual(parsed.productIds, [PRODUCT]); if (fail)
            throw Error('PRIVATE_DATABASE_DETAILS'); return { products: [] }; } }));
    const server = app.listen(0, '127.0.0.1');
    await new Promise(resolve => server.once('listening', resolve));
    const base = `http://127.0.0.1:${server.address().port}/api/procurement`;
    const headers = { Authorization: `Bearer ${jwt.sign({ id: OWNER }, process.env.JWT_SECRET, { expiresIn: '5m' })}` };
    try {
        assert.equal((await fetch(`${base}/products/${PRODUCT}/demand-history`)).status, 401);
        assert.equal((await fetch(`${base}/products/${PRODUCT}/demand-history?ownerId=${OTHER}`, { headers })).status, 400);
        assert.equal(calls, 0);
        const good = await fetch(`${base}/products/${PRODUCT}/demand-history`, { headers });
        assert.equal(good.status, 200);
        assert.equal(good.headers.get('cache-control'), 'no-store');
        assert.equal((await fetch(`${base}/demand-history?productIds=${PRODUCT}`, { headers })).status, 200);
        fail = true;
        const bad = await fetch(`${base}/products/${PRODUCT}/demand-history`, { headers });
        assert.equal(bad.status, 503);
        assert.equal((await bad.text()).includes('PRIVATE_DATABASE_DETAILS'), false);
    }
    finally {
        server.closeAllConnections();
        await new Promise(resolve => server.close(resolve));
        if (before === undefined)
            delete process.env.JWT_SECRET;
        else
            process.env.JWT_SECRET = before;
    }
});
