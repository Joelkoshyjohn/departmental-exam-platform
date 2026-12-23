import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import { createHash } from "node:crypto";
import { CustomerEntitlementSource, CustomerEntitlementStatus, CustomerSubscriptionStatus, Prisma, SubscriptionBillingMode } from "../generated/prisma/client";
import { AuthenticatedUser } from "../auth/auth.types";
import { PrismaService } from "../prisma/prisma.service";
import { CreatePackageDto, CreatePlanVersionDto, EntitlementOverrideDto, PurchaseIntentDto } from "./subscription.dto";
import { RazorpayApi } from "./razorpay.api";

const planInclude = { package: { include: { categories: { include: { category: { select: { id: true, code: true, name: true } } } } } }, categories: { include: { category: { select: { id: true, code: true, name: true } } } }, exams: { include: { exam: { select: { id: true, code: true, name: true, categoryId: true } } } }, billingMethods: true } as const;

@Injectable()
export class SubscriptionService {
  constructor(private readonly prisma: PrismaService, private readonly razorpay: RazorpayApi) {}

  async plans() {
    const now = new Date();
    const globalMethods = await this.prisma.billingMethodConfiguration.findMany({ where: { isEnabled: true }, select: { mode: true } });
    const enabledModes = new Set(globalMethods.map(row => row.mode));
    const plans = await this.prisma.subscriptionPlan.findMany({ where: { isCurrent: true, package: { isActive: true, archivedAt: null } }, orderBy: { package: { name: "asc" } }, include: planInclude });
    return plans.map(plan => ({
      id: plan.id, version: plan.version, package: { id: plan.package.id, code: plan.package.code, name: plan.package.name, description: plan.package.description },
      regularPricePaise: plan.regularPricePaise,
      offerPricePaise: offerActive(plan.promoStartsAt, plan.promoEndsAt, now) ? plan.offerPricePaise : plan.regularPricePaise,
      offerAvailable: offerActive(plan.promoStartsAt, plan.promoEndsAt, now) && plan.offerPricePaise < plan.regularPricePaise,
      accessDurationDays: plan.accessDurationDays, trialAvailable: plan.trialEnabled, trialDurationHours: plan.trialDurationHours,
      billingMethods: plan.billingMethods.filter(method => method.isEnabled && enabledModes.has(method.mode)).map(method => method.mode),
      categories: plan.categories.map(row => row.category), exams: plan.exams.map(row => row.exam),
    }));
  }

  async activateTrial(customer: AuthenticatedUser, packageId: string) {
    if (!customer.emailVerifiedAt) throw new ForbiddenException("Verified email is required to start a trial");
    const identity = await this.prisma.verifiedMobileIdentity.findUnique({ where: { userId: customer.id }, select: { phoneHash: true } });
    if (!identity) throw new ForbiddenException("Verified mobile identity is required to start a trial");
    const plan = await this.prisma.subscriptionPlan.findFirst({ where: { packageId, isCurrent: true, trialEnabled: true, package: { isActive: true, archivedAt: null } }, include: { categories: true, exams: true, package: true } });
    if (!plan) throw new NotFoundException("Trial is not available for this package");
    const now = new Date(); const expiresAt = new Date(now.getTime() + plan.trialDurationHours * 3_600_000);
    const emailIdentityHash = createHash("sha256").update(customer.email.trim().toLowerCase()).digest("hex");
    try {
      return await this.prisma.$transaction(async tx => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${customer.id}))`;
        if (await tx.subscriptionTrial.findUnique({ where: { customerId: customer.id }, select: { id: true } })) throw new ConflictException("A trial has already been activated");
        const trial = await tx.subscriptionTrial.create({ data: { customerId: customer.id, packageId, planId: plan.id, emailIdentityHash, mobileIdentityHash: identity.phoneHash, startedAt: now, expiresAt }, select: { id: true, packageId: true, startedAt: true, expiresAt: true } });
        const targets = [
          ...plan.categories.map(row => ({ customerId: customer.id, categoryId: row.categoryId, source: CustomerEntitlementSource.TRIAL, trialId: trial.id, startsAt: now, endsAt: expiresAt })),
          ...plan.exams.map(row => ({ customerId: customer.id, examId: row.examId, source: CustomerEntitlementSource.TRIAL, trialId: trial.id, startsAt: now, endsAt: expiresAt })),
        ];
        if (!targets.length) throw new ConflictException("Package has no configured examinations");
        await tx.customerEntitlement.createMany({ data: targets });
        return { ...trial, status: CustomerEntitlementStatus.ACTIVE, entitlementsCreated: targets.length };
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    } catch (error) {
      if (uniqueConflict(error)) throw new ConflictException("This email or mobile identity has already used a trial");
      throw error;
    }
  }

  async createPurchaseIntent(customer: AuthenticatedUser, dto: PurchaseIntentDto, clientIp: string) {
    if (!this.razorpay.configured()) throw new BadRequestException("Razorpay TEST mode is not configured");
    if (dto.billingMode === SubscriptionBillingMode.AUTO_RENEW && !this.razorpay.webhookConfigured()) throw new BadRequestException("Razorpay AutoPay webhook is not configured");
    const setting = await this.prisma.billingMethodConfiguration.findUnique({ where: { mode: dto.billingMode } });
    if (setting?.isEnabled !== true) throw new ForbiddenException("This payment method is currently unavailable");
    const plan = await this.prisma.subscriptionPlan.findFirst({ where: { id: dto.planId, isCurrent: true, package: { isActive: true, archivedAt: null }, billingMethods: { some: { mode: dto.billingMode, isEnabled: true } } }, include: { package: true } });
    if (!plan) throw new NotFoundException("Subscription plan or billing method is not available");
    if (dto.billingMode === SubscriptionBillingMode.AUTO_RENEW && (!dto.autoRenewConsent || !dto.termsVersion?.trim())) throw new BadRequestException("Auto-renewal requires explicit consent and a terms version");
    const now = new Date();
    const amountPaise = offerActive(plan.promoStartsAt, plan.promoEndsAt, now) ? plan.offerPricePaise : plan.regularPricePaise;
    const intent = await this.prisma.$transaction(async tx => {
      const duplicate = await tx.customerSubscription.findFirst({ where: { customerId: customer.id, status: { in: [CustomerSubscriptionStatus.PENDING_PAYMENT, CustomerSubscriptionStatus.ACTIVE] }, plan: { packageId: plan.packageId } }, select: { id: true } });
      if (duplicate) throw new ConflictException("A pending or active subscription already exists for this package");
      const subscription = await tx.customerSubscription.create({ data: { customerId: customer.id, planId: plan.id, billingMode: dto.billingMode, status: CustomerSubscriptionStatus.PENDING_PAYMENT, amountPaise }, select: { id: true, status: true, billingMode: true, amountPaise: true, planId: true, createdAt: true } });
      const payment = await tx.subscriptionPaymentTransaction.create({ data: { subscriptionId: subscription.id, mode: dto.billingMode, amountPaise, status: "CREATED" }, select: { id: true, status: true, mode: true, amountPaise: true } });
      if (dto.billingMode === SubscriptionBillingMode.AUTO_RENEW) {
        await tx.billingConsent.create({ data: { customerId: customer.id, subscriptionId: subscription.id, mode: dto.billingMode, termsVersion: dto.termsVersion!.trim(), consentTextHash: createHash("sha256").update(`AUTO_RENEW:${dto.termsVersion}`).digest("hex"), sourceIpHash: createHash("sha256").update(clientIp).digest("hex") } });
      }
      return { subscription, payment, planName: plan.package.name };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable }).catch(error => { if (transactionConflict(error)) throw new ConflictException("A subscription purchase already changed concurrently"); throw error; });
    try {
      if (dto.billingMode === SubscriptionBillingMode.ONE_TIME) {
        const order = await this.razorpay.createOrder(intent.payment.amountPaise, intent.subscription.id);
        await this.prisma.subscriptionPaymentTransaction.update({ where: { id: intent.payment.id }, data: { gateway: "razorpay", gatewayOrderId: order.id, gatewayRef: order.id, status: "PENDING" } });
        return { subscription: intent.subscription, payment: { ...intent.payment, status: "PENDING", gatewayOrderId: order.id }, checkout: { provider: "razorpay", keyId: this.razorpay.keyId(), orderId: order.id, amount: intent.payment.amountPaise, currency: "INR", name: "Departmental Exam Preparation Platform" }, paidAccessGranted: false };
      }
      const plan = await this.razorpay.createPlan(intent.payment.amountPaise, intent.planName);
      const remote = await this.razorpay.createSubscription(plan.id, intent.subscription.id);
      await this.prisma.$transaction([
        this.prisma.customerSubscription.update({ where: { id: intent.subscription.id }, data: { gatewayPlanId: plan.id, gatewaySubscriptionId: remote.id } }),
        this.prisma.subscriptionPaymentTransaction.update({ where: { id: intent.payment.id }, data: { gateway: "razorpay", gatewayRef: remote.id, status: "PENDING" } }),
      ]);
      return { subscription: intent.subscription, payment: { ...intent.payment, status: "PENDING" }, checkout: { provider: "razorpay", keyId: this.razorpay.keyId(), subscriptionId: remote.id, name: "Departmental Exam Preparation Platform" }, recurringInterval: { period: "daily", interval: 60 }, paidAccessGranted: false };
    } catch (error) {
      await this.prisma.$transaction([this.prisma.subscriptionPaymentTransaction.updateMany({ where: { id: intent.payment.id, status: { in: ["CREATED", "PENDING"] } }, data: { status: "FAILED", failureCode: "PROVIDER_UNAVAILABLE" } }), this.prisma.customerSubscription.updateMany({ where: { id: intent.subscription.id, status: "PENDING_PAYMENT" }, data: { status: "PAYMENT_FAILED" } })]);
      throw error;
    }
  }

  async verifyOneTimePayment(customerId: string, subscriptionId: string, payload: { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string }) {
    const subscription = await this.prisma.customerSubscription.findFirst({ where: { id: subscriptionId, customerId, billingMode: SubscriptionBillingMode.ONE_TIME }, include: { paymentTransactions: { orderBy: { createdAt: "desc" }, take: 1 }, plan: { include: { categories: true, exams: true } } } });
    const payment = subscription?.paymentTransactions[0];
    if (!subscription || !payment || !payment.gatewayOrderId || payment.gatewayOrderId !== payload.razorpay_order_id) throw new NotFoundException("Payment not found");
    if (payment.status === "SUCCEEDED") return { verified: true, paidAccessGranted: true };
    if (!this.razorpay.verifyCheckout(payment.gatewayOrderId, payload.razorpay_payment_id, payload.razorpay_signature)) throw new ForbiddenException("Payment verification failed");
    const [order, providerPayment] = await Promise.all([this.razorpay.fetchOrder(payment.gatewayOrderId), this.razorpay.fetchPayment(payload.razorpay_payment_id)]);
    if (order.id !== payment.gatewayOrderId || order.amount !== payment.amountPaise || order.currency !== "INR" || order.status !== "paid" || providerPayment.order_id !== payment.gatewayOrderId || providerPayment.amount !== payment.amountPaise || providerPayment.currency !== "INR" || providerPayment.status !== "captured") throw new ForbiddenException("Payment verification failed");
    await this.activateCapturedPayment(subscription.id, payment.id, providerPayment.id, payment.amountPaise);
    return { verified: true, paidAccessGranted: true };
  }

  async billingConfiguration() { return this.prisma.billingMethodConfiguration.findMany({ orderBy: { mode: "asc" } }); }

  async setBillingConfiguration(mode: SubscriptionBillingMode, isEnabled: boolean, actor: AuthenticatedUser) {
    if (isEnabled && !this.razorpay.configured()) throw new BadRequestException("Configure Razorpay TEST credentials before enabling payment methods");
    if (isEnabled && mode === SubscriptionBillingMode.AUTO_RENEW && !this.razorpay.webhookConfigured()) throw new BadRequestException("Configure the Razorpay webhook secret before enabling AutoPay");
    return this.prisma.$transaction(async tx => {
      const config = await tx.billingMethodConfiguration.upsert({ where: { mode }, create: { mode, isEnabled, updatedById: actor.id }, update: { isEnabled, updatedById: actor.id } });
      await tx.adminAuditLog.create({ data: { actorUserId: actor.id, targetType: "billing_method_configuration", targetRecordId: mode, action: "billing.method.configuration.changed", metadata: { mode, isEnabled, provider: "razorpay_test" } } });
      return config;
    });
  }

  async acceptWebhook(raw: Buffer, signature: string, eventId: string) {
    if (!raw || !this.razorpay.verifyWebhook(raw, signature)) throw new ForbiddenException("Invalid webhook signature");
    const body = JSON.parse(raw.toString("utf8")) as any;
    const eventType = String(body.event ?? "").slice(0, 120);
    const paymentEntity = body.payload?.payment?.entity ?? {};
    const subscriptionEntity = body.payload?.subscription?.entity ?? {};
    const entity = Object.keys(paymentEntity).length ? paymentEntity : subscriptionEntity;
    const digest = createHash("sha256").update(raw).digest("hex");
    try { await this.prisma.razorpayWebhookEvent.create({ data: { eventId, eventType, payloadHash: digest, providerOrderId: paymentEntity.order_id ?? null, providerPaymentId: paymentEntity.id ?? (entity.entity === "payment" ? entity.id : null), providerSubscriptionId: subscriptionEntity.id ?? paymentEntity.subscription_id ?? (entity.entity === "subscription" ? entity.id : null) } }); }
    catch (error) {
      if (!uniqueConflict(error)) throw error;
      const previous = await this.prisma.razorpayWebhookEvent.findUnique({ where: { eventId } });
      if (previous?.processedAt || previous?.outcome === "PROCESSED") return { received: true, duplicate: true };
      if (!previous || previous.payloadHash !== digest) throw new ForbiddenException("Invalid webhook event replay");
    }
    try {
      if (eventType === "payment.captured" || eventType === "order.paid") {
        const paymentId = body.payload?.payment?.entity?.id;
        const gatewayOrderId = body.payload?.payment?.entity?.order_id;
        if (paymentId && gatewayOrderId) {
          const local = await this.prisma.subscriptionPaymentTransaction.findUnique({ where: { gatewayOrderId }, include: { subscription: true } });
          if (local && local.mode === SubscriptionBillingMode.ONE_TIME) {
            const [order, providerPayment] = await Promise.all([this.razorpay.fetchOrder(gatewayOrderId), this.razorpay.fetchPayment(paymentId)]);
            if (order.status === "paid" && order.amount === local.amountPaise && order.currency === "INR" && providerPayment.order_id === gatewayOrderId && providerPayment.status === "captured" && providerPayment.amount === local.amountPaise && providerPayment.currency === "INR") await this.activateCapturedPayment(local.subscriptionId, local.id, providerPayment.id, local.amountPaise);
          }
        }
      } else if (eventType === "subscription.charged") {
        const remoteId = body.payload?.subscription?.entity?.id;
        const providerPaymentId = body.payload?.payment?.entity?.id;
        if (remoteId && providerPaymentId) {
          const localSub = await this.prisma.customerSubscription.findUnique({ where: { gatewaySubscriptionId: remoteId }, include: { plan: true } });
          const providerSub = await this.razorpay.fetchSubscription(remoteId); const providerPayment = await this.razorpay.fetchPayment(providerPaymentId);
          if (localSub && providerSub.id === remoteId && providerPayment.status === "captured" && providerPayment.currency === "INR" && providerPayment.amount === localSub.amountPaise) await this.recordRecurringCharge(localSub.id, providerPayment.id, providerPayment.amount, localSub.plan.accessDurationDays);
        }
      } else if (eventType === "subscription.cancelled") {
        const remoteId = body.payload?.subscription?.entity?.id;
        if (remoteId) await this.prisma.customerSubscription.updateMany({ where: { gatewaySubscriptionId: remoteId, status: { in: ["ACTIVE", "PENDING_PAYMENT"] } }, data: { status: "CANCELLED", cancelledAt: new Date() } });
      } else if (eventType === "payment.failed") {
        const gatewayPaymentId = body.payload?.payment?.entity?.id;
        const gatewayOrderId = body.payload?.payment?.entity?.order_id;
        const remoteSubscriptionId = body.payload?.payment?.entity?.subscription_id;
        if (gatewayOrderId) await this.prisma.$transaction([this.prisma.subscriptionPaymentTransaction.updateMany({ where: { gatewayOrderId, status: { in: ["CREATED", "PENDING"] } }, data: { status: "FAILED", gatewayPaymentId, failureCode: "PAYMENT_FAILED" } }), this.prisma.customerSubscription.updateMany({ where: { paymentTransactions: { some: { gatewayOrderId } }, status: "PENDING_PAYMENT" }, data: { status: "PAYMENT_FAILED" } })]);
        if (remoteSubscriptionId) await this.prisma.$transaction(async tx => {
          const sub = await tx.customerSubscription.findUnique({ where: { gatewaySubscriptionId: remoteSubscriptionId } });
          if (!sub) return;
          await tx.subscriptionPaymentTransaction.createMany({ data: [{ subscriptionId: sub.id, mode: SubscriptionBillingMode.AUTO_RENEW, status: "FAILED", amountPaise: sub.amountPaise, gateway: "razorpay", gatewayRef: `failed:${eventId}`, gatewayPaymentId: gatewayPaymentId ?? null, failureCode: "PAYMENT_FAILED" }], skipDuplicates: true });
          if (!sub.accessEndsAt || sub.accessEndsAt <= new Date()) await tx.customerSubscription.update({ where: { id: sub.id }, data: { status: "PAYMENT_FAILED" } });
        });
      } else if (eventType === "refund.processed") {
        const refundId = body.payload?.refund?.entity?.id;
        if (refundId) {
          const refund = await this.razorpay.fetchRefund(refundId);
          if (refund.status === "processed" && refund.payment_id) await this.prisma.$transaction(async tx => {
            const payment = await tx.subscriptionPaymentTransaction.findUnique({ where: { gatewayPaymentId: refund.payment_id } });
            // Partial refund ledger and pro-rated entitlement rules are reserved for Stage 7C.
            if (!payment || refund.amount !== payment.amountPaise) return;
            await tx.subscriptionPaymentTransaction.update({ where: { id: payment.id }, data: { status: "REFUNDED", refundedAt: new Date() } });
            await tx.customerEntitlement.updateMany({ where: { paymentTransactionId: payment.id, status: "ACTIVE" }, data: { status: "REVOKED", revokedAt: new Date() } });
          });
        }
      }
      await this.prisma.razorpayWebhookEvent.update({ where: { eventId }, data: { processedAt: new Date(), outcome: "PROCESSED" } });
      return { received: true };
    } catch { await this.prisma.razorpayWebhookEvent.update({ where: { eventId }, data: { outcome: "RETRYABLE_FAILURE" } }); throw new ConflictException("Webhook could not be processed"); }
  }

  private async activateCapturedPayment(subscriptionId: string, paymentId: string, gatewayPaymentId: string, amountPaise: number) {
    return this.prisma.$transaction(async tx => {
      // Provider-confirmed capture can arrive after an earlier failure event; it is authoritative unless the payment was refunded.
      const updated = await tx.subscriptionPaymentTransaction.updateMany({ where: { id: paymentId, status: { in: ["CREATED", "PENDING", "FAILED", "CANCELLED"] }, amountPaise }, data: { status: "SUCCEEDED", gatewayPaymentId, gatewayRef: gatewayPaymentId, capturedAt: new Date(), verifiedAt: new Date(), failureCode: null } });
      if (!updated.count) { const existing = await tx.subscriptionPaymentTransaction.findUnique({ where: { id: paymentId } }); if (existing?.status === "SUCCEEDED") return; throw new ConflictException("Payment state changed concurrently"); }
      const sub = await tx.customerSubscription.findUniqueOrThrow({ where: { id: subscriptionId }, include: { plan: { include: { categories: true, exams: true } } } });
      const now = new Date(); const startsAt = sub.accessEndsAt && sub.accessEndsAt > now ? sub.accessEndsAt : now; const endsAt = new Date(startsAt.getTime() + sub.plan.accessDurationDays * 86_400_000);
      await tx.customerSubscription.update({ where: { id: subscriptionId }, data: { status: "ACTIVE", accessStartsAt: sub.accessStartsAt ?? startsAt, accessEndsAt: endsAt, renewalAt: sub.billingMode === SubscriptionBillingMode.AUTO_RENEW ? endsAt : null } });
      const targets = [...sub.plan.categories.map(row => ({ customerId: sub.customerId, categoryId: row.categoryId, source: CustomerEntitlementSource.SUBSCRIPTION, subscriptionId: sub.id, paymentTransactionId: paymentId, startsAt, endsAt })), ...sub.plan.exams.map(row => ({ customerId: sub.customerId, examId: row.examId, source: CustomerEntitlementSource.SUBSCRIPTION, subscriptionId: sub.id, paymentTransactionId: paymentId, startsAt, endsAt }))];
      await tx.customerEntitlement.createMany({ data: targets });
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  }

  private async recordRecurringCharge(subscriptionId: string, gatewayPaymentId: string, amountPaise: number, durationDays: number) {
    return this.prisma.$transaction(async tx => {
      const sub = await tx.customerSubscription.findUniqueOrThrow({ where: { id: subscriptionId }, include: { plan: { include: { categories: true, exams: true } } } });
      const previous = await tx.subscriptionPaymentTransaction.findUnique({ where: { gatewayPaymentId } });
      if (previous?.status === "SUCCEEDED" || previous?.status === "REFUNDED") return;
      const now = new Date(); const startsAt = sub.accessEndsAt && sub.accessEndsAt > now ? sub.accessEndsAt : now; const endsAt = new Date(startsAt.getTime() + durationDays * 86_400_000);
      const payment = previous ? await tx.subscriptionPaymentTransaction.update({ where: { id: previous.id }, data: { status: "SUCCEEDED", amountPaise, gateway: "razorpay", gatewayRef: gatewayPaymentId, gatewayPaymentId, capturedAt: now, verifiedAt: now, failureCode: null } }) : await tx.subscriptionPaymentTransaction.create({ data: { subscriptionId, mode: SubscriptionBillingMode.AUTO_RENEW, status: "SUCCEEDED", amountPaise, gateway: "razorpay", gatewayRef: gatewayPaymentId, gatewayPaymentId, capturedAt: now, verifiedAt: now } });
      await tx.customerSubscription.update({ where: { id: subscriptionId }, data: { status: sub.status === "CANCELLED" || sub.cancelAtPeriodEnd ? "CANCELLED" : "ACTIVE", accessStartsAt: sub.accessStartsAt ?? startsAt, accessEndsAt: endsAt, renewalAt: endsAt } });
      await tx.customerEntitlement.createMany({ data: [...sub.plan.categories.map(row => ({ customerId: sub.customerId, categoryId: row.categoryId, source: CustomerEntitlementSource.SUBSCRIPTION, subscriptionId, paymentTransactionId: payment.id, startsAt, endsAt })), ...sub.plan.exams.map(row => ({ customerId: sub.customerId, examId: row.examId, source: CustomerEntitlementSource.SUBSCRIPTION, subscriptionId, paymentTransactionId: payment.id, startsAt, endsAt }))] });
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  }

  async cancel(customerId: string, id: string) {
    const current = await this.prisma.customerSubscription.findFirst({ where: { id, customerId } });
    if (!current) throw new NotFoundException("Subscription not found");
    if (current.billingMode === SubscriptionBillingMode.AUTO_RENEW && current.gatewaySubscriptionId && current.status === CustomerSubscriptionStatus.ACTIVE) await this.razorpay.cancelSubscription(current.gatewaySubscriptionId);
    return this.prisma.$transaction(async tx => {
      const subscription = await tx.customerSubscription.findFirst({ where: { id, customerId } });
      if (!subscription) throw new NotFoundException("Subscription not found");
      if (subscription.status === CustomerSubscriptionStatus.PENDING_PAYMENT) {
        await tx.customerSubscription.update({ where: { id }, data: { status: CustomerSubscriptionStatus.CANCELLED, cancelledAt: new Date() } });
        await tx.subscriptionPaymentTransaction.updateMany({ where: { subscriptionId: id, status: { in: ["CREATED", "PENDING"] } }, data: { status: "CANCELLED" } });
        await tx.billingConsent.updateMany({ where: { subscriptionId: id, revokedAt: null }, data: { revokedAt: new Date() } });
      } else if (subscription.status === CustomerSubscriptionStatus.ACTIVE && subscription.billingMode === SubscriptionBillingMode.AUTO_RENEW) {
        await tx.customerSubscription.update({ where: { id }, data: { cancelAtPeriodEnd: true, cancelledAt: new Date() } });
        await tx.billingConsent.updateMany({ where: { subscriptionId: id, revokedAt: null }, data: { revokedAt: new Date() } });
      } else if (subscription.status !== CustomerSubscriptionStatus.CANCELLED) throw new ConflictException("This subscription cannot be cancelled");
      return { id, cancelled: true, accessEndsAt: subscription.accessEndsAt };
    });
  }

  async mine(customerId: string) {
    const now = new Date();
    const [subscriptions, entitlements, trial, mobileIdentity] = await Promise.all([
      this.prisma.customerSubscription.findMany({ where: { customerId }, orderBy: { createdAt: "desc" }, include: { plan: { include: { package: true } }, paymentTransactions: { orderBy: { createdAt: "desc" }, take: 5 } } }),
      this.prisma.customerEntitlement.findMany({ where: { customerId, status: CustomerEntitlementStatus.ACTIVE, startsAt: { lte: now }, endsAt: { gt: now }, revokedAt: null }, include: { exam: { select: { id: true, code: true, name: true } }, category: { select: { id: true, code: true, name: true } } } }),
      this.prisma.subscriptionTrial.findUnique({ where: { customerId }, select: { id: true, package: { select: { name: true, code: true } }, startedAt: true, expiresAt: true, status: true } }),
      this.prisma.verifiedMobileIdentity.findUnique({ where: { userId: customerId }, select: { verifiedAt: true } }),
    ]);
    return { subscriptions, entitlements, trial, mobileVerifiedAt: mobileIdentity?.verifiedAt ?? null };
  }

  async createPackage(dto: CreatePackageDto, actor: AuthenticatedUser) {
    await this.validatePlan(dto);
    try {
      return await this.prisma.$transaction(async tx => {
        const pkg = await tx.subscriptionPackage.create({ data: { code: dto.code, name: dto.name.trim(), description: dto.description?.trim() || null, categories: { create: dto.categoryIds.map(categoryId => ({ categoryId })) } } });
        const plan = await this.createPlanVersion(tx, pkg.id, dto, actor.id, 1);
        await tx.adminAuditLog.create({ data: { actorUserId: actor.id, targetType: "subscription_package", targetRecordId: pkg.id, action: "subscription.package.created", metadata: { packageCode: pkg.code, planVersion: 1 } } });
        return tx.subscriptionPlan.findUniqueOrThrow({ where: { id: plan.id }, include: planInclude });
      });
    } catch (error) { if (uniqueConflict(error)) throw new ConflictException("Package code already exists"); throw error; }
  }

  async createPlanRevision(packageId: string, dto: CreatePlanVersionDto, actor: AuthenticatedUser) {
    await this.validatePlan(dto);
    const pkg = await this.prisma.subscriptionPackage.findFirst({ where: { id: packageId, archivedAt: null } });
    if (!pkg) throw new NotFoundException("Package not found");
    try {
      return await this.prisma.$transaction(async tx => {
        const current = await tx.subscriptionPlan.findFirst({ where: { packageId, isCurrent: true }, orderBy: { version: "desc" } });
        const version = (current?.version ?? 0) + 1;
        if (current) await tx.subscriptionPlan.update({ where: { id: current.id }, data: { isCurrent: false } });
        await tx.subscriptionPackage.update({ where: { id: packageId }, data: { ...(dto.name ? { name: dto.name.trim() } : {}), description: dto.description?.trim() || null, categories: { deleteMany: {}, create: dto.categoryIds.map(categoryId => ({ categoryId })) } } });
        const plan = await this.createPlanVersion(tx, packageId, dto, actor.id, version);
        await tx.adminAuditLog.create({ data: { actorUserId: actor.id, targetType: "subscription_plan", targetRecordId: plan.id, action: "subscription.plan.version.created", metadata: { packageId, planVersion: version } } });
        return tx.subscriptionPlan.findUniqueOrThrow({ where: { id: plan.id }, include: planInclude });
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    } catch (error) { if (uniqueConflict(error) || transactionConflict(error)) throw new ConflictException("Package plan changed concurrently"); throw error; }
  }

  async adminPackages(page: number, pageSize: number, search?: string, includeArchived = false) {
    const where = { ...(includeArchived ? {} : { isActive: true, archivedAt: null }), ...(search ? { OR: [{ name: { contains: search, mode: "insensitive" as const } }, { code: { contains: search, mode: "insensitive" as const } }] } : {}) };
    const [items, total] = await this.prisma.$transaction([this.prisma.subscriptionPackage.findMany({ where, orderBy: { name: "asc" }, skip: (page - 1) * pageSize, take: pageSize, include: { plans: { orderBy: { version: "desc" }, include: planInclude } } }), this.prisma.subscriptionPackage.count({ where })]);
    return { items, total, page, pageSize };
  }

  async overrideEntitlement(dto: EntitlementOverrideDto, actor: AuthenticatedUser) {
    if ((!dto.customerId && !dto.customerEmail) || (dto.customerId && dto.customerEmail)) throw new BadRequestException("Provide exactly one customer identifier");
    if ((!dto.examId && !dto.categoryId) || (dto.examId && dto.categoryId)) throw new BadRequestException("Provide exactly one examination or category scope");
    const customer = dto.customerId ? await this.prisma.user.findUnique({ where: { id: dto.customerId }, select: { id: true } }) : await this.prisma.user.findUnique({ where: { email: dto.customerEmail!.trim().toLowerCase() }, select: { id: true } });
    if (!customer) throw new NotFoundException("Customer not found");
    if (dto.examId && !(await this.prisma.exam.findFirst({ where: { id: dto.examId, archivedAt: null }, select: { id: true } }))) throw new NotFoundException("Examination not found");
    if (dto.categoryId && !(await this.prisma.examCategory.findFirst({ where: { id: dto.categoryId, isActive: true, archivedAt: null }, select: { id: true } }))) throw new NotFoundException("Examination category not found");
    const startsAt = new Date(); const endsAt = new Date(startsAt.getTime() + dto.durationDays * 86_400_000);
    return this.prisma.$transaction(async tx => {
      const entitlement = await tx.customerEntitlement.create({ data: { customerId: customer.id, ...(dto.examId ? { examId: dto.examId } : { categoryId: dto.categoryId }), source: CustomerEntitlementSource.ADMIN_OVERRIDE, status: CustomerEntitlementStatus.ACTIVE, startsAt, endsAt, createdById: actor.id } });
      await tx.adminAuditLog.create({ data: { actorUserId: actor.id, targetUserId: customer.id, targetType: "customer_entitlement", targetRecordId: entitlement.id, action: "subscription.entitlement.override.created", metadata: { reason: dto.reason.trim(), durationDays: dto.durationDays } } });
      return entitlement;
    });
  }

  async adminPayments(page: number, pageSize: number) {
    const [items, total] = await this.prisma.$transaction([this.prisma.subscriptionPaymentTransaction.findMany({ orderBy: { createdAt: "desc" }, skip: (page - 1) * pageSize, take: pageSize, include: { subscription: { select: { id: true, customerId: true, planId: true, billingMode: true, status: true, amountPaise: true } } } }), this.prisma.subscriptionPaymentTransaction.count()]);
    return { items, total, page, pageSize };
  }

  private async validatePlan(dto: CreatePackageDto | CreatePlanVersionDto) {
    if (dto.offerPricePaise > dto.regularPricePaise) throw new BadRequestException("Offer price cannot exceed regular price");
    if (dto.promoStartsAt && dto.promoEndsAt && new Date(dto.promoStartsAt) >= new Date(dto.promoEndsAt)) throw new BadRequestException("Promotion end must be after its start");
    const categories = await this.prisma.examCategory.count({ where: { id: { in: dto.categoryIds }, isActive: true, archivedAt: null } });
    if (categories !== new Set(dto.categoryIds).size) throw new BadRequestException("Package contains an unavailable or duplicate category");
    const examIds = dto.examIds ?? [];
    if (examIds.length && await this.prisma.exam.count({ where: { id: { in: examIds }, archivedAt: null } }) !== new Set(examIds).size) throw new BadRequestException("Package contains an unavailable or duplicate examination");
    if (new Set(dto.billingMethods).size !== dto.billingMethods.length) throw new BadRequestException("Billing methods must be unique");
  }

  private async createPlanVersion(tx: Prisma.TransactionClient, packageId: string, dto: CreatePackageDto | CreatePlanVersionDto, actorId: string, version: number) {
    return tx.subscriptionPlan.create({ data: {
      packageId, version, regularPricePaise: dto.regularPricePaise, offerPricePaise: dto.offerPricePaise, accessDurationDays: dto.accessDurationDays,
      trialDurationHours: dto.trialDurationHours, trialEnabled: dto.trialEnabled, promoStartsAt: dto.promoStartsAt ? new Date(dto.promoStartsAt) : null, promoEndsAt: dto.promoEndsAt ? new Date(dto.promoEndsAt) : null, createdById: actorId,
      categories: { create: dto.categoryIds.map(categoryId => ({ categoryId })) }, exams: { create: (dto.examIds ?? []).map(examId => ({ examId })) }, billingMethods: { create: dto.billingMethods.map(mode => ({ mode, isEnabled: true })) },
    }, select: { id: true } });
  }
}

function offerActive(start: Date | null, end: Date | null, now: Date) { return (!start || start <= now) && (!end || end > now); }
function uniqueConflict(error: unknown) { return typeof error === "object" && error !== null && "code" in error && error.code === "P2002"; }
function transactionConflict(error: unknown) { return typeof error === "object" && error !== null && "code" in error && error.code === "P2034"; }
