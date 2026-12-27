const mongoose = require("mongoose");
const { SHOP_WORKSPACE_ID } = require("../config/workspace");
const Customer = require("../models/Customer");
const Invoice = require("../models/Invoice");
const WhatsAppContact = require("../models/WhatsAppContact");
const WhatsAppInvoiceConsent = require("../models/WhatsAppInvoiceConsent");
const { normalizeIndianNumber } = require("../utils/whatsapp");

const FIELDS = ["name", "phone", "whatsappNumber", "email", "address", "gstNumber", "isActive"];
const pickFields = body => Object.fromEntries(FIELDS.filter(key => Object.prototype.hasOwnProperty.call(body || {}, key)).map(key => [key, body[key]]));
const validId = id => mongoose.isValidObjectId(id);

async function syncWhatsAppConsent(workspaceId, customer, optedIn) {
  const recipient = normalizeIndianNumber(customer.whatsappNumber) || "";
  const filter = { workspaceId, customer: customer._id };
  for (const Model of [WhatsAppContact, WhatsAppInvoiceConsent]) {
    if (!optedIn) {
      await Model.updateOne(filter, {
        $set: {
          optedIn: false,
          optedOutAt: new Date(),
          consentSource: "Staff disabled WhatsApp messages",
        },
      });
      continue;
    }
    await Model.findOneAndUpdate(
      filter,
      {
        $set: {
          recipient,
          optedIn: true,
          consentSource: "customer_form_checkbox",
          consentAt: new Date(),
        },
        $unset: { optedOutAt: 1 },
      },
      { upsert: true, returnDocument: "after", runValidators: true }
    );
  }
}

async function getWhatsAppConsentState(workspaceId, customer) {
  const recipient = normalizeIndianNumber(customer.whatsappNumber);
  if (!recipient) return false;
  const filter = { workspaceId, customer: customer._id };
  const [contact, invoiceConsent] = await Promise.all([
    WhatsAppContact.findOne(filter).lean(),
    WhatsAppInvoiceConsent.findOne(filter).lean(),
  ]);
  return Boolean(
    contact?.optedIn && !contact.optedOutAt && contact.recipient === recipient
    && invoiceConsent?.optedIn && !invoiceConsent.optedOutAt
    && invoiceConsent.recipient === recipient
  );
}

const validCustomer = data => {
  if (data.name !== undefined && !String(data.name).trim()) return false;
  if (data.phone !== undefined && !String(data.phone).trim()) return false;
  if (data.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(data.email))) return false;
  return true;
};

exports.createCustomer = async (req, res) => {
  try {
    const data = pickFields(req.body);
    const hasConsentSetting = typeof req.body?.whatsappRemindersOptIn === "boolean";
    const optedIn = req.body?.whatsappRemindersOptIn === true;
    if (optedIn && !normalizeIndianNumber(data.whatsappNumber)) {
      return res.status(400).json({ success: false, message: "Enter a valid WhatsApp number before enabling reminders." });
    }
    data.name = String(data.name || "").trim();
    data.phone = String(data.phone || "").trim();
    if (!data.name || !data.phone || !validCustomer(data)) {
      return res.status(400).json({ success: false, message: "Customer name and phone are required; provide a valid email if supplied." });
    }
    const customer = await Customer.create(data);
    if (hasConsentSetting) await syncWhatsAppConsent(SHOP_WORKSPACE_ID, customer, optedIn);
    return res.status(201).json({
      success: true,
      customer: { ...customer.toObject(), whatsappRemindersOptIn: optedIn },
    });
  } catch {
    return res.status(400).json({ success: false, message: "Could not create customer. Check the supplied details." });
  }
};

exports.getCustomers = async (req, res) => {
  try {
    const customers = await Customer.find().sort({ createdAt: -1 }).limit(1000).lean();
    const ids = customers.map(customer => customer._id);
    const [contacts, invoiceConsents] = await Promise.all([
      WhatsAppContact.find({ workspaceId: SHOP_WORKSPACE_ID, customer: { $in: ids } }).lean(),
      WhatsAppInvoiceConsent.find({ workspaceId: SHOP_WORKSPACE_ID, customer: { $in: ids } }).lean(),
    ]);
    const contactMap = new Map(contacts.map(record => [String(record.customer), record]));
    const invoiceMap = new Map(invoiceConsents.map(record => [String(record.customer), record]));
    const enriched = customers.map(customer => {
      const contact = contactMap.get(String(customer._id));
      const invoiceConsent = invoiceMap.get(String(customer._id));
      const recipient = normalizeIndianNumber(customer.whatsappNumber);
      const optedIn = Boolean(
        recipient && contact?.optedIn && !contact.optedOutAt
        && invoiceConsent?.optedIn && !invoiceConsent.optedOutAt
        && contact.recipient === recipient && invoiceConsent.recipient === recipient
      );
      return { ...customer, whatsappRemindersOptIn: optedIn };
    });
    return res.json({ success: true, count: enriched.length, customers: enriched });
  } catch {
    return res.status(500).json({ success: false, message: "Could not retrieve customers" });
  }
};

exports.getCustomer = async (req, res) => {
  if (!validId(req.params.id)) return res.status(400).json({ success: false, message: "Invalid customer ID" });
  try {
    const customer = await Customer.findById(req.params.id).lean();
    if (!customer) return res.status(404).json({ success: false, message: "Customer not found" });
    const whatsappRemindersOptIn = await getWhatsAppConsentState(SHOP_WORKSPACE_ID, customer);
    return res.json({
      success: true,
      customer: { ...customer, whatsappRemindersOptIn },
    });
  } catch {
    return res.status(500).json({ success: false, message: "Could not retrieve customer" });
  }
};

exports.updateCustomer = async (req, res) => {
  if (!validId(req.params.id)) return res.status(400).json({ success: false, message: "Invalid customer ID" });
  const changes = pickFields(req.body);
  const hasConsentSetting = typeof req.body?.whatsappRemindersOptIn === "boolean";
  const optedIn = req.body?.whatsappRemindersOptIn === true;

  if ((!Object.keys(changes).length && !hasConsentSetting) || !validCustomer(changes)) {
    return res.status(400).json({ success: false, message: "Provide valid customer fields or a WhatsApp consent setting." });
  }
  if (changes.name !== undefined) changes.name = String(changes.name).trim();
  if (changes.phone !== undefined) changes.phone = String(changes.phone).trim();

  try {
    const existingCustomer = await Customer.findById(req.params.id);
    if (!existingCustomer) return res.status(404).json({ success: false, message: "Customer not found" });

    const nextWhatsAppNumber = changes.whatsappNumber !== undefined
      ? changes.whatsappNumber
      : existingCustomer.whatsappNumber;
    if (optedIn && !normalizeIndianNumber(nextWhatsAppNumber)) {
      return res.status(400).json({ success: false, message: "Enter a valid WhatsApp number before enabling reminders." });
    }

    const customer = Object.keys(changes).length
      ? await Customer.findByIdAndUpdate(req.params.id, { $set: changes }, { new: true, runValidators: true })
      : existingCustomer;

    if (!customer) return res.status(404).json({ success: false, message: "Customer not found" });
    if (hasConsentSetting) await syncWhatsAppConsent(SHOP_WORKSPACE_ID, customer, optedIn);

    return res.json({
      success: true,
      customer: {
        ...customer.toObject(),
        ...(hasConsentSetting ? { whatsappRemindersOptIn: optedIn } : {}),
      },
    });
  } catch {
    return res.status(400).json({ success: false, message: "Could not update customer. Check the supplied values." });
  }
};

exports.deleteCustomer = async (req, res) => {
  if (!validId(req.params.id)) return res.status(400).json({ success: false, message: "Invalid customer ID" });
  try {
    const customer = await Customer.findByIdAndUpdate(req.params.id, { $set: { isActive: false } }, { new: true });
    if (!customer) return res.status(404).json({ success: false, message: "Customer not found" });
    await syncWhatsAppConsent(SHOP_WORKSPACE_ID, customer, false);
    return res.json({ success: true, customer, message: "Customer deactivated. Existing invoice and payment history has been preserved." });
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
