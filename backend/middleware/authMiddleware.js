const jwt = require("jsonwebtoken");
const User = require("../models/User");
const RolePermissions = require("../models/RolePermissions");
const { hasPermission, normalizeRole } = require("../config/permissions");

const protect = async (req, res, next) => {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return res.status(401).json({
      success: false,
      message: "Not authorized. Please sign in.",
    });
  }

  let decoded;
  try {
    const token = authHeader.slice(7).trim();
    if (!token) throw new Error("Missing token");
    if (!process.env.JWT_SECRET || Buffer.byteLength(process.env.JWT_SECRET, "utf8") < 32) {
      throw new Error("Authentication is not configured");
    }
    decoded = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ["HS256"] });
    if (!decoded || typeof decoded.id !== "string") throw new Error("Invalid token payload");
  } catch {
    return res.status(401).json({
      success: false,
      message: "Invalid or expired token",
    });
  }

  try {
    const user = await User.findById(decoded.id).select("_id name email role isActive").lean();
    if (!user) {
      return res.status(401).json({
        success: false,
        message: "Account no longer exists. Please sign in again.",
      });
    }

    if (user.isActive === false) {
      return res.status(403).json({ success: false, message: "This account has been deactivated. Contact an administrator." });
    }

    const role = normalizeRole(user.role);
    if (!role) {
      return res.status(403).json({
        success: false,
        message: "Your account has no valid access role. Contact an administrator.",
      });
    }

    // Read persisted role permissions on each request so changes take effect immediately.
    const rolePermissionSettings = await RolePermissions.findOne({ key: "company" }).select("manager staff").lean();
    const customRolePermissions = rolePermissionSettings
      ? { manager: rolePermissionSettings.manager, staff: rolePermissionSettings.staff }
      : null;

    // Always use the current database role, not a role supplied by the client or JWT.
    req.user = {
      permissions: customRolePermissions,
      id: String(user._id),
      name: user.name,
      email: user.email,
      role,
    };

    return next();
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Unable to verify account permissions",
    });
  }
};

const authorize = (...requiredPermissions) => (req, res, next) => {
  if (!req.user) {
    return res.status(401).json({
      success: false,
      message: "Authentication required",
    });
  }

  if (
    requiredPermissions.length === 0 ||
    !requiredPermissions.every(permission => hasPermission(req.user.role, permission, req.user.permissions))
  ) {
    return res.status(403).json({
      success: false,
      message: "You do not have permission to perform this action",
    });
  }

  return next();
};

module.exports = { protect, authorize };
