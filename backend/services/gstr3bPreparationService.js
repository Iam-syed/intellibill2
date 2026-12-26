const roundMoney = (value) =>
  Math.round((Number(value || 0) + Number.EPSILON) * 100) / 100;

function buildGSTR3BPreparation({ gstSummary, filingFrequency = "monthly" }) {
  const sales = gstSummary?.sales || {};
  const purchases = gstSummary?.purchases || {};
  const outputTax = roundMoney(sales.totalTax);
  const recordedPurchaseTax = roundMoney(purchases.totalTax);
  const estimatedBalance = roundMoney(Math.max(0, outputTax - recordedPurchaseTax));
  const excessRecordedITC = roundMoney(Math.max(0, recordedPurchaseTax - outputTax));

  const warnings = [
    "Preparation estimate only. This is not an official GSTR-3B return or GSTN upload file.",
    "Recorded outward supplies are not classified by place of supply, zero-rated, exempt, nil-rated or non-GST status. Do not treat the displayed outward total as a completed statutory Table 3.1 classification.",
    "All recorded purchase GST, net of recorded purchase returns, is shown as provisional ITC. Eligibility, blocked credits, reversals, time limits, supplier filing status and other statutory conditions are not checked.",
    "Reverse-charge inward supplies, exempt/nil/non-GST supplies, exports, SEZ supplies, e-commerce supplies, interest and late fees are not separately captured in the current records.",
    "The net balance is a simple aggregate estimate (output GST less provisional recorded purchase GST). It does not apply statutory ITC utilisation order, tax-head set-off restrictions, cash ledger balances or interest/late-fee calculations.",
    "Return adjustments are reconstructed from saved item rates and quantities using the original document tax split where available. Verify each adjustment against the original credit/debit note and reporting period.",
  ];

  if (Number(sales.igst || 0) > 0 || Number(purchases.igst || 0) > 0) {
    warnings.push("IGST transactions exist. Interstate place-of-supply classification and complete IGST/CGST/SGST utilisation treatment are not implemented in this V1.");
  }

  return {
    filingFrequency,
    outwardSupplies: {
      invoiceCount: Number(sales.invoiceCount || 0),
      returnCount: Number(sales.returnCount || 0),
      taxableValue: roundMoney(sales.taxableAmount),
      igst: roundMoney(sales.igst),
      cgst: roundMoney(sales.cgst),
      sgst: roundMoney(sales.sgst),
      totalTax: outputTax,
    },
    inwardSupplies: {
      purchaseCount: Number(purchases.purchaseCount || 0),
      returnCount: Number(purchases.returnCount || 0),
      taxableValue: roundMoney(purchases.taxableAmount),
      igst: roundMoney(purchases.igst),
      cgst: roundMoney(purchases.cgst),
      sgst: roundMoney(purchases.sgst),
      recordedPurchaseTax,
      provisionalITC: true,
    },
    taxPosition: {
      outputTax,
      provisionalRecordedITC: recordedPurchaseTax,
      estimatedBalancePayable: estimatedBalance,
      excessRecordedITC,
      calculation: "Aggregate output GST minus provisional recorded purchase GST; no statutory tax-head set-off applied.",
    },
    unavailableSections: [
      "Reverse-charge inward supplies",
      "Zero-rated, exempt, nil-rated and non-GST outward supply classification",
      "Eligible/ineligible ITC split and ITC reversals",
      "Exempt/nil/non-GST inward supplies",
      "Interest and late fee",
      "Tax-head-wise payment and electronic cash/credit ledger set-off",
    ],
    warnings,
  };
}

module.exports = { buildGSTR3BPreparation };