const Invoice = require("../models/Invoice");
const Purchase = require("../models/Purchase");
const SalesReturn = require("../models/SalesReturn");
const PurchaseReturn = require("../models/PurchaseReturn");
const CompanySettings = require("../models/CompanySettings");
const { buildGSTSummary } = require("../services/gstCalculationService");
const { buildGSTR3BPreparation } = require("../services/gstr3bPreparationService");

function parseRange(from, to) {
  const pattern = /^\\d{4}-\\d{2}-\\d{2}$/;
  if (!from || !to || !pattern.test(from) || !pattern.test(to)) {
    throw new Error("Provide a valid from and to date in YYYY-MM-DD format.");
  }
  const parse = (value, endOfDay) => {
    const [year, month, day] = value.split("-").map(Number);
    const date = new Date(Date.UTC(year, month - 1, day, endOfDay ? 23 : 0, endOfDay ? 59 : 0, endOfDay ? 59 : 0, endOfDay ? 999 : 0));
    if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) {
      throw new Error("The selected return period contains an invalid date.");
    }
    return date;
  };
  const startDate = parse(from, false);
  const endDate = parse(to, true);
  if (startDate > endDate) throw new Error("The selected return period is invalid.");
  return { startDate, endDate };
}

exports.getGSTR3BPreparation = async (req, res) => {
  try {
    let range;
    try {
      range = parseRange(req.query.from, req.query.to);
    } catch (error) {
      return res.status(400).json({ success: false, message: error.message });
    }

    const [settings, invoices, purchases, salesReturns, purchaseReturns] = await Promise.all([
      CompanySettings.findOne().lean(),
      Invoice.find({ status: { $ne: "CANCELLED" }, invoiceDate: { $gte: range.startDate, $lte: range.endDate } }).lean(),
      Purchase.find({ purchaseDate: { $gte: range.startDate, $lte: range.endDate } }).lean(),
      SalesReturn.find({ createdAt: { $gte: range.startDate, $lte: range.endDate } }).lean(),
      PurchaseReturn.find({ createdAt: { $gte: range.startDate, $lte: range.endDate } }).lean(),
    ]);

    const [salesReturnParents, purchaseReturnParents] = await Promise.all([
      Invoice.find({ _id: { $in: [...new Set(salesReturns.map((item) => String(item.invoice)))] } }).select("_id cgst sgst igst totalTax").lean(),
      Purchase.find({ _id: { $in: [...new Set(purchaseReturns.map((item) => String(item.purchase)))] } }).select("_id cgst sgst igst totalTax").lean(),
    ]);

    const gstSummary = buildGSTSummary({
      invoices, purchases, salesReturns, purchaseReturns, salesReturnParents, purchaseReturnParents,
    });
    const report = buildGSTR3BPreparation({
      gstSummary,
      filingFrequency: settings?.filingFrequency || "monthly",
    });

    return res.status(200).json({
      success: true,
      period: { from: req.query.from, to: req.query.to },
      generatedAt: new Date().toISOString(),
      counts: {
        salesInvoices: report.outwardSupplies.invoiceCount,
        salesReturns: report.outwardSupplies.returnCount,
        purchases: report.inwardSupplies.purchaseCount,
        purchaseReturns: report.inwardSupplies.returnCount,
      },
      ...report,
    });
  } catch (error) {
    console.error("GSTR-3B preparation failed:", error);
    return res.status(500).json({ success: false, message: "Could not prepare GSTR-3B report." });
  }
};