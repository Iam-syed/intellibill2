const Expense = require("../models/Expense");
const Ledger = require("../models/Ledger");

const CATEGORIES = ["Delivery", "Fuel", "Salary", "Rent", "Electricity", "Internet", "Personal Withdrawal", "Purchase Expense", "Maintenance", "Other"];
const METHODS = ["cash", "upi", "bank", "card"];

exports.createExpense = async (req, res) => {
  try {
    const body = req.body || {};
    const title = String(body.title || "").trim();
    const category = String(body.category || "");
    const paymentMethod = String(body.paymentMethod || "").toLowerCase();
    const amount = Number(body.amount);
    if (!title || title.length > 160 || !CATEGORIES.includes(category) || !Number.isFinite(amount) || amount <= 0 || !METHODS.includes(paymentMethod)) {
      return res.status(400).json({ success: false, message: "Provide a title, valid expense category, positive amount, and supported payment method." });
    }
    const expense = await Expense.create({
      title,
      category,
      amount,
      paymentMethod,
      withdrawnBy: String(body.withdrawnBy || "").trim().slice(0, 120),
      notes: String(body.notes || "").trim().slice(0, 1000),
    });

    await Ledger.create({
      type: "DEBIT",
      amount: expense.amount,
      paymentMethod: expense.paymentMethod,
      source: "Expense",
      sourceId: expense._id,
      description: expense.title,
    });

    return res.status(201).json({ success: true, expense });
  } catch {
    return res.status(400).json({ success: false, message: "Could not create expense. Check the supplied details." });
  }
};

exports.getExpenses = async (_req, res) => {
  try {
    const expenses = await Expense.find().sort({ createdAt: -1 }).limit(1000).lean();
    return res.json({ success: true, count: expenses.length, expenses });
  } catch {
    return res.status(500).json({ success: false, message: "Could not retrieve expenses" });
  }
};
