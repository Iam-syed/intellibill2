const express = require("express");
const router = express.Router();

const { login, getMe } = require("../controllers/authController");
const { protect } = require("../middleware/authMiddleware");

// Public self-registration is disabled. Accounts are created by administrators
// through the protected /api/users endpoint.
router.post("/register", (_req, res) => {
  return res.status(403).json({
    success: false,
    message: "Public registration is disabled. Contact your administrator to get an account.",
  });
});

router.post("/login", login);
router.get("/me", protect, getMe);

module.exports = router;
