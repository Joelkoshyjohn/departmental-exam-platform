import { BadRequestException, Body, Controller, Get, Headers, HttpCode, Ip, Param, ParseUUIDPipe, Post, Query, Req, UnauthorizedException, UseGuards } from "@nestjs/common";
import type { RawBodyRequest } from "@nestjs/common";
import type { Request } from "express";
import { Throttle, ThrottlerGuard } from "@nestjs/throttler";
import { Role } from "../generated/prisma/client";
import { AuthenticatedRequest } from "../auth/auth.types";
import { CsrfGuard } from "../auth/csrf.guard";
import { Roles } from "../auth/roles.decorator";
import { RolesGuard } from "../auth/roles.guard";
import { SessionGuard } from "../auth/session.guard";
import { VerifiedEmailGuard } from "../admin/verified-email.guard";
import { AdminMfaGuard } from "../admin/admin-mfa.guard";
import { BillingMethodConfigDto, ConfirmMobileVerificationDto, CreatePackageDto, CreatePlanVersionDto, EntitlementOverrideDto, MobileVerificationDto, PackageSearchDto, PurchaseIntentDto, StartTrialDto, VerifyPaymentDto } from "./subscription.dto";
import { MobileIdentityService } from "./mobile-identity.service";
import { SubscriptionService } from "./subscription.service";

@Controller("subscriptions")
@UseGuards(SessionGuard, VerifiedEmailGuard, RolesGuard, CsrfGuard)
@Roles(Role.CUSTOMER)
export class SubscriptionController {
  constructor(private readonly subscriptions: SubscriptionService, private readonly mobile: MobileIdentityService) {}

  @Get("plans") plans() { return this.subscriptions.plans(); }
  @Get("me") mine(@Req() req: AuthenticatedRequest) { return this.subscriptions.mine(req.auth!.user.id); }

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
  @Post(":id/plan-versions") createVersion(@Param("id", ParseUUIDPipe) id: string, @Body() body: CreatePlanVersionDto, @Req() req: AuthenticatedRequest) { return this.subscriptions.createPlanRevision(id, body, req.auth!.user); }
}

@Controller("admin/subscriptions")
@UseGuards(SessionGuard, VerifiedEmailGuard, RolesGuard, AdminMfaGuard, CsrfGuard)
@Roles(Role.ADMIN, Role.SUPER_ADMIN)
export class AdminSubscriptionOperationsController {
  constructor(private readonly subscriptions: SubscriptionService) {}

  @Get("payments") payments(@Query() query: PackageSearchDto) { return this.subscriptions.adminPayments(query.page, query.pageSize); }
  @Get("billing-methods") billingMethods() { return this.subscriptions.billingConfiguration(); }
  @Post("billing-methods") setBillingMethod(@Body() body: BillingMethodConfigDto, @Req() req: AuthenticatedRequest) { return this.subscriptions.setBillingConfiguration(body.mode, body.isEnabled, req.auth!.user); }
  @Post("entitlements/overrides") @Roles(Role.SUPER_ADMIN) override(@Body() body: EntitlementOverrideDto, @Req() req: AuthenticatedRequest) { return this.subscriptions.overrideEntitlement(body, req.auth!.user); }
}
