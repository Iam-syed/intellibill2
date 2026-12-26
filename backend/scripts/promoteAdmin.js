require("dotenv").config();
const mongoose = require("mongoose");
const User = require("../models/User");

async function promoteAdmin() {
  const email = String(process.argv[2] || "").trim().toLowerCase();
  if (!process.env.MONGODB_URI) {
    throw new Error("MONGODB_URI is missing from backend/.env");
  }
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error("Usage: node scripts/promoteAdmin.js user@example.com");
  }

  await mongoose.connect(process.env.MONGODB_URI);
  try {
    const user = await User.findOne({ email });
    if (!user) throw new Error("No user found with that email. Register the account first.");
    if (user.role === "admin") {
      console.log("This account is already an administrator.");
      return;
    }
    user.role = "admin";
    await user.save();
    console.log("Administrator role assigned to " + user.email);
  } finally {
    await mongoose.disconnect();
  }
}

promoteAdmin().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
  mongoose.disconnect().catch(() => {});
});
