const express = require("express");
const router = express.Router();
const { getUsers, createUser, updateUserRole, updateUserStatus, getRolePermissions, updateRolePermissions } = require("../controllers/userController");
const { protect, authorize } = require("../middleware/authMiddleware");
const { PERMISSIONS: P } = require("../config/permissions");

router.use(protect, authorize(P.USERS_MANAGE));
router.get("/", getUsers);
router.get("/permissions", getRolePermissions);
router.patch("/permissions", updateRolePermissions);
router.post("/", createUser);
router.patch("/:id/role", updateUserRole);
router.patch("/:id/status", updateUserStatus);
module.exports = router;
