const mongoose = require("mongoose");
const Product = require("../models/Product");

const EDITABLE_FIELDS = ["name", "category", "price", "stock", "reorderLevel", "supplier", "gstRate", "hsnCode", "isActive"];

function pickEditableFields(body = {}) {
  return Object.fromEntries(EDITABLE_FIELDS.filter(field => Object.prototype.hasOwnProperty.call(body, field)).map(field => [field, body[field]]));
}

function validProductNumbers(product) {
  for (const field of ["price", "stock", "reorderLevel", "gstRate"]) {
    if (product[field] === undefined) continue;
    const value = Number(product[field]);
    if (!Number.isFinite(value) || value < 0) return false;
  }
  return product.gstRate === undefined || Number(product.gstRate) <= 100;
}

function validId(id) {
  return mongoose.isValidObjectId(id);
}

exports.createProduct = async (req, res) => {
  try {
    const productData = pickEditableFields(req.body);
    if (!String(productData.name || "").trim() || !String(productData.category || "").trim() || productData.price === undefined || !validProductNumbers(productData)) {
      return res.status(400).json({ success: false, message: "Provide a product name, category, valid price, and non-negative stock/tax values." });
    }
    productData.name = String(productData.name).trim();
    productData.category = String(productData.category).trim();
    const product = await Product.create(productData);
    return res.status(201).json({ success: true, product });
  } catch {
    return res.status(400).json({ success: false, message: "Could not create product. Check the supplied product details." });
  }
};

exports.getProducts = async (req, res) => {
  try {
    const query = {};
    const products = await Product.find(query).sort({ createdAt: -1 }).limit(1000).lean();
    return res.json({ success: true, count: products.length, products });
  } catch {
    return res.status(500).json({ success: false, message: "Could not retrieve products" });
  }
};

exports.getProduct = async (req, res) => {
  if (!validId(req.params.id)) return res.status(400).json({ success: false, message: "Invalid product ID" });
  try {
    const product = await Product.findById(req.params.id).lean();
    if (!product) return res.status(404).json({ success: false, message: "Product not found" });
    return res.json({ success: true, product });
  } catch {
    return res.status(500).json({ success: false, message: "Could not retrieve product" });
  }
};

exports.updateProduct = async (req, res) => {
  if (!validId(req.params.id)) return res.status(400).json({ success: false, message: "Invalid product ID" });
  const changes = pickEditableFields(req.body);
  if (!Object.keys(changes).length || !validProductNumbers(changes)) {
    return res.status(400).json({ success: false, message: "Provide valid editable product fields." });
  }
  if (changes.name !== undefined) changes.name = String(changes.name).trim();
  if (changes.category !== undefined) changes.category = String(changes.category).trim();
  if ((changes.name !== undefined && !changes.name) || (changes.category !== undefined && !changes.category)) {
    return res.status(400).json({ success: false, message: "Product name and category cannot be empty." });
  }
  try {
    const product = await Product.findOneAndUpdate(
      { _id: req.params.id },
      { $set: changes },
      { new: true, runValidators: true }
    );
    if (!product) return res.status(404).json({ success: false, message: "Product not found" });
    return res.json({ success: true, product });
  } catch {
    return res.status(400).json({ success: false, message: "Could not update product. Check the supplied values." });
  }
};

exports.deleteProduct = async (req, res) => {
  if (!validId(req.params.id)) return res.status(400).json({ success: false, message: "Invalid product ID" });
  try {
    const product = await Product.findByIdAndUpdate(req.params.id, { $set: { isActive: false } }, { new: true });
    if (!product) return res.status(404).json({ success: false, message: "Product not found" });
    return res.json({ success: true, product, message: "Product deactivated. Existing transaction history has been preserved." });
  } catch {
    return res.status(500).json({ success: false, message: "Could not delete product" });
  }
};
