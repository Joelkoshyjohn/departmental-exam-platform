CREATE TYPE "PaymentRefundStatus" AS ENUM ('REQUESTED', 'PROCESSING', 'PROCESSED', 'FAILED');
CREATE TYPE "BillingNotificationType" AS ENUM ('TRIAL_EXPIRING', 'PAYMENT_SUCCEEDED', 'PAYMENT_FAILED', 'SUBSCRIPTION_EXPIRING', 'SUBSCRIPTION_EXPIRED', 'AUTOPAY_RENEWAL_UPCOMING', 'AUTOPAY_RENEWAL_SUCCEEDED', 'AUTOPAY_RENEWAL_FAILED', 'AUTOPAY_CANCELLED', 'REFUND_STATUS');
CREATE TYPE "BillingNotificationStatus" AS ENUM ('PENDING', 'PROCESSING', 'SENT', 'FAILED');

ALTER TABLE "SubscriptionPaymentTransaction"
  ADD COLUMN "paymentMethod" VARCHAR(80),
  ADD COLUMN "amountRefundedPaise" INTEGER NOT NULL DEFAULT 0;

CREATE TABLE "PaymentRefund" (
  "id" UUID NOT NULL,
  "paymentTransactionId" UUID NOT NULL,
  "amountPaise" INTEGER NOT NULL,
  "reason" VARCHAR(1000) NOT NULL,
  "status" "PaymentRefundStatus" NOT NULL DEFAULT 'REQUESTED',
  "receipt" VARCHAR(40) NOT NULL,
  "gatewayRefundId" VARCHAR(255),
  "providerStatus" VARCHAR(40),
  "requestedById" UUID NOT NULL,
  "approvedById" UUID,
  "requestedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "approvedAt" TIMESTAMP(3),
  "processedAt" TIMESTAMP(3),
  "failureCode" VARCHAR(100),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "PaymentRefund_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "PaymentRefund_paymentTransactionId_fkey" FOREIGN KEY ("paymentTransactionId") REFERENCES "SubscriptionPaymentTransaction"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "PaymentRefund_receipt_key" ON "PaymentRefund"("receipt");
CREATE UNIQUE INDEX "PaymentRefund_gatewayRefundId_key" ON "PaymentRefund"("gatewayRefundId");
CREATE INDEX "PaymentRefund_paymentTransactionId_status_idx" ON "PaymentRefund"("paymentTransactionId", "status");
CREATE INDEX "PaymentRefund_status_createdAt_idx" ON "PaymentRefund"("status", "createdAt");

CREATE TABLE "BillingNotification" (
  "id" UUID NOT NULL,
  "customerId" UUID NOT NULL,
  "type" "BillingNotificationType" NOT NULL,
  "dedupeKey" VARCHAR(255) NOT NULL,
  "title" VARCHAR(200) NOT NULL,
  "message" VARCHAR(2000) NOT NULL,
  "subscriptionId" UUID,
  "paymentTransactionId" UUID,
  "status" "BillingNotificationStatus" NOT NULL DEFAULT 'PENDING',
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "nextAttemptAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "sentAt" TIMESTAMP(3),
  "readAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "BillingNotification_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "BillingNotification_dedupeKey_key" ON "BillingNotification"("dedupeKey");
CREATE INDEX "BillingNotification_customerId_createdAt_idx" ON "BillingNotification"("customerId", "createdAt");
CREATE INDEX "BillingNotification_status_nextAttemptAt_idx" ON "BillingNotification"("status", "nextAttemptAt");

CREATE TABLE "FinancialReconciliationRun" (
  "id" UUID NOT NULL,
  "from" TIMESTAMP(3) NOT NULL,
  "to" TIMESTAMP(3) NOT NULL,
  "status" VARCHAR(32) NOT NULL DEFAULT 'RUNNING',
  "startedById" UUID NOT NULL,
  "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "finishedAt" TIMESTAMP(3),
  "summary" JSONB,
  "errorCode" VARCHAR(100),
  CONSTRAINT "FinancialReconciliationRun_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "FinancialReconciliationRun_startedAt_idx" ON "FinancialReconciliationRun"("startedAt");

CREATE TABLE "FinancialReconciliationItem" (
  "id" UUID NOT NULL,
  "runId" UUID NOT NULL,
  "paymentTransactionId" UUID,
  "gatewayEntityId" VARCHAR(255),
  "kind" VARCHAR(40) NOT NULL,
  "localAmountPaise" INTEGER,
  "providerAmountPaise" INTEGER,
  "details" JSONB,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "FinancialReconciliationItem_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "FinancialReconciliationItem_runId_fkey" FOREIGN KEY ("runId") REFERENCES "FinancialReconciliationRun"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "FinancialReconciliationItem_runId_kind_idx" ON "FinancialReconciliationItem"("runId", "kind");
CREATE INDEX "FinancialReconciliationItem_paymentTransactionId_idx" ON "FinancialReconciliationItem"("paymentTransactionId");
ALTER TABLE "PaymentRefund"
  ADD CONSTRAINT "PaymentRefund_requestedById_fkey" FOREIGN KEY ("requestedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "PaymentRefund_approvedById_fkey" FOREIGN KEY ("approvedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "BillingNotification"
  ADD CONSTRAINT "BillingNotification_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "BillingNotification_subscriptionId_fkey" FOREIGN KEY ("subscriptionId") REFERENCES "CustomerSubscription"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "BillingNotification_paymentTransactionId_fkey" FOREIGN KEY ("paymentTransactionId") REFERENCES "SubscriptionPaymentTransaction"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "FinancialReconciliationRun"
  ADD CONSTRAINT "FinancialReconciliationRun_startedById_fkey" FOREIGN KEY ("startedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "FinancialReconciliationItem"
  ADD CONSTRAINT "FinancialReconciliationItem_paymentTransactionId_fkey" FOREIGN KEY ("paymentTransactionId") REFERENCES "SubscriptionPaymentTransaction"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
