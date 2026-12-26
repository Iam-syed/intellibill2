const express = require("express");
const router = express.Router();
const { getUsers, createUser, updateUserRole } = require("../controllers/userController");
const { protect, authorize } = require("../middleware/authMiddleware");
const { PERMISSIONS: P } = require("../config/permissions");

router.use(protect, authorize(P.USERS_MANAGE));
router.get("/", getUsers);
router.post("/", createUser);
router.patch("/:id/role", updateUserRole);
module.exports = router;
