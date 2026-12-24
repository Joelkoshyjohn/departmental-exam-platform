import { BadRequestException, Body, Controller, Get, Headers, HttpCode, Ip, Param, ParseUUIDPipe, Patch, Post, Query, Req, Res, UnauthorizedException, UseGuards } from "@nestjs/common";
import type { RawBodyRequest } from "@nestjs/common";
import type { Request } from "express";
import type { Response } from "express";
import { PDFDocument, StandardFonts } from "pdf-lib";
import { Throttle, ThrottlerGuard } from "@nestjs/throttler";
import { Role } from "../generated/prisma/client";
import { AuthenticatedRequest } from "../auth/auth.types";
import { CsrfGuard } from "../auth/csrf.guard";
import { Roles } from "../auth/roles.decorator";
import { RolesGuard } from "../auth/roles.guard";
import { SessionGuard } from "../auth/session.guard";
import { VerifiedEmailGuard } from "../admin/verified-email.guard";
import { AdminMfaGuard } from "../admin/admin-mfa.guard";
import { BillingMethodConfigDto, ConfirmMobileVerificationDto, CreatePackageDto, CreatePlanVersionDto, EntitlementOverrideDto, MobileVerificationDto, PackageAvailabilityDto, PackageSearchDto, PaymentAdminQueryDto, PaymentHistoryQueryDto, PurchaseIntentDto, ReconciliationRequestDto, RefundRequestDto, StartTrialDto, VerifyPaymentDto } from "./subscription.dto";
import { MobileIdentityService } from "./mobile-identity.service";
import { SubscriptionService } from "./subscription.service";
import { BillingNotificationService } from "./billing-notification.service";

@Controller("subscriptions")
@UseGuards(SessionGuard, VerifiedEmailGuard, RolesGuard, CsrfGuard)
@Roles(Role.CUSTOMER)
export class SubscriptionController {
  constructor(private readonly subscriptions: SubscriptionService, private readonly mobile: MobileIdentityService, private readonly billingNotifications: BillingNotificationService) {}

  @Get("plans") plans() { return this.subscriptions.plans(); }
  @Get("me") mine(@Req() req: AuthenticatedRequest) { return this.subscriptions.mine(req.auth!.user.id); }
  @Get("transactions") transactions(@Query() query: PaymentHistoryQueryDto, @Req() req: AuthenticatedRequest) { return this.subscriptions.customerPayments(req.auth!.user.id, query.page ?? 1, query.pageSize ?? 20); }
  @Get("notifications") notifications(@Query() query: PaymentHistoryQueryDto, @Req() req: AuthenticatedRequest) { return this.billingNotifications.list(req.auth!.user.id, query.page ?? 1, query.pageSize ?? 20); }
  @Post("notifications/:id/read") markNotificationRead(@Param("id", ParseUUIDPipe) id: string, @Req() req: AuthenticatedRequest) { return this.billingNotifications.markRead(req.auth!.user.id, id); }
  @Get("transactions/:id/receipt") async receipt(@Param("id", ParseUUIDPipe) id: string, @Req() req: AuthenticatedRequest, @Res() response: Response) {
    const payment = await this.subscriptions.customerPaymentReceipt(req.auth!.user.id, id);
    const pdf = await PDFDocument.create(); const page = pdf.addPage([595, 842]); const font = await pdf.embedFont(StandardFonts.Helvetica); const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
    page.drawText("Departmental Exam Platform - Payment Receipt", { x: 48, y: 780, size: 17, font: bold });
    page.drawText(`Package: ${payment.subscription.plan.package.name}`, { x: 48, y: 730, size: 12, font });
    page.drawText(`Amount paid: INR ${(payment.amountPaise / 100).toFixed(2)}`, { x: 48, y: 705, size: 12, font });
    if (payment.amountRefundedPaise > 0) page.drawText(`Provider-confirmed refunds: INR ${(payment.amountRefundedPaise / 100).toFixed(2)}`, { x: 48, y: 693, size: 10, font });
    page.drawText(`Status: ${payment.status}`, { x: 48, y: 665, size: 12, font });
    page.drawText(`Payment method: ${payment.paymentMethod ?? "Not supplied by provider"}`, { x: 48, y: 640, size: 12, font });
    page.drawText(`Transaction date: ${(payment.capturedAt ?? payment.createdAt).toISOString()}`, { x: 48, y: 615, size: 12, font });
    if (payment.subscription.accessEndsAt) page.drawText(`Access valid until: ${payment.subscription.accessEndsAt.toISOString()}`, { x: 48, y: 590, size: 12, font });
    response.setHeader("Content-Type", "application/pdf"); response.setHeader("Content-Disposition", `attachment; filename=payment-receipt-${id}.pdf`); response.setHeader("Cache-Control", "private, no-store"); response.send(Buffer.from(await pdf.save()));
  }

  @Post("mobile/verification") @HttpCode(202) @UseGuards(ThrottlerGuard) @Throttle({ default: { limit: 3, ttl: 3_600_000 } })
  requestMobileVerification(@Body() body: MobileVerificationDto, @Req() req: AuthenticatedRequest, @Ip() ip: string) { return this.mobile.requestVerification(req.auth!.user.id, body.phoneNumber, ip || req.socket.remoteAddress || "unknown"); }

  @Post("mobile/verification/confirm") @UseGuards(ThrottlerGuard) @Throttle({ default: { limit: 8, ttl: 600_000 } })
  confirmMobileVerification(@Body() body: ConfirmMobileVerificationDto, @Req() req: AuthenticatedRequest) { return this.mobile.confirmVerification(req.auth!.user.id, body.phoneNumber, body.code); }

  @Post("trial") @HttpCode(201) @UseGuards(ThrottlerGuard) @Throttle({ default: { limit: 5, ttl: 86_400_000 } })
  trial(@Body() body: StartTrialDto, @Req() req: AuthenticatedRequest) { return this.subscriptions.activateTrial(req.auth!.user, body.packageId); }

  @Post("purchase-intents") @HttpCode(202) @UseGuards(ThrottlerGuard) @Throttle({ default: { limit: 5, ttl: 60_000 } })
  purchaseIntent(@Body() body: PurchaseIntentDto, @Req() req: AuthenticatedRequest, @Ip() ip: string) { return this.subscriptions.createPurchaseIntent(req.auth!.user, body, ip || req.socket.remoteAddress || "unknown"); }

  @Post(":id/cancel") @UseGuards(ThrottlerGuard) @Throttle({ default: { limit: 5, ttl: 60_000 } })
  cancel(@Param("id", ParseUUIDPipe) id: string, @Req() req: AuthenticatedRequest) { return this.subscriptions.cancel(req.auth!.user.id, id); }

  @Post(":id/verify-payment") @UseGuards(ThrottlerGuard) @Throttle({ default: { limit: 5, ttl: 60_000 } })
  verifyPayment(@Param("id", ParseUUIDPipe) id: string, @Body() body: VerifyPaymentDto, @Req() req: AuthenticatedRequest) { return this.subscriptions.verifyOneTimePayment(req.auth!.user.id, id, body); }
}

@Controller("public/subscriptions")
export class PublicSubscriptionController {
  constructor(private readonly subscriptions: SubscriptionService) {}
  @Get("plans") plans() { return this.subscriptions.plans(); }
}

@Controller("subscriptions/razorpay/webhook")
export class RazorpayWebhookController {
  constructor(private readonly subscriptions: SubscriptionService) {}
  @Post() @HttpCode(200)
  webhook(@Req() req: RawBodyRequest<Request>, @Headers("x-razorpay-signature") signature?: string, @Headers("x-razorpay-event-id") eventId?: string) {
    if (!req.rawBody || !signature || !eventId || eventId.length > 255) throw new UnauthorizedException("Invalid webhook request");
    return this.subscriptions.acceptWebhook(req.rawBody, signature, eventId);
  }
}

@Controller("admin/subscription-packages")
@UseGuards(SessionGuard, VerifiedEmailGuard, RolesGuard, AdminMfaGuard, CsrfGuard)
@Roles(Role.ADMIN, Role.SUPER_ADMIN)
export class AdminSubscriptionController {
  constructor(private readonly subscriptions: SubscriptionService) {}

  @Get() packages(@Query() query: PackageSearchDto) { if (query.search && query.search.length > 200) throw new BadRequestException("Search is too long"); return this.subscriptions.adminPackages(query.page, query.pageSize, query.search, query.includeArchived); }
  @Post() createPackage(@Body() body: CreatePackageDto, @Req() req: AuthenticatedRequest) { return this.subscriptions.createPackage(body, req.auth!.user); }
  @Patch(":id/availability") setPackageAvailability(@Param("id", ParseUUIDPipe) id: string, @Body() body: PackageAvailabilityDto, @Req() req: AuthenticatedRequest) { return this.subscriptions.setPackageAvailability(id, body.isActive, req.auth!.user); }
  @Post(":id/plan-versions") createVersion(@Param("id", ParseUUIDPipe) id: string, @Body() body: CreatePlanVersionDto, @Req() req: AuthenticatedRequest) { return this.subscriptions.createPlanRevision(id, body, req.auth!.user); }
}

@Controller("admin/subscriptions")
@UseGuards(SessionGuard, VerifiedEmailGuard, RolesGuard, AdminMfaGuard, CsrfGuard)
@Roles(Role.ADMIN, Role.SUPER_ADMIN)
export class AdminSubscriptionOperationsController {
  constructor(private readonly subscriptions: SubscriptionService) {}

  @Get("payments") payments(@Query() query: PaymentAdminQueryDto) { return this.subscriptions.adminPaymentReport(query); }
  @Get("payments/export.csv") async exportPayments(@Query() query: PaymentAdminQueryDto, @Req() req: AuthenticatedRequest, @Res() response: Response) {
    const report = await this.subscriptions.adminPaymentReport({ ...query, page: 1, pageSize: 5000 });
    const quote = (value: unknown) => `"${String(value ?? "").replaceAll("\"", "\"\"")}"`;
    const rows = ["transaction_id,customer_id,package,mode,status,amount_paise,refunded_paise,payment_method,created_at", ...report.items.map((item: any) => [item.id, item.subscription.customerId, item.subscription.plan.package.name, item.mode, item.status, item.amountPaise, item.amountRefundedPaise, item.paymentMethod, item.createdAt.toISOString()].map(quote).join(","))];
    await this.subscriptions.auditFinancialExport(req.auth!.user, report.items.length);
    response.setHeader("Content-Type", "text/csv; charset=utf-8"); response.setHeader("Content-Disposition", "attachment; filename=payment-report.csv"); response.setHeader("Cache-Control", "private, no-store"); response.send(rows.join("\r\n"));
  }
  @Get("refunds") refunds(@Query() query: PaymentHistoryQueryDto) { return this.subscriptions.refundQueue(query.page ?? 1, query.pageSize ?? 20); }
  @Post("payments/:id/refunds") @Roles(Role.ADMIN, Role.SUPER_ADMIN) requestRefund(@Param("id", ParseUUIDPipe) id: string, @Body() body: RefundRequestDto, @Req() req: AuthenticatedRequest) { return this.subscriptions.requestRefund(id, body.amountPaise, body.reason, req.auth!.user); }
  @Post("refunds/:id/approve") @Roles(Role.ADMIN, Role.SUPER_ADMIN) approveRefund(@Param("id", ParseUUIDPipe) id: string, @Req() req: AuthenticatedRequest) { return this.subscriptions.approveRefund(id, req.auth!.user); }
  @Post("refunds/:id/retry") @Roles(Role.ADMIN, Role.SUPER_ADMIN) retryRefund(@Param("id", ParseUUIDPipe) id: string, @Req() req: AuthenticatedRequest) { return this.subscriptions.retryRefund(id, req.auth!.user); }
  @Post("reconciliation") @Roles(Role.SUPER_ADMIN) reconcile(@Body() body: ReconciliationRequestDto, @Req() req: AuthenticatedRequest) { return this.subscriptions.runReconciliation(body.from, body.to, req.auth!.user); }
  @Get("reconciliation") @Roles(Role.SUPER_ADMIN) reconciliationRuns(@Query() query: PaymentHistoryQueryDto) { return this.subscriptions.reconciliationRuns(query.page ?? 1, query.pageSize ?? 20); }
  @Get("reconciliation/:id") @Roles(Role.SUPER_ADMIN) reconciliationRun(@Param("id", ParseUUIDPipe) id: string) { return this.subscriptions.reconciliationRun(id); }
  @Post("reconciliation/payments/:id/retry") @Roles(Role.SUPER_ADMIN) retryReconciliation(@Param("id", ParseUUIDPipe) id: string, @Req() req: AuthenticatedRequest) { return this.subscriptions.retryPaymentReconciliation(id, req.auth!.user); }
  @Get("billing-methods") billingMethods() { return this.subscriptions.billingConfiguration(); }
  @Post("billing-methods") setBillingMethod(@Body() body: BillingMethodConfigDto, @Req() req: AuthenticatedRequest) { return this.subscriptions.setBillingConfiguration(body.mode, body.isEnabled, req.auth!.user); }
  @Post("entitlements/overrides") @Roles(Role.SUPER_ADMIN) override(@Body() body: EntitlementOverrideDto, @Req() req: AuthenticatedRequest) { return this.subscriptions.overrideEntitlement(body, req.auth!.user); }
}
