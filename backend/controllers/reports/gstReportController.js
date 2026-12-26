const Invoice = require("../../models/Invoice");
const Purchase = require("../../models/Purchase");
const SalesReturn = require("../../models/SalesReturn");
const PurchaseReturn = require("../../models/PurchaseReturn");
const { buildGSTSummary } = require("../../services/gstCalculationService");

function parseDateRange(from, to) {
  if (!from && !to) return { startDate: null, endDate: null };

  const datePattern = /^\d{4}-\d{2}-\d{2}$/;
  if ((from && !datePattern.test(from)) || (to && !datePattern.test(to))) {
    throw new Error("Invalid date format. Use YYYY-MM-DD");
  }

  const startDate = from
    ? new Date(`${from}T00:00:00.000Z`)
    : new Date("1970-01-01T00:00:00.000Z");
  const endDate = to
    ? new Date(`${to}T23:59:59.999Z`)
    : new Date();

  if (
    Number.isNaN(startDate.getTime()) ||
    Number.isNaN(endDate.getTime())
  ) {
    throw new Error("Invalid date range");
  }
  if (startDate > endDate) {
    throw new Error("The from date cannot be after the to date");
  }
  return { startDate, endDate };
}

// GST preparation summary. This is an estimate based on IntelliBill records,
// not an official GSTN return or a substitute for eligibility/ITC verification.
exports.getGSTSummary = async (req, res) => {
  try {
    const { from, to } = req.query;
    let range;
    try {
      range = parseDateRange(from, to);
    } catch (error) {
      return res.status(400).json({ success: false, message: error.message });
    }

    const dateFilter = (field) =>
      range.startDate
        ? { [field]: { $gte: range.startDate, $lte: range.endDate } }
        : {};

    const [invoices, purchases, salesReturns, purchaseReturns] =
      await Promise.all([
        Invoice.find({
          status: { $ne: "CANCELLED" },
          ...dateFilter("invoiceDate"),
        }).lean(),
        Purchase.find(dateFilter("purchaseDate")).lean(),
        SalesReturn.find(dateFilter("createdAt")).lean(),
        PurchaseReturn.find(dateFilter("createdAt")).lean(),
      ]);

    const [salesReturnParents, purchaseReturnParents] = await Promise.all([
      Invoice.find({
        _id: { $in: [...new Set(salesReturns.map((item) => String(item.invoice)))] },
      }).select("_id cgst sgst igst totalTax").lean(),
      Purchase.find({
        _id: { $in: [...new Set(purchaseReturns.map((item) => String(item.purchase)))] },
      }).select("_id cgst sgst igst totalTax").lean(),
    ]);

    const summary = buildGSTSummary({
      invoices,
      purchases,
      salesReturns,
      purchaseReturns,
      salesReturnParents,
      purchaseReturnParents,
    });

    const warnings = [
      "Preparation estimate only. Verify figures and eligibility before filing on the GST portal.",
      "All recorded purchase GST is provisionally treated as eligible ITC for this V1; blocked or ineligible credits are not assessed.",
      "Return tax is reconstructed from saved item rate and quantity. The original document tax split is used where available; otherwise an equal CGST/SGST estimate is applied.",
    ];

    if (summary.assumptions.interstateTransactionsDetected > 0) {
      warnings.push(
        "Interstate (IGST) transactions were detected. This CGST/SGST-focused V1 does not provide complete interstate return treatment."
      );
    }

    return res.status(200).json({
      success: true,
      reportPeriod: {
        from: from || "All dates",
        to: to || "All dates",
      },
      ...summary,
      note: warnings.join(" "),
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Could not calculate GST summary.",
    });
  }
};
