import { Transform, Type } from "class-transformer";
import { ArrayMaxSize, ArrayMinSize, IsArray, IsBoolean, IsDateString, IsEnum, IsInt, IsOptional, IsString, IsUUID, Max, MaxLength, Min, MinLength, Matches } from "class-validator";
import { SubscriptionBillingMode } from "../generated/prisma/client";

export class MobileVerificationDto {
  @IsString() @Matches(/^\+[1-9]\d{7,14}$/) phoneNumber!: string;
}

export class ConfirmMobileVerificationDto extends MobileVerificationDto {
  @IsString() @Matches(/^\d{6}$/) code!: string;
}

export class StartTrialDto {
  @IsUUID() packageId!: string;
}

export class PurchaseIntentDto {
  @IsUUID() planId!: string;
  @IsEnum(SubscriptionBillingMode) billingMode!: SubscriptionBillingMode;
  @IsBoolean() @IsOptional() autoRenewConsent?: boolean;
  @IsString() @MaxLength(80) @IsOptional() termsVersion?: string;
}

export class VerifyPaymentDto {
  @IsString() @MaxLength(255) razorpay_order_id!: string;
  @IsString() @MaxLength(255) razorpay_payment_id!: string;
  @IsString() @Matches(/^[a-f0-9]{64}$/i) razorpay_signature!: string;
}

export class PaymentHistoryQueryDto {
  @Type(() => Number) @IsInt() @Min(1) @Max(1000000) @IsOptional() page = 1;
  @Type(() => Number) @IsInt() @Min(1) @Max(100) @IsOptional() pageSize = 20;
}

export class PaymentAdminQueryDto extends PaymentHistoryQueryDto {
  @IsString() @MaxLength(200) @IsOptional() search?: string;
  @IsEnum(SubscriptionBillingMode) @IsOptional() mode?: SubscriptionBillingMode;
  @IsString() @Matches(/^(CREATED|PENDING|SUCCEEDED|FAILED|CANCELLED|REFUNDED)$/) @IsOptional() status?: string;
  @IsDateString() @IsOptional() from?: string;
  @IsDateString() @IsOptional() to?: string;
  @IsString() @MaxLength(80) @IsOptional() packageCode?: string;
}

export class RefundRequestDto {
  @Type(() => Number) @IsInt() @Min(1) @Max(10_000_000) amountPaise!: number;
  @IsString() @MinLength(5) @MaxLength(1000) reason!: string;
}

export class ReconciliationRequestDto {
  @IsDateString() from!: string;
  @IsDateString() to!: string;
}

export class BillingMethodConfigDto {
  @IsEnum(SubscriptionBillingMode) mode!: SubscriptionBillingMode;
  @IsBoolean() isEnabled!: boolean;
}

export class CreatePackageDto {
  @IsString() @Matches(/^[A-Z0-9_]{2,80}$/) code!: string;
  @IsString() @MaxLength(160) name!: string;
  @IsString() @MaxLength(2000) @IsOptional() description?: string;
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(50) @IsUUID("4", { each: true }) categoryIds!: string[];
  @IsArray() @ArrayMaxSize(500) @IsUUID("4", { each: true }) @IsOptional() examIds?: string[];
  @Type(() => Number) @IsInt() @Min(0) @Max(10_000_000) regularPricePaise!: number;
  @Type(() => Number) @IsInt() @Min(0) @Max(10_000_000) offerPricePaise!: number;
  @Type(() => Number) @IsInt() @Min(1) @Max(3650) accessDurationDays!: number;
  @Type(() => Number) @IsInt() @Min(1) @Max(168) trialDurationHours!: number;
  @IsBoolean() trialEnabled!: boolean;
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(2) @IsEnum(SubscriptionBillingMode, { each: true }) billingMethods!: SubscriptionBillingMode[];
  @IsDateString() @IsOptional() promoStartsAt?: string;
  @IsDateString() @IsOptional() promoEndsAt?: string;
}

export class CreatePlanVersionDto {
  @IsString() @MaxLength(160) @IsOptional() name?: string;
  @IsString() @MaxLength(2000) @IsOptional() description?: string;
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(50) @IsUUID("4", { each: true }) categoryIds!: string[];
  @IsArray() @ArrayMaxSize(500) @IsUUID("4", { each: true }) @IsOptional() examIds?: string[];
  @Type(() => Number) @IsInt() @Min(0) @Max(10_000_000) regularPricePaise!: number;
  @Type(() => Number) @IsInt() @Min(0) @Max(10_000_000) offerPricePaise!: number;
  @Type(() => Number) @IsInt() @Min(1) @Max(3650) accessDurationDays!: number;
  @Type(() => Number) @IsInt() @Min(1) @Max(168) trialDurationHours!: number;
  @IsBoolean() trialEnabled!: boolean;
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(2) @IsEnum(SubscriptionBillingMode, { each: true }) billingMethods!: SubscriptionBillingMode[];
  @IsDateString() @IsOptional() promoStartsAt?: string;
  @IsDateString() @IsOptional() promoEndsAt?: string;
}

export class EntitlementOverrideDto {
  @IsUUID() @IsOptional() customerId?: string;
  @IsString() @IsOptional() customerEmail?: string;
  @IsUUID() @IsOptional() examId?: string;
  @IsUUID() @IsOptional() categoryId?: string;
  @Type(() => Number) @IsInt() @Min(1) @Max(3650) durationDays!: number;
  @IsString() @MaxLength(1000) reason!: string;
}

export class PageQueryDto {
  @Type(() => Number) @IsInt() @Min(1) @Max(100000) @IsOptional() page = 1;
  @Type(() => Number) @IsInt() @Min(1) @Max(100) @IsOptional() pageSize = 25;
}

export class PackageSearchDto extends PageQueryDto {
  @IsString() @MaxLength(200) @IsOptional() search?: string;
  @Transform(({ value }) => value === true || value === "true")
  @IsBoolean() @IsOptional() includeArchived?: boolean;
}

export class PackageAvailabilityDto {
  @IsBoolean() isActive!: boolean;
}
