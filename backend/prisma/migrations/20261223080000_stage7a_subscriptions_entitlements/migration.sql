-- CreateEnum
CREATE TYPE "SubscriptionBillingMode" AS ENUM ('ONE_TIME', 'AUTO_RENEW');

-- CreateEnum
CREATE TYPE "CustomerSubscriptionStatus" AS ENUM ('PENDING_PAYMENT', 'ACTIVE', 'EXPIRED', 'CANCELLED', 'PAYMENT_FAILED');

-- CreateEnum
CREATE TYPE "CustomerEntitlementSource" AS ENUM ('SUBSCRIPTION', 'TRIAL', 'ADMIN_OVERRIDE');

-- CreateEnum
CREATE TYPE "CustomerEntitlementStatus" AS ENUM ('ACTIVE', 'EXPIRED', 'REVOKED');

-- CreateEnum
CREATE TYPE "SubscriptionPaymentStatus" AS ENUM ('CREATED', 'PENDING', 'SUCCEEDED', 'FAILED', 'CANCELLED', 'REFUNDED');

-- AlterTable
ALTER TABLE "AdminAuditLog" ADD COLUMN     "metadata" JSONB;

-- CreateTable
CREATE TABLE "VerifiedMobileIdentity" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "phoneHash" CHAR(64) NOT NULL,
    "verifiedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "VerifiedMobileIdentity_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MobileOtpChallenge" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "phoneHash" CHAR(64) NOT NULL,
    "codeHash" CHAR(64) NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "consumedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MobileOtpChallenge_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MobileOtpRateLimit" (
    "keyHash" CHAR(64) NOT NULL,
    "windowStartedAt" TIMESTAMP(3) NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "MobileOtpRateLimit_pkey" PRIMARY KEY ("keyHash","windowStartedAt")
);

-- CreateTable
CREATE TABLE "SubscriptionPackage" (
    "id" UUID NOT NULL,
    "code" VARCHAR(80) NOT NULL,
    "name" VARCHAR(160) NOT NULL,
    "description" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "archivedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SubscriptionPackage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SubscriptionPackageCategory" (
    "packageId" UUID NOT NULL,
    "categoryId" UUID NOT NULL,

    CONSTRAINT "SubscriptionPackageCategory_pkey" PRIMARY KEY ("packageId","categoryId")
);

-- CreateTable
CREATE TABLE "SubscriptionPlan" (
    "id" UUID NOT NULL,
    "packageId" UUID NOT NULL,
    "version" INTEGER NOT NULL,
    "regularPricePaise" INTEGER NOT NULL,
    "offerPricePaise" INTEGER NOT NULL,
    "accessDurationDays" INTEGER NOT NULL DEFAULT 60,
    "trialDurationHours" INTEGER NOT NULL DEFAULT 24,
    "trialEnabled" BOOLEAN NOT NULL DEFAULT true,
    "promoStartsAt" TIMESTAMP(3),
    "promoEndsAt" TIMESTAMP(3),
    "isCurrent" BOOLEAN NOT NULL DEFAULT true,
    "createdById" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SubscriptionPlan_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SubscriptionPlanExam" (
    "planId" UUID NOT NULL,
    "examId" UUID NOT NULL,

    CONSTRAINT "SubscriptionPlanExam_pkey" PRIMARY KEY ("planId","examId")
);

-- CreateTable
CREATE TABLE "SubscriptionPlanCategory" (
    "planId" UUID NOT NULL,
    "categoryId" UUID NOT NULL,

    CONSTRAINT "SubscriptionPlanCategory_pkey" PRIMARY KEY ("planId","categoryId")
);

-- CreateTable
CREATE TABLE "SubscriptionPlanBillingMethod" (
    "id" UUID NOT NULL,
    "planId" UUID NOT NULL,
    "mode" "SubscriptionBillingMode" NOT NULL,
    "isEnabled" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "SubscriptionPlanBillingMethod_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CustomerSubscription" (
    "id" UUID NOT NULL,
    "customerId" UUID NOT NULL,
    "planId" UUID NOT NULL,
    "billingMode" "SubscriptionBillingMode" NOT NULL,
    "status" "CustomerSubscriptionStatus" NOT NULL DEFAULT 'PENDING_PAYMENT',
    "amountPaise" INTEGER NOT NULL,
    "currency" CHAR(3) NOT NULL DEFAULT 'INR',
    "accessStartsAt" TIMESTAMP(3),
    "accessEndsAt" TIMESTAMP(3),
    "renewalAt" TIMESTAMP(3),
    "cancelAtPeriodEnd" BOOLEAN NOT NULL DEFAULT false,
    "cancelledAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CustomerSubscription_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SubscriptionTrial" (
    "id" UUID NOT NULL,
    "customerId" UUID NOT NULL,
    "packageId" UUID NOT NULL,
    "planId" UUID NOT NULL,
    "emailIdentityHash" CHAR(64) NOT NULL,
    "mobileIdentityHash" CHAR(64) NOT NULL,
    "status" "CustomerEntitlementStatus" NOT NULL DEFAULT 'ACTIVE',
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SubscriptionTrial_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CustomerEntitlement" (
    "id" UUID NOT NULL,
    "customerId" UUID NOT NULL,
    "examId" UUID,
    "categoryId" UUID,
    "source" "CustomerEntitlementSource" NOT NULL,
    "status" "CustomerEntitlementStatus" NOT NULL DEFAULT 'ACTIVE',
    "subscriptionId" UUID,
    "trialId" UUID,
    "startsAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "endsAt" TIMESTAMP(3) NOT NULL,
    "revokedAt" TIMESTAMP(3),
    "createdById" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CustomerEntitlement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SubscriptionPaymentTransaction" (
    "id" UUID NOT NULL,
    "subscriptionId" UUID NOT NULL,
    "mode" "SubscriptionBillingMode" NOT NULL,
    "status" "SubscriptionPaymentStatus" NOT NULL DEFAULT 'CREATED',
    "amountPaise" INTEGER NOT NULL,
    "gateway" VARCHAR(80),
    "gatewayRef" VARCHAR(255),
    "verifiedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SubscriptionPaymentTransaction_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BillingConsent" (
    "id" UUID NOT NULL,
    "customerId" UUID NOT NULL,
    "subscriptionId" UUID NOT NULL,
    "mode" "SubscriptionBillingMode" NOT NULL,
    "termsVersion" VARCHAR(80) NOT NULL,
    "consentTextHash" CHAR(64) NOT NULL,
    "sourceIpHash" CHAR(64) NOT NULL,
    "acceptedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revokedAt" TIMESTAMP(3),

    CONSTRAINT "BillingConsent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "VerifiedMobileIdentity_userId_key" ON "VerifiedMobileIdentity"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "VerifiedMobileIdentity_phoneHash_key" ON "VerifiedMobileIdentity"("phoneHash");

-- CreateIndex
CREATE INDEX "MobileOtpChallenge_userId_createdAt_idx" ON "MobileOtpChallenge"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "MobileOtpChallenge_phoneHash_createdAt_idx" ON "MobileOtpChallenge"("phoneHash", "createdAt");

-- CreateIndex
CREATE INDEX "MobileOtpChallenge_expiresAt_idx" ON "MobileOtpChallenge"("expiresAt");

-- CreateIndex
CREATE INDEX "MobileOtpRateLimit_windowStartedAt_idx" ON "MobileOtpRateLimit"("windowStartedAt");

-- CreateIndex
CREATE UNIQUE INDEX "SubscriptionPackage_code_key" ON "SubscriptionPackage"("code");

-- CreateIndex
CREATE INDEX "SubscriptionPackage_isActive_archivedAt_idx" ON "SubscriptionPackage"("isActive", "archivedAt");

-- CreateIndex
CREATE INDEX "SubscriptionPackageCategory_categoryId_idx" ON "SubscriptionPackageCategory"("categoryId");

-- CreateIndex
CREATE INDEX "SubscriptionPlan_packageId_isCurrent_idx" ON "SubscriptionPlan"("packageId", "isCurrent");

-- CreateIndex
CREATE INDEX "SubscriptionPlan_promoStartsAt_promoEndsAt_idx" ON "SubscriptionPlan"("promoStartsAt", "promoEndsAt");

-- CreateIndex
CREATE UNIQUE INDEX "SubscriptionPlan_packageId_version_key" ON "SubscriptionPlan"("packageId", "version");

-- CreateIndex
CREATE INDEX "SubscriptionPlanExam_examId_idx" ON "SubscriptionPlanExam"("examId");

-- CreateIndex
CREATE INDEX "SubscriptionPlanCategory_categoryId_idx" ON "SubscriptionPlanCategory"("categoryId");

-- CreateIndex
CREATE UNIQUE INDEX "SubscriptionPlanBillingMethod_planId_mode_key" ON "SubscriptionPlanBillingMethod"("planId", "mode");

-- CreateIndex
CREATE INDEX "CustomerSubscription_customerId_status_accessEndsAt_idx" ON "CustomerSubscription"("customerId", "status", "accessEndsAt");

-- CreateIndex
CREATE INDEX "CustomerSubscription_planId_createdAt_idx" ON "CustomerSubscription"("planId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "SubscriptionTrial_customerId_key" ON "SubscriptionTrial"("customerId");

-- CreateIndex
CREATE UNIQUE INDEX "SubscriptionTrial_emailIdentityHash_key" ON "SubscriptionTrial"("emailIdentityHash");

-- CreateIndex
CREATE UNIQUE INDEX "SubscriptionTrial_mobileIdentityHash_key" ON "SubscriptionTrial"("mobileIdentityHash");

-- CreateIndex
CREATE INDEX "SubscriptionTrial_packageId_createdAt_idx" ON "SubscriptionTrial"("packageId", "createdAt");

-- CreateIndex
CREATE INDEX "SubscriptionTrial_status_expiresAt_idx" ON "SubscriptionTrial"("status", "expiresAt");

-- CreateIndex
CREATE INDEX "CustomerEntitlement_customerId_examId_status_endsAt_idx" ON "CustomerEntitlement"("customerId", "examId", "status", "endsAt");

-- CreateIndex
CREATE INDEX "CustomerEntitlement_customerId_categoryId_status_endsAt_idx" ON "CustomerEntitlement"("customerId", "categoryId", "status", "endsAt");

-- CreateIndex
CREATE INDEX "CustomerEntitlement_subscriptionId_idx" ON "CustomerEntitlement"("subscriptionId");

-- CreateIndex
CREATE INDEX "CustomerEntitlement_trialId_idx" ON "CustomerEntitlement"("trialId");

-- CreateIndex
CREATE UNIQUE INDEX "SubscriptionPaymentTransaction_gatewayRef_key" ON "SubscriptionPaymentTransaction"("gatewayRef");

-- CreateIndex
CREATE INDEX "SubscriptionPaymentTransaction_subscriptionId_createdAt_idx" ON "SubscriptionPaymentTransaction"("subscriptionId", "createdAt");

-- CreateIndex
CREATE INDEX "SubscriptionPaymentTransaction_status_createdAt_idx" ON "SubscriptionPaymentTransaction"("status", "createdAt");

-- CreateIndex
CREATE INDEX "BillingConsent_customerId_acceptedAt_idx" ON "BillingConsent"("customerId", "acceptedAt");

-- CreateIndex
CREATE INDEX "BillingConsent_subscriptionId_acceptedAt_idx" ON "BillingConsent"("subscriptionId", "acceptedAt");

-- AddForeignKey
ALTER TABLE "VerifiedMobileIdentity" ADD CONSTRAINT "VerifiedMobileIdentity_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MobileOtpChallenge" ADD CONSTRAINT "MobileOtpChallenge_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SubscriptionPackageCategory" ADD CONSTRAINT "SubscriptionPackageCategory_packageId_fkey" FOREIGN KEY ("packageId") REFERENCES "SubscriptionPackage"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SubscriptionPackageCategory" ADD CONSTRAINT "SubscriptionPackageCategory_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "ExamCategory"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SubscriptionPlan" ADD CONSTRAINT "SubscriptionPlan_packageId_fkey" FOREIGN KEY ("packageId") REFERENCES "SubscriptionPackage"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SubscriptionPlan" ADD CONSTRAINT "SubscriptionPlan_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SubscriptionPlanExam" ADD CONSTRAINT "SubscriptionPlanExam_planId_fkey" FOREIGN KEY ("planId") REFERENCES "SubscriptionPlan"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SubscriptionPlanExam" ADD CONSTRAINT "SubscriptionPlanExam_examId_fkey" FOREIGN KEY ("examId") REFERENCES "Exam"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SubscriptionPlanCategory" ADD CONSTRAINT "SubscriptionPlanCategory_planId_fkey" FOREIGN KEY ("planId") REFERENCES "SubscriptionPlan"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SubscriptionPlanCategory" ADD CONSTRAINT "SubscriptionPlanCategory_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "ExamCategory"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SubscriptionPlanBillingMethod" ADD CONSTRAINT "SubscriptionPlanBillingMethod_planId_fkey" FOREIGN KEY ("planId") REFERENCES "SubscriptionPlan"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CustomerSubscription" ADD CONSTRAINT "CustomerSubscription_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CustomerSubscription" ADD CONSTRAINT "CustomerSubscription_planId_fkey" FOREIGN KEY ("planId") REFERENCES "SubscriptionPlan"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SubscriptionTrial" ADD CONSTRAINT "SubscriptionTrial_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SubscriptionTrial" ADD CONSTRAINT "SubscriptionTrial_packageId_fkey" FOREIGN KEY ("packageId") REFERENCES "SubscriptionPackage"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SubscriptionTrial" ADD CONSTRAINT "SubscriptionTrial_planId_fkey" FOREIGN KEY ("planId") REFERENCES "SubscriptionPlan"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CustomerEntitlement" ADD CONSTRAINT "CustomerEntitlement_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CustomerEntitlement" ADD CONSTRAINT "CustomerEntitlement_examId_fkey" FOREIGN KEY ("examId") REFERENCES "Exam"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CustomerEntitlement" ADD CONSTRAINT "CustomerEntitlement_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "ExamCategory"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CustomerEntitlement" ADD CONSTRAINT "CustomerEntitlement_subscriptionId_fkey" FOREIGN KEY ("subscriptionId") REFERENCES "CustomerSubscription"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CustomerEntitlement" ADD CONSTRAINT "CustomerEntitlement_trialId_fkey" FOREIGN KEY ("trialId") REFERENCES "SubscriptionTrial"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CustomerEntitlement" ADD CONSTRAINT "CustomerEntitlement_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SubscriptionPaymentTransaction" ADD CONSTRAINT "SubscriptionPaymentTransaction_subscriptionId_fkey" FOREIGN KEY ("subscriptionId") REFERENCES "CustomerSubscription"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BillingConsent" ADD CONSTRAINT "BillingConsent_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BillingConsent" ADD CONSTRAINT "BillingConsent_subscriptionId_fkey" FOREIGN KEY ("subscriptionId") REFERENCES "CustomerSubscription"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Exactly one entitlement scope is allowed (a single exam or a whole category).
ALTER TABLE "CustomerEntitlement" ADD CONSTRAINT "CustomerEntitlement_exactly_one_scope_check"
  CHECK (("examId" IS NOT NULL) <> ("categoryId" IS NOT NULL));

-- Add only missing exam categories; existing category and content rows are preserved.
INSERT INTO "ExamCategory" ("id", "code", "name", "isActive", "createdAt", "updatedAt") VALUES
('10000000-0000-4000-8000-000000000007', 'ACCOUNTS_TEST_HIGHER', 'Account Test Higher', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
('10000000-0000-4000-8000-000000000008', 'ACCOUNTS_TEST_LOWER', 'Account Test Lower', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
('10000000-0000-4000-8000-000000000009', 'ATTENDERS_ELIGIBILITY', 'Attenders Eligibility Test', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
('10000000-0000-4000-8000-000000000010', 'KER', 'KER', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
('10000000-0000-4000-8000-000000000011', 'EXECUTIVE', 'Executive', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
ON CONFLICT ("code") DO NOTHING;

INSERT INTO "SubscriptionPackage" ("id", "code", "name", "isActive", "createdAt", "updatedAt") VALUES
('20000000-0000-4000-8000-000000000001', 'MOP', 'MOP', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
('20000000-0000-4000-8000-000000000002', 'ACCOUNT_TEST_HIGHER_LOWER', 'Account Test Higher & Lower', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
('20000000-0000-4000-8000-000000000003', 'ATTENDERS_ELIGIBILITY', 'Attenders Eligibility Test', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
('20000000-0000-4000-8000-000000000004', 'KER', 'KER', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
('20000000-0000-4000-8000-000000000005', 'EXECUTIVE', 'Executive', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
ON CONFLICT ("code") DO NOTHING;

INSERT INTO "SubscriptionPlan" ("id", "packageId", "version", "regularPricePaise", "offerPricePaise", "accessDurationDays", "trialDurationHours", "trialEnabled", "promoStartsAt", "isCurrent", "createdAt") VALUES
('30000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001', 1, 12900, 9900, 60, 24, true, CURRENT_TIMESTAMP, true, CURRENT_TIMESTAMP),
('30000000-0000-4000-8000-000000000002', '20000000-0000-4000-8000-000000000002', 1, 24900, 19900, 60, 24, true, CURRENT_TIMESTAMP, true, CURRENT_TIMESTAMP),
('30000000-0000-4000-8000-000000000003', '20000000-0000-4000-8000-000000000003', 1, 14900, 11900, 60, 24, true, CURRENT_TIMESTAMP, true, CURRENT_TIMESTAMP),
('30000000-0000-4000-8000-000000000004', '20000000-0000-4000-8000-000000000004', 1, 14900, 11900, 60, 24, true, CURRENT_TIMESTAMP, true, CURRENT_TIMESTAMP),
('30000000-0000-4000-8000-000000000005', '20000000-0000-4000-8000-000000000005', 1, 14900, 11900, 60, 24, true, CURRENT_TIMESTAMP, true, CURRENT_TIMESTAMP)
ON CONFLICT ("packageId", "version") DO NOTHING;

INSERT INTO "SubscriptionPackageCategory" ("packageId", "categoryId") VALUES
('20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000005'),
('20000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000007'),
('20000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000008'),
('20000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-000000000009'),
('20000000-0000-4000-8000-000000000004', '10000000-0000-4000-8000-000000000010'),
('20000000-0000-4000-8000-000000000005', '10000000-0000-4000-8000-000000000011')
ON CONFLICT DO NOTHING;

INSERT INTO "SubscriptionPlanCategory" ("planId", "categoryId") VALUES
('30000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000005'),
('30000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000007'),
('30000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000008'),
('30000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-000000000009'),
('30000000-0000-4000-8000-000000000004', '10000000-0000-4000-8000-000000000010'),
('30000000-0000-4000-8000-000000000005', '10000000-0000-4000-8000-000000000011')
ON CONFLICT DO NOTHING;

INSERT INTO "SubscriptionPlanBillingMethod" ("id", "planId", "mode", "isEnabled") VALUES
('40000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-000000000001', 'ONE_TIME', true), ('40000000-0000-4000-8000-000000000002', '30000000-0000-4000-8000-000000000001', 'AUTO_RENEW', true),
('40000000-0000-4000-8000-000000000003', '30000000-0000-4000-8000-000000000002', 'ONE_TIME', true), ('40000000-0000-4000-8000-000000000004', '30000000-0000-4000-8000-000000000002', 'AUTO_RENEW', true),
('40000000-0000-4000-8000-000000000005', '30000000-0000-4000-8000-000000000003', 'ONE_TIME', true), ('40000000-0000-4000-8000-000000000006', '30000000-0000-4000-8000-000000000003', 'AUTO_RENEW', true),
('40000000-0000-4000-8000-000000000007', '30000000-0000-4000-8000-000000000004', 'ONE_TIME', true), ('40000000-0000-4000-8000-000000000008', '30000000-0000-4000-8000-000000000004', 'AUTO_RENEW', true),
('40000000-0000-4000-8000-000000000009', '30000000-0000-4000-8000-000000000005', 'ONE_TIME', true), ('40000000-0000-4000-8000-000000000010', '30000000-0000-4000-8000-000000000005', 'AUTO_RENEW', true)
ON CONFLICT ("planId", "mode") DO NOTHING;
