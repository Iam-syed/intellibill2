const mongoose = require("mongoose");
const Customer = require("../models/Customer");
const Invoice = require("../models/Invoice");

const FIELDS = ["name", "phone", "whatsappNumber", "email", "address", "gstNumber"];
const pickFields = body => Object.fromEntries(FIELDS.filter(key => Object.prototype.hasOwnProperty.call(body || {}, key)).map(key => [key, body[key]]));
const validId = id => mongoose.isValidObjectId(id);
const validCustomer = data => {
  if (data.name !== undefined && !String(data.name).trim()) return false;
  if (data.phone !== undefined && !String(data.phone).trim()) return false;
  if (data.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(data.email))) return false;
  return true;
};

exports.createCustomer = async (req, res) => {
  try {
    const data = pickFields(req.body);
    data.name = String(data.name || "").trim();
    data.phone = String(data.phone || "").trim();
    if (!data.name || !data.phone || !validCustomer(data)) {
      return res.status(400).json({ success: false, message: "Customer name and phone are required; provide a valid email if supplied." });
    }
    const customer = await Customer.create(data);
    return res.status(201).json({ success: true, customer });
  } catch {
    return res.status(400).json({ success: false, message: "Could not create customer. Check the supplied details." });
  }
};

exports.getCustomers = async (_req, res) => {
  try {
    const customers = await Customer.find().sort({ createdAt: -1 }).limit(1000).lean();
    return res.json({ success: true, count: customers.length, customers });
  } catch {
    return res.status(500).json({ success: false, message: "Could not retrieve customers" });
  }
};

exports.getCustomer = async (req, res) => {
  if (!validId(req.params.id)) return res.status(400).json({ success: false, message: "Invalid customer ID" });
  try {
    const customer = await Customer.findById(req.params.id).lean();
    if (!customer) return res.status(404).json({ success: false, message: "Customer not found" });
    return res.json({ success: true, customer });
  } catch {
    return res.status(500).json({ success: false, message: "Could not retrieve customer" });
  }
};

exports.updateCustomer = async (req, res) => {
  if (!validId(req.params.id)) return res.status(400).json({ success: false, message: "Invalid customer ID" });
  const changes = pickFields(req.body);
  if (!Object.keys(changes).length || !validCustomer(changes)) {
    return res.status(400).json({ success: false, message: "Provide valid customer fields to update." });
  }
  if (changes.name !== undefined) changes.name = String(changes.name).trim();
  if (changes.phone !== undefined) changes.phone = String(changes.phone).trim();
  try {
    const customer = await Customer.findByIdAndUpdate(req.params.id, { $set: changes }, { new: true, runValidators: true });
    if (!customer) return res.status(404).json({ success: false, message: "Customer not found" });
    return res.json({ success: true, customer });
  } catch {
    return res.status(400).json({ success: false, message: "Could not update customer. Check the supplied values." });
  }
};

exports.deleteCustomer = async (req, res) => {
  if (!validId(req.params.id)) return res.status(400).json({ success: false, message: "Invalid customer ID" });
  try {
    const customer = await Customer.findByIdAndDelete(req.params.id);
    if (!customer) return res.status(404).json({ success: false, message: "Customer not found" });
    return res.json({ success: true, message: "Customer deleted successfully" });
  } catch {
    return res.status(500).json({ success: false, message: "Could not delete customer" });
  }
};

exports.getCustomerSummary = async (req, res) => {
  if (!validId(req.params.id)) return res.status(400).json({ success: false, message: "Invalid customer ID" });
  try {
    const customer = await Customer.findById(req.params.id).select("_id").lean();
    if (!customer) return res.status(404).json({ success: false, message: "Customer not found" });
    const [summary] = await Invoice.aggregate([
      { $match: { customer: customer._id } },
      { $group: {
        _id: null,
        totalInvoices: { $sum: 1 },
        totalSales: { $sum: "$grandTotal" },
        totalPaid: { $sum: "$paidAmount" },
        totalOutstanding: { $sum: "$balanceAmount" },
      } },
    ]);
    return res.json({
      success: true,
      customerId: customer._id,
      totalInvoices: summary?.totalInvoices || 0,
      totalSales: summary?.totalSales || 0,
      totalPaid: summary?.totalPaid || 0,
      totalOutstanding: summary?.totalOutstanding || 0,
    });
  } catch {
    return res.status(500).json({ success: false, message: "Could not retrieve customer summary" });
  }
};
