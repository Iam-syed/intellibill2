require("dotenv").config();
const mongoose = require("mongoose");
const Product = require("../models/Product");

async function main() {
  if (!process.env.MONGODB_URI) {
    throw new Error("MONGODB_URI not found in backend/.env");
  }

  await mongoose.connect(process.env.MONGODB_URI);
  const result = await Product.updateMany(
    { user: { $exists: true } },
    { $unset: { user: "" } }
  );

  console.log("Product ownership cleanup complete.");
  console.log("Matched products:", result.matchedCount);
  console.log("Removed legacy user fields:", result.modifiedCount);
}

main()
  .catch(error => {
    console.error("Product ownership cleanup failed:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await mongoose.disconnect();
  });
