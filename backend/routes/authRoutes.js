const express = require("express");
const router = express.Router();

const { login, getMe } = require("../controllers/authController");
const { protect } = require("../middleware/authMiddleware");
const { createRateLimiter } = require("../middleware/securityMiddleware");

const loginRateLimit = createRateLimiter({ windowMs: 15 * 60 * 1000, max: 10, message: "Too many login attempts. Try again in 15 minutes." });

// Public self-registration is disabled. Accounts are created by administrators
// through the protected /api/users endpoint.
router.post("/register", (_req, res) => {
  return res.status(403).json({
    success: false,
    message: "Public registration is disabled. Contact your administrator to get an account.",
  });
});

router.post("/login", loginRateLimit, login);
router.get("/me", protect, getMe);

module.exports = router;
