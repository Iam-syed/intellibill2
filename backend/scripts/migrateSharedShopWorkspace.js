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
const execute = process.argv.includes("--execute");
const dateValue = value => {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
};
const timestamp = value => dateValue(value)?.getTime() || 0;
const newestFirst = (a, b) => timestamp(b.updatedAt || b.createdAt) - timestamp(a.updatedAt || a.createdAt);

function assertNoSettingsConflicts(rows) {
  const fields = [
    "businessName", "weeklyEnabled", "timezone", "weekday",
    "reminderTime", "businessStart", "businessEnd",
  ];
  const conflicts = [];
  for (const field of fields) {
    const values = [...new Set(rows.map(row => row[field]).filter(value => value !== undefined && value !== null))];
    if (values.length > 1) conflicts.push(field);
  }
  if (conflicts.length) {
    throw new Error(
      "Conflicting WhatsApp settings found (" + conflicts.join(", ") +
      "). No data was changed. Resolve these settings explicitly, then rerun."
    );
  }
}

async function readPreflight() {
  const [settings, contacts, invoiceConsents] = await Promise.all([
    Settings.collection.find({}).toArray(),
    Contact.collection.find({}).toArray(),
    InvoiceConsent.collection.find({}).toArray(),
  ]);
  assertNoSettingsConflicts(settings);
  const orphanContacts = contacts.filter(row => !row.customer).length;
  const orphanInvoiceConsents = invoiceConsents.filter(row => !row.customer).length;
  const counts = {};
  for (const [name, Model] of [
    ["Invoice", Invoice], ["Purchase", Purchase], ["Supplier", Supplier],
    ["Product", Product], ["WhatsAppSettings", Settings],
    ["WhatsAppContact", Contact], ["WhatsAppInvoiceConsent", InvoiceConsent],
    ["WhatsAppReminder", Reminder], ["WhatsAppInvoiceDelivery", Delivery],
  ]) {
    counts[name] = await Model.collection.countDocuments({});
  }
  if (orphanContacts || orphanInvoiceConsents) {
    throw new Error(
      "Consent preflight found records without a customer reference: " +
      "WhatsAppContact=" + orphanContacts + ", WhatsAppInvoiceConsent=" +
      orphanInvoiceConsents + ". No data was changed. These records need manual review."
    );
  }
  return { counts, settingsCount: settings.length, contactCount: contacts.length, invoiceConsentCount: invoiceConsents.length };
}

async function consolidateConsent(Model, session) {
  const rows = await Model.collection.find({}, { session }).toArray();
  const groups = new Map();
  for (const row of rows) {
    const key = String(row.customer);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(row);
  }

  for (const group of groups.values()) {
    const ordered = group.slice().sort(newestFirst);
    const optIns = group.filter(row => row.optedIn && dateValue(row.consentAt))
      .sort((a, b) => timestamp(b.consentAt) - timestamp(a.consentAt));
    const optOuts = group.filter(row => dateValue(row.optedOutAt) || row.optedIn === false)
      .sort((a, b) => timestamp(b.optedOutAt || b.updatedAt || b.createdAt) -
        timestamp(a.optedOutAt || a.updatedAt || a.createdAt));
    const latestOptIn = optIns[0] || null;
    const latestOptOut = optOuts[0] || null;
    const keepOptIn = Boolean(
      latestOptIn &&
      (!latestOptOut || timestamp(latestOptIn.consentAt) > timestamp(latestOptOut.optedOutAt || latestOptOut.updatedAt || latestOptOut.createdAt))
    );
    const newest = ordered[0];
    const source = keepOptIn ? latestOptIn : (latestOptOut || newest);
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
    if (keepOptIn && latestOptIn?.consentAt) merged.consentAt = latestOptIn.consentAt;
    if (!keepOptIn && latestOptOut?.optedOutAt) merged.optedOutAt = latestOptOut.optedOutAt;
    await Model.collection.deleteMany({ customer: group[0].customer }, { session });
    await Model.collection.insertOne(merged, { session });
  }
  return groups.size;
}

async function consolidateSettings(session) {
  const rows = await Settings.collection.find({}, { session }).toArray();
  if (!rows.length) return false;
  const ordered = rows.slice().sort(newestFirst);
  const selected = ordered.find(row => String(row.workspaceId || "") === SHOP_WORKSPACE_ID) || ordered[0];
  const merged = { ...selected };
  const fields = [
    "businessName", "weeklyEnabled", "timezone", "weekday",
    "reminderTime", "businessStart", "businessEnd", "connectionCheck",
  ];
  for (const field of fields) {
    const source = ordered.find(row => row[field] !== undefined && row[field] !== null);
    if (source) merged[field] = source[field];
  }
  delete merged.user;
  merged.workspaceId = workspaceId;
  merged.updatedAt = new Date();
  await Settings.collection.deleteMany({}, { session });
  await Settings.collection.insertOne(merged, { session });
  return true;
}

async function main() {
  if (!process.env.MONGODB_URI) throw new Error("MONGODB_URI not found in backend/.env");
  await mongoose.connect(process.env.MONGODB_URI);
  console.log("Connected to database:", mongoose.connection.name);
  console.log("Mode:", execute ? "EXECUTE" : "DRY RUN (no writes)");

  const preflight = await readPreflight();
  console.log("Preflight collection counts:", JSON.stringify(preflight.counts, null, 2));
  console.log("WhatsApp settings documents:", preflight.settingsCount);
  console.log("WhatsApp contact consent documents:", preflight.contactCount);
  console.log("WhatsApp invoice-consent documents:", preflight.invoiceConsentCount);

  if (!execute) {
    console.log("Dry run complete. No database changes were made.");
    console.log("Review the counts above. To apply the migration, explicitly pass --execute.");
    return;
  }

  const session = await mongoose.startSession();
  const ownershipResults = {};
  let settingsMigrated = false;
  let contactCustomers = 0;
  let invoiceConsentCustomers = 0;
  let reminderCount = 0;
  let deliveryCount = 0;

  try {
    await session.withTransaction(async () => {
      for (const [name, Model] of [["Invoice", Invoice], ["Purchase", Purchase], ["Supplier", Supplier]]) {
        const result = await Model.collection.updateMany(
          { user: { $exists: true } },
          [{ $set: { createdBy: { $ifNull: ["$createdBy", "$user"] } } }, { $unset: "user" }],
          { session }
        );
        ownershipResults[name] = result.modifiedCount || 0;
      }

      const productResult = await Product.collection.updateMany(
        { user: { $exists: true } }, { $unset: { user: "" } }, { session }
      );
      ownershipResults.Product = productResult.modifiedCount || 0;

      settingsMigrated = await consolidateSettings(session);
      contactCustomers = await consolidateConsent(Contact, session);
      invoiceConsentCustomers = await consolidateConsent(InvoiceConsent, session);

      const reminderResult = await Reminder.collection.updateMany(
        {}, { $set: { workspaceId }, $unset: { user: "" } }, { session }
      );
      const deliveryResult = await Delivery.collection.updateMany(
        {}, { $set: { workspaceId }, $unset: { user: "" } }, { session }
      );
      reminderCount = reminderResult.modifiedCount || 0;
      deliveryCount = deliveryResult.modifiedCount || 0;
    }, { readConcern: { level: "snapshot" }, writeConcern: { w: "majority" } });

    // Add only the required indexes. Never call syncIndexes(), which can drop unrelated indexes.
    await Settings.collection.createIndex({ workspaceId: 1 }, { unique: true, name: "workspaceId_1" });
    await Contact.collection.createIndex({ workspaceId: 1, customer: 1 }, { unique: true, name: "workspaceId_1_customer_1" });
    await InvoiceConsent.collection.createIndex({ workspaceId: 1, customer: 1 }, { unique: true, name: "workspaceId_1_customer_1" });

    console.log("Shared-shop migration committed successfully.");
    console.log("Legacy ownership removed; creator attribution preserved where supported:", ownershipResults);
    console.log("WhatsApp settings consolidated:", settingsMigrated);
    console.log("WhatsApp contact consent customers consolidated:", contactCustomers);
    console.log("WhatsApp invoice-consent customers consolidated:", invoiceConsentCustomers);
    console.log("Reminder history moved:", reminderCount);
    console.log("Invoice-delivery history moved:", deliveryCount);
    console.log("No existing indexes were dropped or synchronized.");
    console.log("Reconnect/pair the shop WhatsApp session once; legacy staff-specific session directories are not moved.");
  } finally {
    await session.endSession();
  }
}

main()
  .catch(error => {
    console.error("Shared-shop migration stopped:", error.message || error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await mongoose.disconnect();
  });
