import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";
import { BadRequestException, ForbiddenException } from "@nestjs/common";
import { SubscriptionService } from "./subscription.service";
import { RazorpayApi } from "./razorpay.api";

function fixture(overrides: { signature?: boolean; orderAmount?: number; paymentStatus?: string; updateCount?: number } = {}) {
  const calls: string[] = [];
  const payment = { id: "local-payment", status: "PENDING", gatewayOrderId: "order_abc", amountPaise: 9900 };
  const subscription = { id: "sub-local", customerId: "customer", billingMode: "ONE_TIME", status: "PENDING_PAYMENT", accessStartsAt: null, accessEndsAt: null, plan: { accessDurationDays: 60, categories: [{ categoryId: "category" }], exams: [] }, paymentTransactions: [payment] };
  const tx = {
    subscriptionPaymentTransaction: { updateMany: async () => ({ count: overrides.updateCount ?? 1 }), findUnique: async () => ({ status: "SUCCEEDED" }) },
    customerSubscription: { findUniqueOrThrow: async () => subscription, update: async (args: any) => { calls.push(`subscription:${args.data.status}`); return args.data; } },
    customerEntitlement: { createMany: async ({ data }: any) => { calls.push(`entitlements:${data.length}`); return { count: data.length }; } },
  };
  const prisma = { customerSubscription: { findFirst: async () => subscription }, $transaction: async (arg: any) => typeof arg === "function" ? arg(tx) : Promise.all(arg) };
  class Gateway extends RazorpayApi {
    verifyCheckout() { return overrides.signature ?? true; }
    async fetchOrder() { return { id: "order_abc", amount: overrides.orderAmount ?? 9900, currency: "INR", status: "paid" }; }
    async fetchPayment() { return { id: "pay_abc", order_id: "order_abc", amount: 9900, currency: "INR", status: overrides.paymentStatus ?? "captured" }; }
  }
  return { service: new SubscriptionService(prisma as any, new Gateway()), calls };
}

test("one-time checkout verification grants exactly one 60-day entitlement only after provider capture", async () => {
  const { service, calls } = fixture();
  const result = await service.verifyOneTimePayment("customer", "sub-local", { razorpay_order_id: "order_abc", razorpay_payment_id: "pay_abc", razorpay_signature: "f".repeat(64) });
  assert.deepEqual(result, { verified: true, paidAccessGranted: true });
  assert.deepEqual(calls, ["subscription:ACTIVE", "entitlements:1"]);
});

test("invalid checkout signatures and modified amount/currency/status never activate access", async () => {
  const input = { razorpay_order_id: "order_abc", razorpay_payment_id: "pay_abc", razorpay_signature: "f".repeat(64) };
  await assert.rejects(fixture({ signature: false }).service.verifyOneTimePayment("customer", "sub-local", input), ForbiddenException);
  await assert.rejects(fixture({ orderAmount: 9800 }).service.verifyOneTimePayment("customer", "sub-local", input), ForbiddenException);
  await assert.rejects(fixture({ paymentStatus: "authorized" }).service.verifyOneTimePayment("customer", "sub-local", input), ForbiddenException);
});

test("a concurrent repeated verification does not grant duplicate entitlements", async () => {
  const { service, calls } = fixture({ updateCount: 0 });
  const result = await service.verifyOneTimePayment("customer", "sub-local", { razorpay_order_id: "order_abc", razorpay_payment_id: "pay_abc", razorpay_signature: "f".repeat(64) });
  assert.deepEqual(result, { verified: true, paidAccessGranted: true });
  assert.deepEqual(calls, []);
});

test("a 60-day AutoPay renewal extends paid access, and cancellation keeps the current paid period", async () => {
  const oldEnd = new Date(Date.now() + 10 * 86_400_000); const sub: any = { id: "auto-sub", customerId: "customer", status: "ACTIVE", billingMode: "AUTO_RENEW", gatewaySubscriptionId: "provider-sub", cancelAtPeriodEnd: false, accessStartsAt: new Date(), accessEndsAt: oldEnd, amountPaise: 19900, plan: { categories: [{ categoryId: "category" }], exams: [] } };
  const seen = new Set<string>(); const calls: string[] = [];
  const tx: any = {
    customerSubscription: { findFirst: async () => sub, findUniqueOrThrow: async () => sub, update: async (arg: any) => { Object.assign(sub, arg.data); calls.push(`status:${arg.data.status ?? "unchanged"}`); return sub; } },
    billingConsent: { updateMany: async () => ({ count: 1 }) },
    subscriptionPaymentTransaction: { findUnique: async ({ where }: any) => seen.has(where.gatewayPaymentId) ? { id: "renewal-txn", status: "SUCCEEDED" } : null, create: async ({ data }: any) => { seen.add(data.gatewayPaymentId); calls.push("payment:captured"); return { id: "renewal-txn" }; }, update: async ({ data }: any) => data },
    customerEntitlement: { createMany: async ({ data }: any) => { calls.push(`entitlements:${data.length}`); return { count: data.length }; } },
  };
  const prisma: any = { customerSubscription: { findFirst: async () => sub }, $transaction: async (arg: any) => typeof arg === "function" ? arg(tx) : Promise.all(arg) };
  class Gateway extends RazorpayApi { async cancelSubscription() { calls.push("provider:cancel-at-cycle-end"); return {}; } }
  const service: any = new SubscriptionService(prisma, new Gateway());
  await service.cancel("customer", "auto-sub");
  assert.equal(sub.cancelAtPeriodEnd, true); assert.equal(sub.accessEndsAt, oldEnd); assert.ok(calls.includes("provider:cancel-at-cycle-end"));
  await service.recordRecurringCharge("auto-sub", "pay-renewal", 19900, 60);
  const expected = oldEnd.getTime() + 60 * 86_400_000;
  assert.equal(sub.status, "CANCELLED", "a late charge does not undo cancellation");
  assert.ok(Math.abs(sub.accessEndsAt.getTime() - expected) < 1000, "confirmed captured renewal extends the paid period by 60 days");
  const grantCount = calls.filter(value => value.startsWith("entitlements:")).length;
  await service.recordRecurringCharge("auto-sub", "pay-renewal", 19900, 60);
  assert.equal(calls.filter(value => value.startsWith("entitlements:")).length, grantCount, "duplicate provider payment does not grant again");
});

test("Razorpay recurring plan request uses the documented exact 60-day interval", async () => {
  class Gateway extends RazorpayApi { async request(path: string, method = "GET", body?: any): Promise<any> { assert.equal(path, "/plans"); assert.equal(method, "POST"); return body; } }
  const plan = await new Gateway().createPlan(19900, "MOP");
  assert.equal(plan.period, "daily"); assert.equal(plan.interval, 60); assert.equal(plan.item.amount, 19900); assert.equal(plan.item.currency, "INR");
});

test("completed duplicate webhook IDs are acknowledged without repeating processing", async () => {
  let providerTouched = false;
  const raw = Buffer.from('{"event":"payment.captured","payload":{"payment":{"entity":{"id":"pay","order_id":"order"}}}}');
  const prisma: any = { razorpayWebhookEvent: { create: async () => { const error: any = new Error("duplicate"); error.code = "P2002"; throw error; }, findUnique: async () => ({ processedAt: new Date(), outcome: "PROCESSED", payloadHash: createHash("sha256").update(raw).digest("hex") }) } };
  class Gateway extends RazorpayApi { verifyWebhook() { return true; } async fetchOrder() { providerTouched = true; return {}; } }
  const service = new SubscriptionService(prisma, new Gateway());
  const result = await service.acceptWebhook(raw, "signed", "event-duplicate");
  assert.deepEqual(result, { received: true, duplicate: true }); assert.equal(providerTouched, false);
});

test("refund requests use integer paise and cannot exceed the captured balance", async () => {
  let reserved = 0; const created: any[] = [];
  const payment = { id: "payment-row", status: "SUCCEEDED", gatewayPaymentId: "pay_verified", amountPaise: 10000, amountRefundedPaise: 0 };
  const tx: any = {
    $executeRaw: async () => 1,
    subscriptionPaymentTransaction: { findUnique: async () => payment },
    paymentRefund: { aggregate: async () => ({ _sum: { amountPaise: reserved } }), create: async ({ data }: any) => { reserved += data.amountPaise; created.push(data); return { id: "refund-row", ...data }; } },
    adminAuditLog: { create: async () => ({}) },
  };
  const prisma: any = { $transaction: async (callback: any) => callback(tx) };
  const service = new SubscriptionService(prisma, new RazorpayApi()); const admin: any = { id: "admin" };
  await service.requestRefund(payment.id, 6000, "Customer request", admin);
  await service.requestRefund(payment.id, 4000, "Remaining balance", admin);
  await assert.rejects(service.requestRefund(payment.id, 1, "Over refund", admin), BadRequestException);
  assert.equal(created.length, 2); assert.equal(created.reduce((sum, row) => sum + row.amountPaise, 0), 10000);
});

test("refund submission remains processing until provider status is fetched as processed", async () => {
  const pendingRefund = { id: "local-refund", amountPaise: 5000, receipt: "stable-receipt", paymentTransactionId: "payment-row", status: "REQUESTED", requestedById: "requester", paymentTransaction: { id: "payment-row", subscriptionId: "sub-row", status: "SUCCEEDED", gatewayPaymentId: "pay_verified", amountPaise: 10000, amountRefundedPaise: 0, subscription: { customerId: "customer", plan: { package: { name: "Test" } } } } };
  let providerStatus = "pending"; let savedStatus = "REQUESTED";
  const tx: any = {
    paymentRefund: { findUnique: async () => pendingRefund, findUniqueOrThrow: async () => ({ ...pendingRefund, status: savedStatus }), aggregate: async () => ({ _sum: { amountPaise: 0 } }), updateMany: async () => { savedStatus = "PROCESSING"; return { count: 1 }; }, update: async ({ data }: any) => { savedStatus = data.status ?? savedStatus; return { ...pendingRefund, ...data }; } },
    subscriptionPaymentTransaction: { findUniqueOrThrow: async () => pendingRefund.paymentTransaction, update: async ({ data }: any) => ({ ...pendingRefund.paymentTransaction, ...data }) }, adminAuditLog: { create: async () => ({}) },
  };
  const prisma: any = { $transaction: async (callback: any) => callback(tx), paymentRefund: { findUnique: async () => ({ ...pendingRefund, status: savedStatus }), update: async ({ data }: any) => { savedStatus = data.status ?? savedStatus; return { ...pendingRefund, ...data, status: savedStatus }; } }, adminAuditLog: { create: async () => ({}) } };
  class Gateway extends RazorpayApi { async fetchPaymentRefunds() { return { items: [] }; } async createRefund() { return { id: "rfnd_provider", payment_id: "pay_verified", amount: 5000, currency: "INR", status: providerStatus, receipt: "stable-receipt" }; } async fetchRefund() { return { id: "rfnd_provider", payment_id: "pay_verified", amount: 5000, currency: "INR", status: providerStatus, receipt: "stable-receipt" }; } }
  const service = new SubscriptionService(prisma, new Gateway());
  const requestedBy: any = { id: "requester" }; const approver: any = { id: "approver" };
  await assert.rejects(service.approveRefund(pendingRefund.id, requestedBy), ForbiddenException);
  const submitted = await service.approveRefund(pendingRefund.id, approver);
  assert.equal(submitted.status, "PROCESSING"); assert.equal(submitted.providerStatus, "pending"); assert.equal(savedStatus, "PROCESSING");
  providerStatus = "processed";
  await service.retryRefund(pendingRefund.id, approver);
  assert.equal(savedStatus, "PROCESSED");
});
