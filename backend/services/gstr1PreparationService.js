const roundMoney = (value) =>
  Math.round((Number(value || 0) + Number.EPSILON) * 100) / 100;

const GSTIN_PATTERN = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

function splitLineTax(item, document) {
  const amount = Number(item.amount ?? Number(item.rate || 0) * Number(item.quantity || 0));
  const rate = Number(item.gstRate || 0);
  const taxable = rate > 0 ? amount / (1 + rate / 100) : amount;
  const tax = amount - taxable;
  const totalDocumentTax = Number(document.totalTax || 0);
  const cgstRatio = totalDocumentTax > 0 ? Number(document.cgst || 0) / totalDocumentTax : 0.5;
  const sgstRatio = totalDocumentTax > 0 ? Number(document.sgst || 0) / totalDocumentTax : 0.5;
  const igstRatio = totalDocumentTax > 0 ? Number(document.igst || 0) / totalDocumentTax : 0;
  return {
    taxable: roundMoney(taxable),
    tax: roundMoney(tax),
    cgst: roundMoney(tax * cgstRatio),
    sgst: roundMoney(tax * sgstRatio),
    igst: roundMoney(tax * igstRatio),
  };
}

function makeDocumentRow(document, sign = 1) {
  const customer = document.customer && typeof document.customer === "object"
    ? document.customer
    : null;
  const gstin = String(customer?.gstNumber || "").trim().toUpperCase();
  const items = (document.items || []).map((item) => {
    const amounts = splitLineTax(item, document);
    return {
      productName: item.productName || "Item",
      hsnCode: String(item.hsnCode || "").trim(),
      quantity: Number(item.quantity || 0) * sign,
      gstRate: Number(item.gstRate || 0),
      taxableValue: roundMoney(amounts.taxable * sign),
      cgst: roundMoney(amounts.cgst * sign),
      sgst: roundMoney(amounts.sgst * sign),
      igst: roundMoney(amounts.igst * sign),
      totalTax: roundMoney(amounts.tax * sign),
    };
  });
  return {
    documentNumber: document.invoiceNumber || document.returnNumber || "",
    documentDate: document.invoiceDate || document.createdAt || null,
    customerName: customer?.name || document.customerName || "Walk-in",
    customerGSTIN: gstin,
    gstinValid: gstin ? GSTIN_PATTERN.test(gstin) : false,
    taxableValue: roundMoney(items.reduce((sum, item) => sum + item.taxableValue, 0)),
    cgst: roundMoney(items.reduce((sum, item) => sum + item.cgst, 0)),
    sgst: roundMoney(items.reduce((sum, item) => sum + item.sgst, 0)),
    igst: roundMoney(items.reduce((sum, item) => sum + item.igst, 0)),
    totalTax: roundMoney(items.reduce((sum, item) => sum + item.totalTax, 0)),
    grandTotal: roundMoney(items.reduce((sum, item) => sum + item.taxableValue + item.totalTax, 0)),
    items,
  };
}

function buildGSTR1Preparation({ invoices = [], salesReturns = [], filingFrequency = "monthly" }) {
  const b2b = [];
  const unregisteredSales = [];
  const gstinCorrections = [];
  const creditNotes = [];
  const hsnMap = new Map();
  const warnings = [];
  let missingHSNCount = 0;
  let invalidGSTINCount = 0;

  const addHSN = (item, sign) => {
    const hsnCode = item.hsnCode || "NOT_PROVIDED";
    if (hsnCode === "NOT_PROVIDED") missingHSNCount += sign > 0 ? 1 : 0;
    const key = `${hsnCode}|${item.gstRate}`;
    const current = hsnMap.get(key) || {
      hsnCode,
      gstRate: item.gstRate,
      quantity: 0,
      taxableValue: 0,
      cgst: 0,
      sgst: 0,
      igst: 0,
      totalTax: 0,
    };
    current.quantity += item.quantity;
    current.taxableValue += item.taxableValue;
    current.cgst += item.cgst;
    current.sgst += item.sgst;
    current.igst += item.igst;
    current.totalTax += item.totalTax;
    hsnMap.set(key, current);
  };

  for (const invoice of invoices) {
    const row = makeDocumentRow(invoice);
    if (row.customerGSTIN && row.gstinValid) {
      b2b.push(row);
    } else if (!row.customerGSTIN) {
      unregisteredSales.push(row);
    } else {
      invalidGSTINCount += 1;
      gstinCorrections.push(row);
      warnings.push(`Invoice ${row.documentNumber} has an invalid customer GSTIN and needs correction.`);
    }
    row.items.forEach((item) => addHSN(item, 1));
  }

  for (const salesReturn of salesReturns) {
    const row = makeDocumentRow(salesReturn, -1);
    creditNotes.push(row);
    row.items.forEach((item) => addHSN(item, -1));
  }

  const hsnSummary = [...hsnMap.values()].map((row) => ({
    ...row,
    quantity: roundMoney(row.quantity),
    taxableValue: roundMoney(row.taxableValue),
    cgst: roundMoney(row.cgst),
    sgst: roundMoney(row.sgst),
    igst: roundMoney(row.igst),
    totalTax: roundMoney(row.totalTax),
  }));

  const totals = [...b2b, ...unregisteredSales, ...gstinCorrections].reduce((sum, row) => ({
    taxableValue: sum.taxableValue + row.taxableValue,
    cgst: sum.cgst + row.cgst,
    sgst: sum.sgst + row.sgst,
    igst: sum.igst + row.igst,
    totalTax: sum.totalTax + row.totalTax,
  }), { taxableValue: 0, cgst: 0, sgst: 0, igst: 0, totalTax: 0 });

  const creditNoteTotals = creditNotes.reduce((sum, row) => ({
    taxableValue: sum.taxableValue + Math.abs(row.taxableValue),
    cgst: sum.cgst + Math.abs(row.cgst),
    sgst: sum.sgst + Math.abs(row.sgst),
    igst: sum.igst + Math.abs(row.igst),
    totalTax: sum.totalTax + Math.abs(row.totalTax),
  }), { taxableValue: 0, cgst: 0, sgst: 0, igst: 0, totalTax: 0 });

  if (missingHSNCount) warnings.push(`${missingHSNCount} sales line(s) have no HSN code.`);
  if (invalidGSTINCount) warnings.push(`${invalidGSTINCount} invoice(s) have invalid customer GSTINs and are shown separately until corrected.`);
  if (salesReturns.length) warnings.push("Sales returns are shown as provisional credit-note adjustments. Verify credit-note particulars and reporting period before filing.");
  if (totals.igst > 0 || creditNoteTotals.igst > 0) warnings.push("IGST values exist in source records. Interstate place-of-supply details are not stored reliably enough for a complete GSTR-1 classification.");

  warnings.push("This is a preparation report, not a GSTN upload file. B2C is shown as unregistered-customer sales only; place of supply and statutory B2C thresholds are not available in the current records.");
  warnings.push("Values are reconstructed from tax-inclusive invoice line amounts and saved GST splits. Verify rounding, discounts, place of supply, HSN and customer GSTIN details before filing.");

  return {
    filingFrequency,
    counts: {
      b2bInvoices: b2b.length,
      unregisteredInvoices: unregisteredSales.length,
      creditNotes: creditNotes.length,
      invalidGSTINInvoices: invalidGSTINCount,
    },
    b2b,
    unregisteredSales,
    gstinCorrections,
    creditNotes,
    hsnSummary,
    totals: {
      taxableValue: roundMoney(totals.taxableValue - creditNoteTotals.taxableValue),
      cgst: roundMoney(totals.cgst - creditNoteTotals.cgst),
      sgst: roundMoney(totals.sgst - creditNoteTotals.sgst),
      igst: roundMoney(totals.igst - creditNoteTotals.igst),
      totalTax: roundMoney(totals.totalTax - creditNoteTotals.totalTax),
    },
    creditNoteTotals: {
      taxableValue: roundMoney(creditNoteTotals.taxableValue),
      cgst: roundMoney(creditNoteTotals.cgst),
      sgst: roundMoney(creditNoteTotals.sgst),
      igst: roundMoney(creditNoteTotals.igst),
      totalTax: roundMoney(creditNoteTotals.totalTax),
    },
    warnings: [...new Set(warnings)],
  };
}

module.exports = { buildGSTR1Preparation, splitLineTax, GSTIN_PATTERN };
