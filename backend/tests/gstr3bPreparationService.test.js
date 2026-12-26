const test = require("node:test");
const assert = require("node:assert/strict");
const { buildGSTR3BPreparation } = require("../services/gstr3bPreparationService");

test("prepares outward tax, provisional purchase ITC and aggregate estimated balance", () => {
  const result = buildGSTR3BPreparation({
    filingFrequency: "quarterly",
    gstSummary: {
      sales: { invoiceCount: 4, returnCount: 1, taxableAmount: 1000, cgst: 90, sgst: 90, igst: 0, totalTax: 180 },
      purchases: { purchaseCount: 3, returnCount: 1, taxableAmount: 500, cgst: 45, sgst: 45, igst: 0, totalTax: 90 },
    },
  });
  assert.equal(result.filingFrequency, "quarterly");
  assert.equal(result.outwardSupplies.taxableValue, 1000);
  assert.equal(result.outwardSupplies.totalTax, 180);
  assert.equal(result.inwardSupplies.recordedPurchaseTax, 90);
  assert.equal(result.inwardSupplies.provisionalITC, true);
  assert.equal(result.taxPosition.estimatedBalancePayable, 90);
  assert.equal(result.taxPosition.excessRecordedITC, 0);
});

test("does not show a negative payable when provisional recorded ITC exceeds output tax", () => {
  const result = buildGSTR3BPreparation({
    gstSummary: {
      sales: { totalTax: 40 },
      purchases: { totalTax: 75 },
    },
  });
  assert.equal(result.taxPosition.estimatedBalancePayable, 0);
  assert.equal(result.taxPosition.excessRecordedITC, 35);
});

test("flags unimplemented statutory sections and provisional ITC assumptions", () => {
  const result = buildGSTR3BPreparation({
    gstSummary: { sales: { igst: 10, totalTax: 10 }, purchases: { totalTax: 0 } },
  });
  assert.ok(result.unavailableSections.includes("Eligible/ineligible ITC split and ITC reversals"));
  assert.ok(result.warnings.some((warning) => warning.includes("IGST transactions")));
  assert.ok(result.warnings.some((warning) => warning.includes("provisional recorded purchase GST")));
});