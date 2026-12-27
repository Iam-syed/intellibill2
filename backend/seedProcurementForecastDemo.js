require("dotenv").config();
const mongoose = require("mongoose");
const Product = require("./models/Product");
const ProcurementDemoDemand = require("./models/ProcurementDemoDemand");

const SEED_KEY = "METROTECH-PROCUREMENT-DEMO";
const DAY_MS = 86400000;
const shiftDay = (date, days) => new Date(Date.parse(date + "T00:00:00Z") + days * DAY_MS).toISOString().slice(0, 10);
const todayIST = (now = new Date()) => new Date(now.getTime() + 330 * 60000).toISOString().slice(0, 10);

// Only these products receive synthetic procurement history. These are separate
// from Invoice records, so GST, sales, payments, stock and ledger totals are unchanged.
const tiers = [
    { weeks: 25, names: [
        "Wired USB keyboard", "Wired optical mouse", "A4 copier paper 500-sheet ream",
        "Ballpoint pens box of 10", "Office notebooks pack of 5"
    ] },
    { weeks: 16, names: [
        "Entry-level laptop 8GB/512GB", "Business laptop 16GB/512GB",
        "Performance laptop 16GB/1TB", "Desktop computer i5-class 16GB/512GB",
        "Monochrome laser printer", "Ink-tank colour printer",
        "Multifunction laser printer", "Flatbed document scanner"
    ] },
    { weeks: 5, names: [
        "Wireless keyboard and mouse combo", "24-inch LED monitor", "USB webcam 1080p",
        "USB office headset", "600VA UPS"
    ] }
];

async function main() {
    if (!process.env.MONGODB_URI) throw new Error("MONGODB_URI not found in backend/.env");
    await mongoose.connect(process.env.MONGODB_URI);
    console.log("Connected to", mongoose.connection.name);

    const yesterday = shiftDay(todayIST(), -1);
    const from = shiftDay(yesterday, -179);
    const totalWeeklyBuckets = Math.floor(180 / 7);
    const fixtures = [];
    const summary = [];

    for (const tier of tiers) {
        for (const name of tier.names) {
            const product = await Product.findOne({ name }).select("_id name").lean();
            if (!product) throw new Error(`Required demo product not found: ${name}. Run the MetroTech product seed first.`);
            const base = 5 + (tier.names.indexOf(name) % 6) * 3;
            for (let week = 0; week < tier.weeks; week++) {
                const seasonal = Math.round(Math.sin((week + tier.names.indexOf(name)) / 3) * 2);
                const trend = Math.floor(week / 9);
                const quantitySold = Math.max(1, base + seasonal + trend);
                fixtures.push({
                    seedKey: SEED_KEY,
                    product: product._id,
                    dateKey: shiftDay(from, (totalWeeklyBuckets - tier.weeks + week) * 7 + 2),
                    quantitySold
                });
            }
            summary.push({ product: name, weeks: tier.weeks });
        }
    }

    // Safe rerun: replace only this dedicated synthetic fixture set.
    await ProcurementDemoDemand.deleteMany({ seedKey: SEED_KEY });
    if (fixtures.length) await ProcurementDemoDemand.insertMany(fixtures, { ordered: true });

    console.log("Procurement demo demand seeded:", fixtures.length, "weekly observations.");
    console.table(summary);
    console.log("25 weeks: Ridge Regression path with chronological holdout validation.");
    console.log("16 weeks: Weighted Moving Average path.");
    console.log("5 weeks: insufficient-data path (fewer than 8 usable weeks).");
    console.log("No Invoice, GST, payment, stock, purchase, customer or ledger records were changed.");
}
main()
    .catch(error => { console.error("Procurement demo seed failed:", error); process.exitCode = 1; })
    .finally(async () => { await mongoose.disconnect(); });
