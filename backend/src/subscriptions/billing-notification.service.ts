import { Injectable, OnModuleDestroy, OnModuleInit } from "@nestjs/common";
import { BillingNotificationStatus, BillingNotificationType } from "../generated/prisma/client";
import { EmailService } from "../auth/email.service";
import { PrismaService } from "../prisma/prisma.service";

@Injectable()
export class BillingNotificationService implements OnModuleInit, OnModuleDestroy {
  private timer?: NodeJS.Timeout;
  private running = false;
  constructor(private readonly prisma: PrismaService, private readonly email: EmailService) {}

  onModuleInit() {
    const configured = Number(process.env.BILLING_NOTIFICATION_INTERVAL_MS ?? 60_000);
    const interval = Number.isInteger(configured) && configured >= 5_000 && configured <= 3_600_000 ? configured : 60_000;
    this.timer = setInterval(() => { void this.processDue().catch(() => undefined); }, interval);
    this.timer.unref();
    void this.processDue().catch(() => undefined);
  }
  onModuleDestroy() { if (this.timer) clearInterval(this.timer); }

  async list(customerId: string, page: number, pageSize: number) {
    const [items, total] = await this.prisma.$transaction([
      this.prisma.billingNotification.findMany({ where: { customerId }, orderBy: { createdAt: "desc" }, skip: (page - 1) * pageSize, take: pageSize, select: { id: true, type: true, title: true, message: true, readAt: true, createdAt: true } }),
      this.prisma.billingNotification.count({ where: { customerId } }),
    ]);
    return { items, total, page, pageSize };
  }
  async markRead(customerId: string, id: string) {
    return this.prisma.billingNotification.updateMany({ where: { id, customerId }, data: { readAt: new Date() } });
  }

  async processDue(now = new Date()) {
    if (this.running) return;
    this.running = true;
    try {
      await this.schedule(now);
      const batch = await this.prisma.billingNotification.findMany({ where: { OR: [{ status: BillingNotificationStatus.PENDING, nextAttemptAt: { lte: now } }, { status: BillingNotificationStatus.PROCESSING, updatedAt: { lt: new Date(now.getTime() - 10 * 60_000) } }] }, orderBy: { createdAt: "asc" }, take: 30, select: { id: true } });
      for (const item of batch) {
        const claim = await this.prisma.billingNotification.updateMany({ where: { id: item.id, OR: [{ status: BillingNotificationStatus.PENDING, nextAttemptAt: { lte: now } }, { status: BillingNotificationStatus.PROCESSING, updatedAt: { lt: new Date(now.getTime() - 10 * 60_000) } }] }, data: { status: BillingNotificationStatus.PROCESSING } });
        if (!claim.count) continue;
        try {
          const notification = await this.prisma.billingNotification.findUniqueOrThrow({ where: { id: item.id } });
          const customer = await this.prisma.user.findUnique({ where: { id: notification.customerId }, select: { email: true } });
          if (!customer) throw new Error("Billing notification recipient unavailable");
          await this.email.sendBillingNotification(customer.email, notification.title, notification.message);
          await this.prisma.billingNotification.update({ where: { id: item.id }, data: { status: BillingNotificationStatus.SENT, sentAt: new Date(), attempts: { increment: 1 } } });
        } catch {
          const prior = await this.prisma.billingNotification.findUnique({ where: { id: item.id }, select: { attempts: true } });
          const attempts = (prior?.attempts ?? 0) + 1;
          await this.prisma.billingNotification.update({ where: { id: item.id }, data: { attempts, status: attempts >= 8 ? BillingNotificationStatus.FAILED : BillingNotificationStatus.PENDING, nextAttemptAt: new Date(now.getTime() + Math.min(24, 2 ** Math.min(attempts, 8)) * 60_000) } });
        }
      }
    } finally { this.running = false; }
  }

  private async schedule(now: Date) {
    const withinThreeDays = new Date(now.getTime() + 3 * 86_400_000);
    const [trials, expiring, expired] = await Promise.all([
      this.prisma.subscriptionTrial.findMany({ where: { expiresAt: { lte: now } }, select: { id: true, customerId: true, expiresAt: true, package: { select: { name: true } } }, take: 200 }),
      this.prisma.customerSubscription.findMany({ where: { status: "ACTIVE", accessEndsAt: { gt: now, lte: withinThreeDays } }, select: { id: true, customerId: true, accessEndsAt: true, billingMode: true, plan: { select: { package: { select: { name: true } } } } }, take: 200 }),
      this.prisma.customerSubscription.findMany({ where: { status: { in: ["ACTIVE", "PAYMENT_FAILED", "CANCELLED"] }, accessEndsAt: { lte: now } }, select: { id: true, customerId: true, status: true, plan: { select: { package: { select: { name: true } } } } }, take: 200 }),
    ]);
    for (const trial of trials) await this.enqueue(trial.customerId, BillingNotificationType.TRIAL_EXPIRING, `trial:${trial.id}:expired`, "Your free trial has ended", `Your 24-hour ${trial.package.name} trial has ended. It did not convert to a paid plan.`);
    for (const sub of expiring) {
      const dateKey = sub.accessEndsAt!.toISOString().slice(0, 10);
      await this.enqueue(sub.customerId, BillingNotificationType.SUBSCRIPTION_EXPIRING, `${sub.id}:expiry:${dateKey}`, "Subscription access expires soon", `${sub.plan.package.name} access is scheduled to end on ${sub.accessEndsAt!.toISOString()}.`);
      if (sub.billingMode === "AUTO_RENEW") await this.enqueue(sub.customerId, BillingNotificationType.AUTOPAY_RENEWAL_UPCOMING, `${sub.id}:autopay-renewal:${dateKey}`, "Upcoming AutoPay renewal", `A scheduled AutoPay renewal for ${sub.plan.package.name} is approaching. Any provider pre-debit notice is sent separately by Razorpay.`);
    }
    for (const sub of expired) {
      if (sub.status !== "CANCELLED") await this.prisma.customerSubscription.updateMany({ where: { id: sub.id, status: { in: ["ACTIVE", "PAYMENT_FAILED"] }, accessEndsAt: { lte: now } }, data: { status: "EXPIRED" } });
      await this.enqueue(sub.customerId, BillingNotificationType.SUBSCRIPTION_EXPIRED, `${sub.id}:expired`, "Subscription access has expired", `${sub.plan.package.name} access has expired.`);
    }
  }

  async enqueue(customerId: string, type: BillingNotificationType, dedupeKey: string, title: string, message: string, subscriptionId?: string, paymentTransactionId?: string) {
    await this.prisma.billingNotification.createMany({ data: [{ customerId, type, dedupeKey, title, message, subscriptionId, paymentTransactionId }], skipDuplicates: true });
  }
}
