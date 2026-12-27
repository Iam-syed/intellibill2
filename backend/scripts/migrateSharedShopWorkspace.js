require("dotenv").config();
const mongoose = require("mongoose");
const { SHOP_WORKSPACE_ID } = require("../config/workspace");
const Invoice = require("../models/Invoice");
const Purchase = require("../models/Purchase");
const Supplier = require("../models/Supplier");
const Product = require("../models/Product");
const Settings = require("../models/WhatsAppSettings");
const Contact = require("../models/WhatsAppContact");
const InvoiceConsent = require("../models/WhatsAppInvoiceConsent");
const Reminder = require("../models/WhatsAppReminder");
const Delivery = require("../models/WhatsAppInvoiceDelivery");

const workspaceId = new mongoose.Types.ObjectId(SHOP_WORKSPACE_ID);
const dateValue = value => value instanceof Date ? value : value ? new Date(value) : null;
const latest = (rows, field) => rows.filter(row => dateValue(row[field])).sort((a, b) => dateValue(b[field]) - dateValue(a[field]))[0] || null;

async function consolidateConsent(Model) {
  const rows = await Model.collection.find({}).toArray();
  const groups = new Map();
  for (const row of rows) {
    if (!row.customer) continue;
    const key = String(row.customer);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(row);
  }
  for (const group of groups.values()) {
    const optIn = latest(group.filter(row => row.optedIn && row.consentAt), "consentAt");
    const optOut = latest(group, "optedOutAt");
    const keepOptIn = Boolean(optIn && (!optOut || dateValue(optIn.consentAt) > dateValue(optOut.optedOutAt)));
    const newest = group.slice().sort((a, b) => dateValue(b.updatedAt || b.createdAt) - dateValue(a.updatedAt || a.createdAt))[0];
    const source = keepOptIn ? optIn : (optOut || newest);
    const merged = {
      _id: source._id,
      workspaceId,
      customer: group[0].customer,
      recipient: source.recipient || newest.recipient || "",
      optedIn: keepOptIn,
      consentSource: source.consentSource || "",
      createdAt: group.map(row => dateValue(row.createdAt)).filter(Boolean).sort((a, b) => a - b)[0] || new Date(),
      updatedAt: group.map(row => dateValue(row.updatedAt || row.createdAt)).filter(Boolean).sort((a, b) => b - a)[0] || new Date(),
    };
    if (optIn?.consentAt) merged.consentAt = optIn.consentAt;
    if (!keepOptIn && optOut?.optedOutAt) merged.optedOutAt = optOut.optedOutAt;
    await Model.collection.deleteMany({ customer: group[0].customer });
    await Model.collection.insertOne(merged);
  }
  return groups.size;
}

async function consolidateSettings() {
  const rows = await Settings.collection.find({}).sort({ updatedAt: -1 }).toArray();
  if (!rows.length) return false;
  const existingWorkspace = rows.find(row => String(row.workspaceId || "") === SHOP_WORKSPACE_ID);
  const selected = existingWorkspace || rows[0];
  const { _id, ...rest } = selected;
  delete rest.user;
  delete rest.workspaceId;
  delete rest.connectionCheck;
  await Settings.collection.deleteMany({});
  await Settings.collection.insertOne({ _id, ...rest, workspaceId, updatedAt: new Date() });
  return true;
}

async function dropLegacyUserIndex(Model) {
  try {
    await Model.collection.dropIndex("user_1");
  } catch (error) {
    if (![26, 27].includes(error.code)) throw error;
  }
}

async function main() {
  if (!process.env.MONGODB_URI) throw new Error("MONGODB_URI not found in backend/.env");
  await mongoose.connect(process.env.MONGODB_URI);
  console.log("Connected to", mongoose.connection.name);

  const ownershipResults = {};
  for (const [name, Model] of [["Invoice", Invoice], ["Purchase", Purchase], ["Supplier", Supplier]]) {
    const result = await Model.collection.updateMany(
      { user: { $exists: true } },
      [{ $set: { createdBy: { $ifNull: ["$createdBy", "$user"] } } }, { $unset: "user" }]
    );
    ownershipResults[name] = result.modifiedCount || 0;
  }
  const productResult = await Product.collection.updateMany({ user: { $exists: true } }, { $unset: { user: "" } });
  ownershipResults.Product = productResult.modifiedCount || 0;
  for (const Model of [Invoice, Purchase, Supplier, Product]) await dropLegacyUserIndex(Model);

  const settingsMigrated = await consolidateSettings();
  const contactCustomers = await consolidateConsent(Contact);
  const invoiceConsentCustomers = await consolidateConsent(InvoiceConsent);
  const reminderResult = await Reminder.collection.updateMany({}, { $set: { workspaceId }, $unset: { user: "" } });
  const deliveryResult = await Delivery.collection.updateMany({}, { $set: { workspaceId }, $unset: { user: "" } });

  for (const Model of [Settings, Contact, InvoiceConsent, Reminder, Delivery]) await Model.syncIndexes();

  console.log("Shared-shop migration complete.");
  console.log("Legacy ownership removed; creator attribution preserved where supported:", ownershipResults);
  console.log("WhatsApp settings consolidated:", settingsMigrated);
  console.log("Customer reminder consents consolidated:", contactCustomers);
  console.log("Invoice-delivery consents consolidated:", invoiceConsentCustomers);
  console.log("Reminder history moved:", reminderResult.modifiedCount || 0);
  console.log("Invoice-delivery history moved:", deliveryResult.modifiedCount || 0);
  console.log("Consent merge is opt-out safe: a later opt-out overrides an earlier opt-in.");
  console.log("Reconnect/pair the shop WhatsApp session once; legacy staff-specific session directories are not moved.");
}
main().catch(error => { console.error("Shared-shop migration failed:", error); process.exitCode = 1; }).finally(async () => { await mongoose.disconnect(); });
