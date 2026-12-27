const mongoose = require("mongoose");
const Supplier = require("../models/Supplier");
const Purchase = require("../models/Purchase");

const EDITABLE_FIELDS = ["name", "phone", "whatsappNumber", "email", "address", "gstNumber", "creditDays", "notes", "isActive"];
const pickFields = body => Object.fromEntries(EDITABLE_FIELDS.filter(key => Object.prototype.hasOwnProperty.call(body || {}, key)).map(key => [key, body[key]]));
const supplierScope = () => ({});
const validId = id => mongoose.isValidObjectId(id);

exports.createSupplier = async (req, res) => {
  try {
    const data = pickFields(req.body);
    data.name = String(data.name || "").trim();
    data.phone = String(data.phone || "").trim();
    if (!data.name || !data.phone || (data.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(data.email)))) {
      return res.status(400).json({ success: false, message: "A supplier name, phone, and valid email (if provided) are required." });
    }
    if (data.creditDays !== undefined && (!Number.isFinite(Number(data.creditDays)) || Number(data.creditDays) < 0)) {
      return res.status(400).json({ success: false, message: "Credit days must be a non-negative number." });
    }
    data.createdBy = req.user.id;
    const supplier = await Supplier.create(data);
    return res.status(201).json({ success: true, supplier });
  } catch {
    return res.status(400).json({ success: false, message: "Could not create supplier. Check the supplied details." });
  }
};

exports.getSuppliers = async (req, res) => {
  try {
    const suppliers = await Supplier.find(supplierScope(req.user.id)).sort({ createdAt: -1 }).limit(1000).lean();
    return res.json({ success: true, count: suppliers.length, suppliers });
  } catch {
    return res.status(500).json({ success: false, message: "Could not retrieve suppliers" });
  }
};

exports.getSupplierById = async (req, res) => {
  if (!validId(req.params.id)) return res.status(400).json({ success: false, message: "Invalid supplier ID" });
  try {
    const supplier = await Supplier.findOne({ _id: req.params.id, ...supplierScope(req.user.id) }).lean();
    if (!supplier) return res.status(404).json({ success: false, message: "Supplier not found" });
    return res.json({ success: true, supplier });
  } catch {
    return res.status(500).json({ success: false, message: "Could not retrieve supplier" });
  }
};

exports.updateSupplier = async (req, res) => {
  if (!validId(req.params.id)) return res.status(400).json({ success: false, message: "Invalid supplier ID" });
  const changes = pickFields(req.body);
  if (!Object.keys(changes).length) return res.status(400).json({ success: false, message: "Provide supplier fields to update." });
  if (changes.name !== undefined) changes.name = String(changes.name).trim();
  if (changes.phone !== undefined) changes.phone = String(changes.phone).trim();
  if ((changes.name !== undefined && !changes.name) || (changes.phone !== undefined && !changes.phone)) {
    return res.status(400).json({ success: false, message: "Supplier name and phone cannot be empty." });
  }
  if (changes.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(changes.email))) {
    return res.status(400).json({ success: false, message: "Please enter a valid email address." });
  }
  if (changes.creditDays !== undefined && (!Number.isFinite(Number(changes.creditDays)) || Number(changes.creditDays) < 0)) {
    return res.status(400).json({ success: false, message: "Credit days must be a non-negative number." });
  }
  try {
    const supplier = await Supplier.findOneAndUpdate(
      { _id: req.params.id, ...supplierScope(req.user.id) },
      { $set: changes },
      { new: true, runValidators: true }
    );
    if (!supplier) return res.status(404).json({ success: false, message: "Supplier not found" });
    return res.json({ success: true, supplier });
  } catch {
    return res.status(400).json({ success: false, message: "Could not update supplier. Check the supplied values." });
  }
};

exports.deleteSupplier = async (req, res) => {
  if (!validId(req.params.id)) return res.status(400).json({ success: false, message: "Invalid supplier ID" });
  try {
    const supplier = await Supplier.findOneAndUpdate({ _id: req.params.id, ...supplierScope(req.user.id) }, { $set: { isActive: false } }, { new: true });
    if (!supplier) return res.status(404).json({ success: false, message: "Supplier not found" });
    return res.json({ success: true, supplier, message: "Supplier deactivated. Existing purchase and payment history has been preserved." });
  } catch {
    return res.status(500).json({ success: false, message: "Could not delete supplier" });
  }
};

exports.getSupplierSummary = async (req, res) => {
  if (!validId(req.params.id)) return res.status(400).json({ success: false, message: "Invalid supplier ID" });
  try {
    const supplier = await Supplier.findOne({ _id: req.params.id, ...supplierScope(req.user.id) }).select("_id").lean();
    if (!supplier) return res.status(404).json({ success: false, message: "Supplier not found" });
    const purchases = await Purchase.find({ supplier: supplier._id }).select("grandTotal paidAmount balanceAmount").lean();
    const totals = purchases.reduce((sum, purchase) => ({
      totalPurchases: sum.totalPurchases + Number(purchase.grandTotal || 0),
      totalPaid: sum.totalPaid + Number(purchase.paidAmount || 0),
      totalOutstanding: sum.totalOutstanding + Number(purchase.balanceAmount || 0),
    }), { totalPurchases: 0, totalPaid: 0, totalOutstanding: 0 });
    return res.json({ success: true, supplierId: supplier._id, totalBills: purchases.length, ...totals });
  } catch {
    return res.status(500).json({ success: false, message: "Could not retrieve supplier summary" });
  }
};
