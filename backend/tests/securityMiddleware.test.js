const test = require("node:test");
const assert = require("node:assert/strict");
const { createRateLimiter, securityHeaders, getAllowedOrigins } = require("../middleware/securityMiddleware");

function responseDouble() {
  return {
    headers: {},
    statusCode: 200,
    body: null,
    set(name, value) { if (name && typeof name === "object") Object.assign(this.headers, name); else this.headers[name] = value; return this; },
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
}

test("rate limiter allows requests up to the configured limit and then returns 429", () => {
  const limiter = createRateLimiter({ max: 2, windowMs: 60000, keyGenerator: () => "test-client" });
  let nextCalls = 0;
  const req = { ip: "127.0.0.1" };
  const first = responseDouble();
  const second = responseDouble();
  const third = responseDouble();

  limiter(req, first, () => nextCalls++);
  limiter(req, second, () => nextCalls++);
  limiter(req, third, () => nextCalls++);

  assert.equal(nextCalls, 2);
  assert.equal(third.statusCode, 429);
  assert.equal(third.body.success, false);
  assert.ok(Number(third.headers["Retry-After"]) > 0);
});

test("security headers are applied", () => {
  const res = responseDouble();
  let nextCalled = false;
  securityHeaders({}, res, () => { nextCalled = true; });

  assert.equal(nextCalled, true);
  assert.equal(res.headers["X-Content-Type-Options"], "nosniff");
  assert.equal(res.headers["X-Frame-Options"], "DENY");
  assert.equal(res.headers["Referrer-Policy"], "no-referrer");
});

test("production CORS origins are restricted to configured frontend origins", () => {
  const origins = getAllowedOrigins({
    NODE_ENV: "production",
    FRONTEND_URL: "https://billing.example.com",
    FRONTEND_URLS: "https://admin.example.com, https://staff.example.com ",
  });

  assert.equal(origins.has("https://billing.example.com"), true);
  assert.equal(origins.has("https://admin.example.com"), true);
  assert.equal(origins.has("https://staff.example.com"), true);
  assert.equal(origins.has("https://attacker.example"), false);
  assert.equal(origins.has("http://localhost:3000"), false);
});
