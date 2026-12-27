const bcrypt = require("bcryptjs");
const mongoose = require("mongoose");
const User = require("../models/User");
const { normalizeRole, PERMISSIONS, ALL_PERMISSIONS, ROLE_PERMISSIONS } = require("../config/permissions");
const RolePermissions = require("../models/RolePermissions");

const publicUser = user => ({
  _id: user._id,
  name: user.name,
  email: user.email,
  role: user.role,
  isActive: user.isActive !== false,
  createdAt: user.createdAt,
});

exports.getUsers = async (req, res) => {
  try {
    const users = await User.find().select("name email role isActive createdAt").sort({ createdAt: -1 });
    return res.json({ success: true, users });
  } catch {
    return res.status(500).json({ success: false, message: "Could not retrieve users" });
  }
};

exports.createUser = async (req, res) => {
  try {
    const name = String(req.body.name || "").trim();
    const email = String(req.body.email || "").trim().toLowerCase();
    const password = String(req.body.password || "");
    const role = normalizeRole(req.body.role);

    if (!name || !email || !password || !role) {
      return res.status(400).json({ success: false, message: "Name, valid email, password, and role (admin, manager, or staff) are required" });
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({ success: false, message: "Please enter a valid email address" });
    }
    if (password.length < 8) {
      return res.status(400).json({ success: false, message: "Password must be at least 8 characters long" });
    }
    if (await User.exists({ email })) {
      return res.status(409).json({ success: false, message: "An account with this email already exists" });
    }

    const user = await User.create({ name, email, password: await bcrypt.hash(password, 12), role });
    return res.status(201).json({ success: true, user: publicUser(user) });
  } catch (error) {
    if (error.code === 11000) return res.status(409).json({ success: false, message: "An account with this email already exists" });
    return res.status(500).json({ success: false, message: "Could not create user" });
  }
};

exports.updateUserRole = async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: "Invalid user ID" });
    }
    const role = normalizeRole(req.body.role);
    if (!role) {
      return res.status(400).json({ success: false, message: "Role must be admin, manager, or staff" });
    }

    const target = await User.findById(req.params.id);
    if (!target) return res.status(404).json({ success: false, message: "User not found" });

    if (target.role === "admin" && role !== "admin") {
      const adminCount = await User.countDocuments({ role: "admin" });
      if (adminCount <= 1) {
        return res.status(409).json({ success: false, message: "The last administrator cannot be demoted" });
      }
    }

    target.role = role;
    await target.save();
    return res.json({ success: true, user: publicUser(target) });
  } catch {
    return res.status(500).json({ success: false, message: "Could not update user role" });
  }
};


exports.updateUserStatus = async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: "Invalid user ID" });
    }
    if (typeof req.body.isActive !== "boolean") {
      return res.status(400).json({ success: false, message: "isActive must be true or false" });
    }

    const target = await User.findById(req.params.id);
    if (!target) return res.status(404).json({ success: false, message: "User not found" });

    if (!req.body.isActive) {
      if (String(target._id) === String(req.user.id)) {
        return res.status(409).json({ success: false, message: "You cannot deactivate your own account" });
      }
      if (target.role === "admin" && target.isActive !== false) {
        const activeAdminCount = await User.countDocuments({ role: "admin", isActive: { $ne: false } });
        if (activeAdminCount <= 1) {
          return res.status(409).json({ success: false, message: "The last active administrator cannot be deactivated" });
        }
      }
    }

    target.isActive = req.body.isActive;
    await target.save();
    return res.json({ success: true, user: publicUser(target) });
  } catch {
    return res.status(500).json({ success: false, message: "Could not update user status" });
  }
};


// Role-level permissions are shared by every user assigned to that role.
// Admin is intentionally immutable and always receives every permission.
const permissionDisplay = {
  [PERMISSIONS.DASHBOARD_VIEW]: ["Dashboard", "View"],

  [PERMISSIONS.CUSTOMERS_VIEW]: ["Customers", "View"],
  [PERMISSIONS.CUSTOMERS_CREATE]: ["Customers", "Create"],
  [PERMISSIONS.CUSTOMERS_UPDATE]: ["Customers", "Edit"],
  [PERMISSIONS.CUSTOMERS_DELETE]: ["Customers", "Delete"],

  [PERMISSIONS.PRODUCTS_VIEW]: ["Inventory", "View"],
  [PERMISSIONS.PRODUCTS_CREATE]: ["Inventory", "Add"],
  [PERMISSIONS.PRODUCTS_UPDATE]: ["Inventory", "Edit"],
  [PERMISSIONS.PRODUCTS_DELETE]: ["Inventory", "Delete"],

  [PERMISSIONS.INVOICES_VIEW]: ["Sales", "View"],
  [PERMISSIONS.INVOICES_CREATE]: ["Sales", "Create"],
  [PERMISSIONS.INVOICES_UPDATE]: ["Sales", "Edit"],
  [PERMISSIONS.INVOICES_PAYMENT]: ["Sales", "Record Payments"],
  [PERMISSIONS.RETURNS_CREATE]: ["Sales", "Create Sales / Purchase Returns"],

  [PERMISSIONS.EXPENSES_VIEW]: ["Accounting", "View Expenses"],
  [PERMISSIONS.EXPENSES_CREATE]: ["Accounting", "Add Expenses"],
  [PERMISSIONS.LEDGER_VIEW]: ["Accounting", "View Transactions"],
  [PERMISSIONS.LEDGER_MANAGE]: ["Accounting", "Manage Transactions"],
  [PERMISSIONS.ADVANCES_VIEW]: ["Accounting", "View Advances"],
  [PERMISSIONS.ADVANCES_MANAGE]: ["Accounting", "Manage Advances"],

  [PERMISSIONS.SUPPLIERS_VIEW]: ["Suppliers", "View"],
  [PERMISSIONS.SUPPLIERS_CREATE]: ["Suppliers", "Create"],
  [PERMISSIONS.SUPPLIERS_UPDATE]: ["Suppliers", "Edit"],
  [PERMISSIONS.SUPPLIERS_DELETE]: ["Suppliers", "Delete"],

  [PERMISSIONS.PURCHASES_VIEW]: ["Purchases", "View"],
  [PERMISSIONS.PURCHASES_CREATE]: ["Purchases", "Create"],
  [PERMISSIONS.PURCHASES_PAYMENT]: ["Purchases", "Record Payments"],

  [PERMISSIONS.REPORTS_VIEW]: ["Reports", "View"],
  [PERMISSIONS.SETTINGS_VIEW]: ["Company Profile", "View"],
  [PERMISSIONS.SETTINGS_MANAGE]: ["Company Profile", "Manage"],
  [PERMISSIONS.USERS_MANAGE]: ["User Management", "Manage"],
  [PERMISSIONS.WHATSAPP_USE]: ["WhatsApp Reminders", "Use"],
  [PERMISSIONS.WHATSAPP_SETTINGS]: ["WhatsApp Reminders", "Manage Settings"],
};

const permissionLabels = ALL_PERMISSIONS.map(key => {
  const [group, label] = permissionDisplay[key] || ["Other", key];
  return { key, label, group };
});

exports.getRolePermissions = async (req, res) => {
  try {
    if (req.user.role !== "admin") return res.status(403).json({ success: false, message: "Only administrators can manage role permissions" });
    const settings = await RolePermissions.findOne({ key: "company" }).select("manager staff").lean();
    return res.json({
      success: true,
      permissions: permissionLabels,
      rolePermissions: {
        manager: settings?.manager || ROLE_PERMISSIONS.manager,
        staff: settings?.staff || ROLE_PERMISSIONS.staff,
      },
      adminPermissions: ALL_PERMISSIONS,
    });
  } catch {
    return res.status(500).json({ success: false, message: "Could not retrieve role permissions" });
  }
};

exports.updateRolePermissions = async (req, res) => {
  try {
    if (req.user.role !== "admin") return res.status(403).json({ success: false, message: "Only administrators can manage role permissions" });
    const { role, permissions } = req.body || {};
    if (!["manager", "staff"].includes(role)) {
      return res.status(400).json({ success: false, message: "Only Manager and Staff permissions can be changed" });
    }
    if (!Array.isArray(permissions) || permissions.some(permission => typeof permission !== "string" || !ALL_PERMISSIONS.includes(permission))) {
      return res.status(400).json({ success: false, message: "Invalid permission list" });
    }
    const uniquePermissions = [...new Set(permissions)];
    const update = { [role]: uniquePermissions };
    const settings = await RolePermissions.findOneAndUpdate(
      { key: "company" },
      { $set: update },
      { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true }
    ).select("manager staff");
    return res.json({
      success: true,
      message: `${role === "manager" ? "Manager" : "Staff"} permissions updated successfully`,
      rolePermissions: { manager: settings.manager, staff: settings.staff },
    });
  } catch {
    return res.status(500).json({ success: false, message: "Could not update role permissions" });
  }
};
