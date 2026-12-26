const test = require("node:test");
const assert = require("node:assert/strict");
const { buildGSTR1Preparation } = require("../services/gstr1PreparationService");

test("classifies valid GSTIN invoices as B2B and missing GSTIN as unregistered sales", () => {
  const result = buildGSTR1Preparation({
    invoices: [
      {
        invoiceNumber: "INV-1",
        invoiceDate: new Date("2026-04-05T00:00:00.000Z"),
        customer: { name: "Registered", gstNumber: "29ABCDE1234F1Z5" },
        items: [{ productName: "Item", quantity: 2, amount: 236, gstRate: 18, hsnCode: "1234" }],
        cgst: 18, sgst: 18, totalTax: 36,
      },
      {
        invoiceNumber: "INV-2",
        invoiceDate: new Date("2026-04-06T00:00:00.000Z"),
        customer: null,
        customerName: "Walk-in",
        items: [{ productName: "Item", quantity: 1, amount: 118, gstRate: 18, hsnCode: "1234" }],
        cgst: 9, sgst: 9, totalTax: 18,
      },
    ],
  });
  assert.equal(result.counts.b2bInvoices, 1);
  assert.equal(result.counts.unregisteredInvoices, 1);
  assert.equal(result.totals.taxableValue, 300);
  assert.equal(result.totals.totalTax, 54);
  assert.equal(result.hsnSummary[0].quantity, 3);
});

test("reports invalid GSTIN and nets a sales return in HSN and totals", () => {
  const result = buildGSTR1Preparation({
    invoices: [{
      invoiceNumber: "INV-3",
      customer: { name: "Bad GSTIN", gstNumber: "INVALID" },
      items: [{ productName: "Item", quantity: 1, amount: 118, gstRate: 18, hsnCode: "1234" }],
      cgst: 9, sgst: 9, totalTax: 18,
    }],
    salesReturns: [{
      returnNumber: "SR-1",
      createdAt: new Date("2026-04-10T00:00:00.000Z"),
      customer: { name: "Registered", gstNumber: "29ABCDE1234F1Z5" },
      items: [{ productName: "Item", quantity: 1, rate: 118, amount: 118, gstRate: 18, hsnCode: "1234" }],
      cgst: 9, sgst: 9, totalTax: 18,
    }],
  });
  assert.equal(result.counts.invalidGSTINInvoices, 1);
  assert.equal(result.counts.creditNotes, 1);
  assert.equal(result.totals.taxableValue, 0);
  assert.equal(result.hsnSummary[0].quantity, 0);
  assert.equal(result.gstinCorrections.length, 1);
  assert.ok(result.warnings.some((warning) => warning.includes("invalid customer GSTIN")));
});
