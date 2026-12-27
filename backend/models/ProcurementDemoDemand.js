const mongoose = require("mongoose");

// Isolated synthetic demand observations used only by Predictive Procurement demos.
// These records never enter Invoice, GST, payment, stock or ledger collections.
const procurementDemoDemandSchema = new mongoose.Schema({
    seedKey: { type: String, required: true, index: true },
    product: { type: mongoose.Schema.Types.ObjectId, ref: "Product", required: true, index: true },
    dateKey: { type: String, required: true },
    quantitySold: { type: Number, required: true, min: 0.01 }
}, { timestamps: true });

procurementDemoDemandSchema.index({ seedKey: 1, product: 1, dateKey: 1 }, { unique: true });

module.exports = mongoose.models.ProcurementDemoDemand
    || mongoose.model("ProcurementDemoDemand", procurementDemoDemandSchema);
