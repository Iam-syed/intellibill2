const test = require("node:test");
const assert = require("node:assert/strict");
const { forecastProducts, fitRidge, metrics, MIN_TRAINING_WEEKS } = require("../procurement/forecastService");

function productWithSeries(weekCount = 30) {
    const daily = [];
    for (let week = 0; week < weekCount; week++) {
        for (let day = 0; day < 7; day++) {
            const date = new Date(Date.UTC(2026, 0, 5 + week * 7 + day)).toISOString().slice(0, 10);
            daily.push({
                date,
                quantitySold: day === 0 ? 18 + Math.floor(week / 5) + (week % 4) : null,
                observation: day === 0 ? "observed" : "missing"
            });
        }
    }
    return {
        productId: "507f1f77bcf86cd799439011",
        productName: "Test item",
        daily,
        summary: { quantityComplete: false },
        inventory: { stock: 20, reorderLevel: 5 }
    };
}

test("ridge regression trains and produces a finite forecast from weekly sales buckets", () => {
    const result = forecastProducts([productWithSeries()], 30).products[0];
    assert.equal(result.status, "FORECAST_READY");
    assert.equal(result.model.trained, true);
    assert.ok(result.accuracy.ridgeRegression.mae >= 0);
    assert.ok(result.accuracy.movingAverage.mae >= 0);
    assert.ok(result.weeklyForecast.length >= 4);
    assert.ok(Number.isFinite(result.forecast));
    assert.ok(result.recommendation.suggestedPurchaseQuantity >= 0);
});

test("a week with no recorded sales is not zero-filled and blocks training", () => {
    const product = productWithSeries();
    for (let index = 7 * 10; index < 7 * 11; index++) {
        product.daily[index].observation = "missing";
        product.daily[index].quantitySold = null;
    }
    const result = forecastProducts([product], 7).products[0];
    assert.equal(result.status, "INSUFFICIENT_DATA");
    assert.equal(result.model.trained, false);
    assert.equal(result.recommendation, null);
});

test("history shorter than the weekly training threshold does not produce a forecast", () => {
    const result = forecastProducts([productWithSeries(MIN_TRAINING_WEEKS - 1)], 15).products[0];
    assert.equal(result.status, "INSUFFICIENT_DATA");
    assert.equal(result.forecast, null);
});

test("ridge fitter and error metrics handle simple numeric samples", () => {
    const model = fitRidge([
        { x: [1, 0], y: 2 },
        { x: [1, 1], y: 4 },
        { x: [1, 2], y: 6 },
        { x: [1, 3], y: 8 },
        { x: [1, 4], y: 10 },
        { x: [1, 5], y: 12 },
        { x: [1, 6], y: 14 },
        { x: [1, 7], y: 16 },
        { x: [1, 8], y: 18 },
        { x: [1, 9], y: 20 },
        { x: [1, 10], y: 22 },
        { x: [1, 11], y: 24 }
    ]);
    assert.ok(model);
    const score = metrics([10, 20], [12, 18]);
    assert.equal(score.mae, 2);
    assert.equal(score.wape, 13.33);
});

test("unsupported forecast horizons are rejected", () => {
    assert.throws(() => forecastProducts([], 10), /horizon must be 7, 15, 30 or 60/);
});
