const MIN_TRAINING_DAYS = 45;
const FEATURE_WINDOW = 14;
const HOLDOUT_FRACTION = 0.2;
const RIDGE_LAMBDA = 0.15;

function mean(values) {
    return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function solveLinearSystem(matrix, vector) {
    const size = vector.length;
    const rows = matrix.map((row, index) => [...row, vector[index]]);
    for (let column = 0; column < size; column++) {
        let pivot = column;
        for (let row = column + 1; row < size; row++) {
            if (Math.abs(rows[row][column]) > Math.abs(rows[pivot][column])) pivot = row;
        }
        if (Math.abs(rows[pivot][column]) < 1e-10) return null;
        [rows[column], rows[pivot]] = [rows[pivot], rows[column]];
        const divisor = rows[column][column];
        for (let j = column; j <= size; j++) rows[column][j] /= divisor;
        for (let row = 0; row < size; row++) {
            if (row === column) continue;
            const factor = rows[row][column];
            for (let j = column; j <= size; j++) rows[row][j] -= factor * rows[column][j];
        }
    }
    return rows.map(row => row[size]);
}

function featuresAt(values, index, scale) {
    const recent7 = values.slice(index - 7, index);
    const recent14 = values.slice(index - 14, index);
    return [1, index / Math.max(values.length, 1), values[index - 1] / scale,
        values[index - 7] / scale, mean(recent7) / scale, mean(recent14) / scale];
}

function makeSamples(values, endIndex, scale) {
    const samples = [];
    for (let index = FEATURE_WINDOW; index < endIndex; index++) {
        samples.push({ x: featuresAt(values, index, scale), y: values[index] / scale });
    }
    return samples;
}

function fitRidge(samples) {
    if (samples.length < 12) return null;
    const columns = samples[0].x.length;
    const matrix = Array.from({ length: columns }, () => Array(columns).fill(0));
    const vector = Array(columns).fill(0);
    for (const sample of samples) {
        for (let row = 0; row < columns; row++) {
            vector[row] += sample.x[row] * sample.y;
            for (let column = 0; column < columns; column++) {
                matrix[row][column] += sample.x[row] * sample.x[column];
            }
        }
    }
    for (let index = 1; index < columns; index++) matrix[index][index] += RIDGE_LAMBDA;
    const weights = solveLinearSystem(matrix, vector);
    return weights ? { weights } : null;
}

function predict(model, features, scale) {
    const value = model.weights.reduce((sum, weight, index) => sum + weight * features[index], 0) * scale;
    return Math.max(0, Number.isFinite(value) ? value : 0);
}

function metrics(actual, predicted) {
    const absoluteError = actual.reduce((sum, value, index) => sum + Math.abs(value - predicted[index]), 0);
    const denominator = actual.reduce((sum, value) => sum + Math.abs(value), 0);
    return {
        mae: Number((absoluteError / Math.max(actual.length, 1)).toFixed(3)),
        wape: denominator > 0 ? Number((absoluteError / denominator * 100).toFixed(2)) : null,
        observations: actual.length
    };
}

function movingAverage(values, window = 7) {
    return mean(values.slice(-window));
}

function forecastOneProduct(product, horizon) {
    const daily = product.daily || [];
    const complete = product.summary?.quantityComplete === true
        && daily.length >= MIN_TRAINING_DAYS
        && daily.every((day, index) => day.observation === "observed"
            && Number.isFinite(day.quantitySold)
            && day.quantitySold > 0
            && (!index || new Date(day.date) - new Date(daily[index - 1].date) === 86400000));
    const inventory = product.inventory || {};
    const currentStock = Number.isFinite(inventory.stock) && inventory.stock >= 0 ? inventory.stock : null;
    const reorderLevel = Number.isFinite(inventory.reorderLevel) && inventory.reorderLevel >= 0 ? inventory.reorderLevel : 0;

    if (!complete) {
        return {
            productId: product.productId, productName: product.productName,
            status: "INSUFFICIENT_DATA", forecast: null, dailyForecast: null,
            model: { name: "Ridge Regression", trained: false, reason: "At least 45 consecutive complete days with recorded sales are required. Missing days are not treated as zero." },
            baseline: { name: "7-day moving average", available: false },
            accuracy: null, inventory: { currentStock, reorderLevel, incomingStock: null, incomingStockKnown: false },
            recommendation: null,
            dataQuality: product.dataQuality
        };
    }

    const values = daily.map(day => day.quantitySold);
    const scale = Math.max(mean(values), 1);
    const holdoutSize = Math.max(5, Math.floor(values.length * HOLDOUT_FRACTION));
    const split = values.length - holdoutSize;
    const trainSamples = makeSamples(values, split, scale);
    const validationSamples = [];
    for (let index = Math.max(FEATURE_WINDOW, split); index < values.length; index++) {
        validationSamples.push({ actual: values[index], features: featuresAt(values, index, scale) });
    }
    const model = fitRidge(trainSamples);
    if (!model || validationSamples.length < 5) {
        return {
            productId: product.productId, productName: product.productName,
            status: "INSUFFICIENT_DATA", forecast: null, dailyForecast: null,
            model: { name: "Ridge Regression", trained: false, reason: "Not enough training samples after the chronological validation split." },
            baseline: { name: "7-day moving average", available: false },
            accuracy: null, inventory: { currentStock, reorderLevel, incomingStock: null, incomingStockKnown: false },
            recommendation: null, dataQuality: product.dataQuality
        };
    }

    const actual = validationSamples.map(item => item.actual);
    const mlPredictions = validationSamples.map(item => predict(model, item.features, scale));
    const baselinePredictions = [];
    for (let index = split; index < values.length; index++) baselinePredictions.push(movingAverage(values.slice(0, index), 7));
    const mlMetrics = metrics(actual, mlPredictions);
    const baselineMetrics = metrics(actual, baselinePredictions);
    const useML = mlMetrics.wape !== null && baselineMetrics.wape !== null && mlMetrics.wape < baselineMetrics.wape;
    const selectedMethod = useML ? "RIDGE_REGRESSION" : "MOVING_AVERAGE";
    const selectedModel = useML ? model : null;
    let rolling = values.slice();
    const dailyForecasts = [];
    for (let step = 0; step < horizon; step++) {
        const next = selectedModel
            ? predict(selectedModel, featuresAt(rolling, rolling.length, scale), scale)
            : movingAverage(rolling, 7);
        const safeNext = Number(Math.max(0, next).toFixed(2));
        dailyForecasts.push(safeNext);
        rolling.push(safeNext);
    }
    const totalForecast = dailyForecasts.reduce((sum, value) => sum + value, 0);
    const recommendedQuantity = currentStock === null
        ? null
        : Math.max(0, Math.ceil(totalForecast + reorderLevel - currentStock));
    return {
        productId: product.productId, productName: product.productName,
        status: "FORECAST_READY",
        forecast: Number(totalForecast.toFixed(2)),
        dailyForecast: dailyForecasts,
        model: {
            name: "Ridge Regression",
            trained: true,
            trainingSamples: trainSamples.length,
            validationSamples: validationSamples.length,
            selected: useML,
            selectionReason: useML ? "Lower chronological holdout WAPE than the moving-average baseline." : "Moving-average baseline performed at least as well on the chronological holdout."
        },
        baseline: { name: "7-day moving average", available: true, validation: baselineMetrics },
        accuracy: { ridgeRegression: mlMetrics, movingAverage: baselineMetrics, selectedMethod },
        inventory: { currentStock, reorderLevel, incomingStock: null, incomingStockKnown: false },
        recommendation: recommendedQuantity === null ? null : {
            suggestedPurchaseQuantity: recommendedQuantity,
            targetStock: Number((totalForecast + reorderLevel).toFixed(2)),
            explanation: "Forecast demand + existing reorder level − current stock. Incoming purchase orders and supplier lead times are not recorded in this calculation."
        },
        dataQuality: product.dataQuality
    };
}

function forecastProducts(products, horizon = 30) {
    if (![7, 15, 30, 60].includes(horizon)) throw new Error("Forecast horizon must be 7, 15, 30 or 60 days.");
    return {
        horizonDays: horizon,
        method: "Per-product Ridge Regression compared with a 7-day moving-average baseline using chronological holdout validation.",
        limitations: [
            "Only complete consecutive days with recorded sales are eligible; missing dates are never assumed to be zero.",
            "The current dataset does not record stockout days, supplier lead times or incoming purchase orders.",
            "The forecast is an estimate, not a purchase order. Review recommendations before buying."
        ],
        products: products.map(product => forecastOneProduct(product, horizon))
    };
}

module.exports = { forecastProducts, forecastOneProduct, fitRidge, metrics, MIN_TRAINING_DAYS };
