import { Injectable, ServiceUnavailableException } from "@nestjs/common";
import { createHmac, timingSafeEqual } from "node:crypto";

type Json = Record<string, any>;

/** Minimal documented Razorpay REST client. It intentionally refuses all live credentials. */
@Injectable()
export class RazorpayApi {
  configured() {
    return process.env.RAZORPAY_MODE === "TEST" && /^rzp_test_[A-Za-z0-9]+$/.test(process.env.RAZORPAY_KEY_ID ?? "") && !!process.env.RAZORPAY_KEY_SECRET?.trim();
  }
  webhookConfigured() { return !!process.env.RAZORPAY_WEBHOOK_SECRET?.trim(); }
  keyId() { if (!this.configured()) throw new ServiceUnavailableException("Test payment gateway is not configured"); return process.env.RAZORPAY_KEY_ID!; }
  verifyCheckout(orderId: string, paymentId: string, signature: string) {
    const secret = process.env.RAZORPAY_KEY_SECRET;
    if (!this.configured() || !secret || !/^[\w-]+$/.test(signature)) return false;
    const expected = createHmac("sha256", secret).update(`${orderId}|${paymentId}`).digest();
    let actual: Buffer; try { actual = Buffer.from(signature, "hex"); } catch { return false; }
    return actual.length === expected.length && timingSafeEqual(actual, expected);
  }
  verifyWebhook(raw: Buffer, signature: string) {
    const secret = process.env.RAZORPAY_WEBHOOK_SECRET;
    if (!this.configured() || !secret || !/^[a-f0-9]{64}$/i.test(signature)) return false;
    const expected = createHmac("sha256", secret).update(raw).digest();
    const actual = Buffer.from(signature, "hex");
    return actual.length === expected.length && timingSafeEqual(actual, expected);
  }
  async request(path: string, method = "GET", body?: Json, extraHeaders: Record<string, string> = {}): Promise<Json> {
    if (!this.configured()) throw new ServiceUnavailableException("Test payment gateway is not configured");
    const auth = Buffer.from(`${process.env.RAZORPAY_KEY_ID}:${process.env.RAZORPAY_KEY_SECRET}`).toString("base64");
    try {
      const response = await fetch(`https://api.razorpay.com/v1${path}`, { method, headers: { Authorization: `Basic ${auth}`, "Content-Type": "application/json", ...extraHeaders }, ...(body ? { body: JSON.stringify(body) } : {}), signal: AbortSignal.timeout(12_000) });
      const value = await response.json().catch(() => ({})) as Json;
      if (!response.ok) throw new Error("provider rejected request");
      return value;
    } catch { throw new ServiceUnavailableException("Payment provider request failed"); }
  }
  createOrder(amount: number, receipt: string) { return this.request("/orders", "POST", { amount, currency: "INR", receipt, notes: { platform: "departmental-exam" } }); }
  createPlan(amount: number, name: string) { return this.request("/plans", "POST", { period: "daily", interval: 60, item: { name: `Departmental Exam access - ${name}`, amount, currency: "INR", description: "60-day subscription access" } }); }
  createSubscription(planId: string, id: string) { return this.request("/subscriptions", "POST", { plan_id: planId, total_count: 60, customer_notify: 1, notes: { platform_subscription_id: id } }); }
  fetchOrder(id: string) { return this.request(`/orders/${encodeURIComponent(id)}`); }
  fetchPayment(id: string) { return this.request(`/payments/${encodeURIComponent(id)}`); }
  fetchRefund(id: string) { return this.request(`/refunds/${encodeURIComponent(id)}`); }
  createRefund(paymentId: string, amountPaise: number, receipt: string) { return this.request(`/payments/${encodeURIComponent(paymentId)}/refund`, "POST", { amount: amountPaise, receipt, speed: "normal", notes: { platform: "departmental-exam" } }); }
  fetchPaymentRefunds(paymentId: string) { return this.request(`/payments/${encodeURIComponent(paymentId)}/refunds?count=100`); }
  fetchSettlementRecon(year: number, month: number, day?: number, skip = 0) { return this.request(`/settlements/recon/combined?year=${year}&month=${String(month).padStart(2, "0")}${day ? `&day=${String(day).padStart(2, "0")}` : ""}&count=1000&skip=${skip}`); }
  fetchSubscription(id: string) { return this.request(`/subscriptions/${encodeURIComponent(id)}`); }
  cancelSubscription(id: string) { return this.request(`/subscriptions/${encodeURIComponent(id)}/cancel`, "POST", { cancel_at_cycle_end: 1 }); }
}
