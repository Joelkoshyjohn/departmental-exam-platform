import { Injectable, NotFoundException } from "@nestjs/common";
import { CustomerSubscriptionStatus, ImportBatchStatus, QuestionLifecycle, QuestionReportStatus, SubscriptionPaymentStatus } from "../generated/prisma/client";
import { PrismaService } from "../prisma/prisma.service";

@Injectable()
export class AdminOperationsService {
  constructor(private readonly prisma: PrismaService) {}

  async dashboard() {
    const now = new Date();
    const [customers, verifiedCustomers, activeSubscriptions, activeTrials, examinations, papers, questions, drafts, publishedQuestions, awaitingReview, reports, imports, successfulPayments, failedPayments, pendingPayments, captured, processedRefunds] = await Promise.all([
      this.prisma.user.count({ where: { role: "CUSTOMER" } }),
      this.prisma.user.count({ where: { role: "CUSTOMER", emailVerifiedAt: { not: null } } }),
      this.prisma.customerSubscription.count({ where: { status: CustomerSubscriptionStatus.ACTIVE, accessStartsAt: { lte: now }, accessEndsAt: { gt: now } } }),
      this.prisma.subscriptionTrial.count({ where: { status: "ACTIVE", expiresAt: { gt: now } } }),
      this.prisma.exam.count({ where: { archivedAt: null, category: { archivedAt: null, isActive: true } } }),
      this.prisma.examinationPaper.count({ where: { archivedAt: null, subject: { archivedAt: null, exam: { archivedAt: null } } } }),
      this.prisma.question.count({ where: { archivedAt: null } }),
      this.prisma.question.count({ where: { archivedAt: null, lifecycle: QuestionLifecycle.DRAFT } }),
      this.prisma.question.count({ where: { archivedAt: null, lifecycle: QuestionLifecycle.PUBLISHED } }),
      this.prisma.question.count({ where: { archivedAt: null, lifecycle: QuestionLifecycle.PENDING_REVIEW } }),
      this.prisma.questionErrorReport.count({ where: { status: { in: [QuestionReportStatus.OPEN, QuestionReportStatus.UNDER_REVIEW] } } }),
      this.prisma.importBatch.groupBy({ by: ["status"], _count: { _all: true } }),
      this.prisma.subscriptionPaymentTransaction.count({ where: { status: SubscriptionPaymentStatus.SUCCEEDED } }),
      this.prisma.subscriptionPaymentTransaction.count({ where: { status: SubscriptionPaymentStatus.FAILED } }),
      this.prisma.subscriptionPaymentTransaction.count({ where: { status: { in: [SubscriptionPaymentStatus.CREATED, SubscriptionPaymentStatus.PENDING] } } }),
      this.prisma.subscriptionPaymentTransaction.aggregate({ where: { status: { in: [SubscriptionPaymentStatus.SUCCEEDED, SubscriptionPaymentStatus.REFUNDED] } }, _sum: { amountPaise: true, amountRefundedPaise: true } }),
      this.prisma.paymentRefund.aggregate({ where: { status: "PROCESSED" }, _sum: { amountPaise: true } }),
    ]);
    const grossPaise = captured._sum.amountPaise ?? 0;
    const refundPaise = processedRefunds._sum.amountPaise ?? 0;
    return {
      generatedAt: now.toISOString(),
      customers: { total: customers, verified: verifiedCustomers, unverified: customers - verifiedCustomers },
      subscriptions: { active: activeSubscriptions, freeTrials: activeTrials },
      catalog: { examinations, papers },
      questions: { total: questions, drafts, published: publishedQuestions, awaitingReview },
      customerReports: { awaitingReview: reports },
      imports: Object.fromEntries(Object.values(ImportBatchStatus).map(status => [status, imports.find(row => row.status === status)?._count._all ?? 0])),
      payments: { successful: successfulPayments, failed: failedPayments, pending: pendingPayments, grossPaise, refundsPaise: refundPaise, netPaise: grossPaise - refundPaise },
    };
  }

  async customers(page: number, pageSize: number, search?: string, verification?: string) {
    const where = {
      role: "CUSTOMER" as const,
      ...(verification === "verified" ? { emailVerifiedAt: { not: null } } : verification === "unverified" ? { emailVerifiedAt: null } : {}),
      ...(search?.trim() ? { OR: [{ email: { contains: search.trim(), mode: "insensitive" as const } }, { name: { contains: search.trim(), mode: "insensitive" as const } }] } : {}),
    };
    const [items, total] = await Promise.all([
      this.prisma.user.findMany({ where, orderBy: { createdAt: "desc" }, skip: (page - 1) * pageSize, take: pageSize, select: { id: true, name: true, email: true, emailVerifiedAt: true, createdAt: true, mobileIdentity: { select: { verifiedAt: true } }, subscriptionTrial: { select: { startedAt: true, expiresAt: true, status: true } }, _count: { select: { subscriptions: true, examAttempts: true } } } }),
      this.prisma.user.count({ where }),
    ]);
    return { items: items.map(({ mobileIdentity, ...user }) => ({ ...user, mobileVerified: Boolean(mobileIdentity?.verifiedAt) })), page, pageSize, total, pageCount: Math.ceil(total / pageSize) };
  }

  async customer(id: string) {
    const item = await this.prisma.user.findFirst({ where: { id, role: "CUSTOMER" }, select: {
      id: true, name: true, email: true, emailVerifiedAt: true, createdAt: true,
      mobileIdentity: { select: { verifiedAt: true } },
      subscriptionTrial: { select: { id: true, package: { select: { name: true } }, startedAt: true, expiresAt: true, status: true } },
      entitlements: { orderBy: { createdAt: "desc" }, take: 100, select: { id: true, source: true, status: true, startsAt: true, endsAt: true, exam: { select: { name: true } }, category: { select: { name: true } } } },
      subscriptions: { orderBy: { createdAt: "desc" }, take: 50, select: { id: true, status: true, billingMode: true, amountPaise: true, accessStartsAt: true, accessEndsAt: true, createdAt: true, plan: { select: { version: true, package: { select: { code: true, name: true } } } }, paymentTransactions: { orderBy: { createdAt: "desc" }, take: 20, select: { id: true, mode: true, status: true, amountPaise: true, amountRefundedPaise: true, paymentMethod: true, capturedAt: true, createdAt: true } } } },
      examAttempts: { orderBy: { startedAt: "desc" }, take: 20, select: { id: true, mode: true, status: true, startedAt: true, completedAt: true, exam: { select: { name: true } } } },
      _count: { select: { examAttempts: true, questionReports: true } },
    } });
    if (!item) throw new NotFoundException("Customer not found");
    const { mobileIdentity, ...customer } = item;
    return { ...customer, mobileVerified: Boolean(mobileIdentity?.verifiedAt) };
  }

  async auditLogs(page: number, pageSize: number, search?: string, action?: string) {
    const where = {
      ...(action ? { action: { contains: action, mode: "insensitive" as const } } : {}),
      ...(search ? { OR: [{ action: { contains: search, mode: "insensitive" as const } }, { targetType: { contains: search, mode: "insensitive" as const } }, { actor: { name: { contains: search, mode: "insensitive" as const } } }, { actor: { email: { contains: search, mode: "insensitive" as const } } }] } : {}),
    };
    const [items, total] = await Promise.all([
      this.prisma.adminAuditLog.findMany({ where, orderBy: { createdAt: "desc" }, skip: (page - 1) * pageSize, take: pageSize, select: { id: true, actorType: true, targetType: true, targetRecordId: true, action: true, createdAt: true, actor: { select: { id: true, name: true, email: true, role: true } } } }),
      this.prisma.adminAuditLog.count({ where }),
    ]);
    return { items, page, pageSize, total, pageCount: Math.ceil(total / pageSize) };
  }
}
