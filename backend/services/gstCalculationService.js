const roundMoney = (value) =>
  Math.round((Number(value || 0) + Number.EPSILON) * 100) / 100;

function sumDocuments(documents, dateField, countField) {
  return documents.reduce(
    (summary, document) => {
      summary[countField] += 1;
      summary.taxableAmount += Number(document.taxableAmount || 0);
      summary.cgst += Number(document.cgst || 0);
      summary.sgst += Number(document.sgst || 0);
      summary.igst += Number(document.igst || 0);
      summary.totalTax += Number(document.totalTax || 0);
      summary.grandTotal += Number(document.grandTotal || 0);
      return summary;
    },
    {
      [countField]: 0,
      taxableAmount: 0,
      cgst: 0,
      sgst: 0,
      igst: 0,
      totalTax: 0,
      grandTotal: 0,
    }
  );
}

// Return documents currently store tax-inclusive line amounts but not a tax
// breakdown. Rebuild the return taxable value from the saved unit rate and
// quantity, then use the original document tax split when available. If the\n// original split is unavailable, this intra-state-only V1 estimates equal CGST/SGST.
function sumReturns(returns, countField, rateIncludesTax = false, parentDocuments = []) {
  return returns.reduce(
    (summary, returnDocument) => {
      summary[countField] += 1;
      const parentId = String(returnDocument.invoice || returnDocument.purchase || "");
      const parent = parentDocuments.find((document) => String(document._id) === parentId);
      const parentTax = Number(parent?.totalTax || 0);

      for (const item of returnDocument.items || []) {
        const rate = Number(item.rate || 0);
        const quantity = Number(item.quantity || 0);
        const gstRate = Number(item.gstRate || 0);
        const lineValue = rate * quantity;
        const taxable = rateIncludesTax
          ? lineValue / (1 + gstRate / 100)
          : lineValue;
        const tax = rateIncludesTax
          ? lineValue - taxable
          : taxable * (gstRate / 100);
        summary.taxableAmount += taxable;
        if (parentTax > 0) {
          summary.cgst += tax * (Number(parent.cgst || 0) / parentTax);
          summary.sgst += tax * (Number(parent.sgst || 0) / parentTax);
          summary.igst += tax * (Number(parent.igst || 0) / parentTax);
        } else {
          summary.cgst += tax / 2;
          summary.sgst += tax / 2;
        }
        summary.totalTax += tax;
        summary.grandTotal += taxable + tax;
      }

      return summary;
    },
    {
      [countField]: 0,
      taxableAmount: 0,
      cgst: 0,
      sgst: 0,
      igst: 0,
      totalTax: 0,
      grandTotal: 0,
    }
  );
}

function normalize(summary) {
  for (const key of [
    "taxableAmount",
    "cgst",
    "sgst",
    "igst",
    "totalTax",
    "grandTotal",
  ]) {
    summary[key] = roundMoney(summary[key]);
  }
  return summary;
}

function buildGSTSummary({
  invoices = [],
  purchases = [],
  salesReturns = [],
  purchaseReturns = [],
  salesReturnParents = [],
  purchaseReturnParents = [],
}) {
  const grossSales = sumDocuments(invoices, "invoiceDate", "invoiceCount");
  const grossPurchases = sumDocuments(purchases, "purchaseDate", "purchaseCount");
  const salesReturnTotals = sumReturns(salesReturns, "returnCount", true, salesReturnParents);
  const purchaseReturnTotals = sumReturns(purchaseReturns, "returnCount", false, purchaseReturnParents);

  const sales = normalize({
    invoiceCount: grossSales.invoiceCount,
    returnCount: salesReturnTotals.returnCount,
    taxableAmount: grossSales.taxableAmount - salesReturnTotals.taxableAmount,
    cgst: grossSales.cgst - salesReturnTotals.cgst,
    sgst: grossSales.sgst - salesReturnTotals.sgst,
    igst: grossSales.igst - salesReturnTotals.igst,
    totalTax: grossSales.totalTax - salesReturnTotals.totalTax,
    grandTotal: grossSales.grandTotal - salesReturnTotals.grandTotal,
    grossTaxableAmount: grossSales.taxableAmount,
    returnedTaxableAmount: salesReturnTotals.taxableAmount,
    returnedTax: salesReturnTotals.totalTax,
  });

  const purchaseSummary = normalize({
    purchaseCount: grossPurchases.purchaseCount,
    returnCount: purchaseReturnTotals.returnCount,
    taxableAmount: grossPurchases.taxableAmount - purchaseReturnTotals.taxableAmount,
    cgst: grossPurchases.cgst - purchaseReturnTotals.cgst,
    sgst: grossPurchases.sgst - purchaseReturnTotals.sgst,
    igst: grossPurchases.igst - purchaseReturnTotals.igst,
    totalTax: grossPurchases.totalTax - purchaseReturnTotals.totalTax,
    grandTotal: grossPurchases.grandTotal - purchaseReturnTotals.grandTotal,
    grossTaxableAmount: grossPurchases.taxableAmount,
    returnedTaxableAmount: purchaseReturnTotals.taxableAmount,
    returnedTax: purchaseReturnTotals.totalTax,
  });

  const netGST = normalize({
    taxableAmount: sales.taxableAmount - purchaseSummary.taxableAmount,
    cgst: sales.cgst - purchaseSummary.cgst,
    sgst: sales.sgst - purchaseSummary.sgst,
    igst: sales.igst - purchaseSummary.igst,
    totalTax: sales.totalTax - purchaseSummary.totalTax,
  });

  const interstateDocuments = [
    ...invoices,
    ...purchases,
    ...salesReturnParents,
    ...purchaseReturnParents,
  ];
  const interstateDocumentCount = new Set(
    interstateDocuments
      .filter((document) => Number(document.igst || 0) > 0)
      .map((document) => String(document._id))
  ).size;

  return {
    sales,
    purchases: purchaseSummary,
    salesReturns: normalize(salesReturnTotals),
    purchaseReturns: normalize(purchaseReturnTotals),
    netGST,
    recordedSalesTurnover: sales.taxableAmount,
    assumptions: {
      allPurchaseTaxTreatedAsEligibleITC: true,
      returnTaxSplit: "Original document tax split used when available; otherwise CGST/SGST estimated equally",
      interstateTransactionsDetected: interstateDocumentCount,
    },
  };
}

module.exports = { buildGSTSummary, sumReturns };
