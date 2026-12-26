const Invoice = require("../models/Invoice");
const SalesReturn = require("../models/SalesReturn");
const CompanySettings = require("../models/CompanySettings");
const { buildGSTR1Preparation } = require("../services/gstr1PreparationService");

function parseRange(from, to) {
  const pattern = /^\d{4}-\d{2}-\d{2}$/;
  if (!from || !to || !pattern.test(from) || !pattern.test(to)) {
    throw new Error("Provide a valid from and to date in YYYY-MM-DD format.");
  }
  const startDate = new Date(`${from}T00:00:00.000Z`);
  const endDate = new Date(`${to}T23:59:59.999Z`);
  if (
    Number.isNaN(startDate.getTime()) ||
    Number.isNaN(endDate.getTime()) ||
    startDate.toISOString().slice(0, 10) !== from ||
    endDate.toISOString().slice(0, 10) !== to ||
    startDate > endDate
  ) {
    throw new Error("The selected return period is invalid.");
  }
  return { startDate, endDate };
}

exports.getGSTR1Preparation = async (req, res) => {
  try {
    let range;
    try {
      range = parseRange(req.query.from, req.query.to);
    } catch (error) {
      return res.status(400).json({ success: false, message: error.message });
    }

    const [settings, invoices, salesReturns] = await Promise.all([
      CompanySettings.findOne().lean(),
      Invoice.find({
        status: { $ne: "CANCELLED" },
        invoiceDate: { $gte: range.startDate, $lte: range.endDate },
      }).populate("customer", "name gstNumber").lean(),
      SalesReturn.find({
        createdAt: { $gte: range.startDate, $lte: range.endDate },
      }).populate({
        path: "invoice",
        select: "invoiceNumber invoiceDate customer cgst sgst igst totalTax",
        populate: { path: "customer", select: "name gstNumber" },
      }).lean(),
    ]);

    const normalizedReturns = salesReturns.map((salesReturn) => {
      const parent = salesReturn.invoice || {};
      return {
        ...salesReturn,
        customer: parent.customer || null,
        totalTax: Number(parent.totalTax || 0),
        cgst: Number(parent.cgst || 0),
        sgst: Number(parent.sgst || 0),
        igst: Number(parent.igst || 0),
      };
    });

    const report = buildGSTR1Preparation({
      invoices,
      salesReturns: normalizedReturns,
      filingFrequency: settings?.filingFrequency || "monthly",
    });

    return res.status(200).json({
      success: true,
      period: { from: req.query.from, to: req.query.to },
      generatedAt: new Date().toISOString(),
      ...report,
    });
  } catch (error) {
    console.error("GSTR-1 preparation failed:", error);
    return res.status(500).json({
      success: false,
      message: "Could not prepare GSTR-1 report.",
    });
  }
};
