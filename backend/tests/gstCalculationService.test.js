const test = require("node:test");
const assert = require("node:assert/strict");
const { buildGSTSummary } = require("../services/gstCalculationService");

test("GST summary nets sales and purchase returns from taxable values and tax", () => {
  const result = buildGSTSummary({
    invoices: [{
      taxableAmount: 1000, cgst: 90, sgst: 90, igst: 0,
      totalTax: 180, grandTotal: 1180, status: "ISSUED",
    }],
    purchases: [{
      taxableAmount: 500, cgst: 45, sgst: 45, igst: 0,
      totalTax: 90, grandTotal: 590,
    }],
    salesReturns: [{
      items: [{ rate: 100, quantity: 2, gstRate: 18 }],
    }],
    purchaseReturns: [{
      items: [{ rate: 50, quantity: 1, gstRate: 18 }],
    }],
  });

  assert.equal(result.sales.taxableAmount, 830.51);
  assert.equal(result.sales.cgst, 74.75);
  assert.equal(result.sales.sgst, 74.75);
  assert.equal(result.purchases.taxableAmount, 450);
  assert.equal(result.purchases.totalTax, 81);
  assert.equal(result.netGST.cgst, 34.25);
  assert.equal(result.netGST.sgst, 34.25);
  assert.equal(result.netGST.totalTax, 68.49);
  assert.equal(result.recordedSalesTurnover, 830.51);
});

test("GST summary flags interstate transactions instead of hiding them", () => {
  const result = buildGSTSummary({
    invoices: [{
      taxableAmount: 100, cgst: 0, sgst: 0, igst: 18,
      totalTax: 18, grandTotal: 118,
    }],
  });

  assert.equal(result.assumptions.interstateTransactionsDetected, 1);
  assert.equal(result.netGST.igst, 18);
});

test("GST return follows the original document tax split for interstate sales", () => {
  const result = buildGSTSummary({
    salesReturns: [{
      invoice: "invoice-1",
      items: [{ rate: 118, quantity: 1, gstRate: 18 }],
    }],
    salesReturnParents: [{
      _id: "invoice-1", cgst: 0, sgst: 0, igst: 18, totalTax: 18,
    }],
  });

  assert.equal(result.sales.igst, -18);
  assert.equal(result.sales.cgst, 0);
  assert.equal(result.sales.sgst, 0);
  assert.equal(result.assumptions.interstateTransactionsDetected, 1);
});
