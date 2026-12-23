import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module";
import { PrismaModule } from "../prisma/prisma.module";
import { AdminMfaGuard } from "../admin/admin-mfa.guard";
import { VerifiedEmailGuard } from "../admin/verified-email.guard";
import { CsrfGuard } from "../auth/csrf.guard";
import { RolesGuard } from "../auth/roles.guard";
import { SessionGuard } from "../auth/session.guard";
import { AdminSubscriptionController, AdminSubscriptionOperationsController, SubscriptionController } from "./subscription.controller";
import { ConfiguredMobileOtpDeliveryService, MobileIdentityService } from "./mobile-identity.service";
import { PaymentGatewayReadiness } from "./payment-gateway";
import { SubscriptionService } from "./subscription.service";
import { SubscriptionEntitlementService } from "./entitlement.service";

@Module({
  imports: [PrismaModule, AuthModule],
  controllers: [SubscriptionController, AdminSubscriptionController, AdminSubscriptionOperationsController],
  providers: [SubscriptionService, SubscriptionEntitlementService, MobileIdentityService, ConfiguredMobileOtpDeliveryService, PaymentGatewayReadiness, AdminMfaGuard, VerifiedEmailGuard, SessionGuard, RolesGuard, CsrfGuard],
  exports: [SubscriptionEntitlementService],
})
export class SubscriptionsModule {}
