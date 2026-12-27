const mongoose = require("mongoose");

const rolePermissionsSchema = new mongoose.Schema({
  key: { type: String, required: true, unique: true, default: "company" },
  manager: { type: [String], default: undefined },
  staff: { type: [String], default: undefined },
}, { timestamps: true });

module.exports = mongoose.model("RolePermissions", rolePermissionsSchema);
