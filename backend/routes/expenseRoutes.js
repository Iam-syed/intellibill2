const express = require("express");
const router = express.Router();
const { createExpense, getExpenses } = require("../controllers/expenseController");
const { protect, authorize } = require("../middleware/authMiddleware");
const { PERMISSIONS: P } = require("../config/permissions");

router.use(protect);
router.post("/", authorize(P.EXPENSES_CREATE), createExpense);
router.get("/", authorize(P.EXPENSES_VIEW), getExpenses);
module.exports = router;