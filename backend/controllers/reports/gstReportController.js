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

  const parseDate = (value, endOfDay = false) => {
    const [year, month, day] = value.split("-").map(Number);
    const date = new Date(Date.UTC(
      year,
      month - 1,
      day,
      endOfDay ? 23 : 0,
      endOfDay ? 59 : 0,
      endOfDay ? 59 : 0,
      endOfDay ? 999 : 0
    ));
    if (
      date.getUTCFullYear() !== year ||
      date.getUTCMonth() !== month - 1 ||
      date.getUTCDate() !== day
    ) {
      throw new Error("Invalid calendar date");
    }
    return date;
  };

  const startDate = from
    ? parseDate(from)
    : new Date("1970-01-01T00:00:00.000Z");
  const endDate = to ? parseDate(to, true) : new Date();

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
      "Recorded sales turnover includes only IntelliBill invoices net of recorded sales returns; it is not statutory aggregate turnover and excludes supplies not recorded in this app.",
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
