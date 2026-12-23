import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import test from "node:test";
import { RazorpayApi } from "./razorpay.api";

test("Razorpay API accepts test credentials only and validates checkout signatures", () => {
  const old = { mode: process.env.RAZORPAY_MODE, id: process.env.RAZORPAY_KEY_ID, secret: process.env.RAZORPAY_KEY_SECRET };
  try {
    const api = new RazorpayApi(); process.env.RAZORPAY_MODE = "LIVE"; process.env.RAZORPAY_KEY_ID = "rzp_live_bad"; process.env.RAZORPAY_KEY_SECRET = "secret";
    assert.equal(api.configured(), false); assert.equal(api.verifyCheckout("order", "pay", "0".repeat(64)), false);
    process.env.RAZORPAY_MODE = "TEST"; process.env.RAZORPAY_KEY_ID = "rzp_test_key";
    const signature = createHmac("sha256", "secret").update("order|pay").digest("hex");
    assert.equal(api.configured(), true); assert.equal(api.verifyCheckout("order", "pay", signature), true); assert.equal(api.verifyCheckout("other", "pay", signature), false);
  } finally {
    if (old.mode === undefined) delete process.env.RAZORPAY_MODE; else process.env.RAZORPAY_MODE = old.mode;
    if (old.id === undefined) delete process.env.RAZORPAY_KEY_ID; else process.env.RAZORPAY_KEY_ID = old.id;
    if (old.secret === undefined) delete process.env.RAZORPAY_KEY_SECRET; else process.env.RAZORPAY_KEY_SECRET = old.secret;
  }
});

test("Razorpay webhook signature is tied to exact raw body", () => {
  const old = { secret: process.env.RAZORPAY_WEBHOOK_SECRET, mode: process.env.RAZORPAY_MODE, id: process.env.RAZORPAY_KEY_ID, key: process.env.RAZORPAY_KEY_SECRET };
  try {
    process.env.RAZORPAY_MODE = "TEST"; process.env.RAZORPAY_KEY_ID = "rzp_test_key"; process.env.RAZORPAY_KEY_SECRET = "test-key"; process.env.RAZORPAY_WEBHOOK_SECRET = "webhook";
    const api = new RazorpayApi(); const raw = Buffer.from('{"event":"payment.captured"}');
    const signature = createHmac("sha256", "webhook").update(raw).digest("hex");
    assert.equal(api.verifyWebhook(raw, signature), true); assert.equal(api.verifyWebhook(Buffer.from('{ "event":"payment.captured"}'), signature), false);
  } finally {
    for (const [key, value] of [["RAZORPAY_WEBHOOK_SECRET", old.secret], ["RAZORPAY_MODE", old.mode], ["RAZORPAY_KEY_ID", old.id], ["RAZORPAY_KEY_SECRET", old.key]] as const) { if (value === undefined) delete process.env[key]; else process.env[key] = value; }
  }
});
