ALTER TABLE "CustomerSubscription"
  ADD COLUMN "gatewayPlanId" VARCHAR(255),
  ADD COLUMN "gatewaySubscriptionId" VARCHAR(255);
CREATE UNIQUE INDEX "CustomerSubscription_gatewaySubscriptionId_key" ON "CustomerSubscription"("gatewaySubscriptionId");

ALTER TABLE "CustomerEntitlement" ADD COLUMN "paymentTransactionId" UUID;
ALTER TABLE "SubscriptionPaymentTransaction"
  ADD COLUMN "gatewayOrderId" VARCHAR(255),
  ADD COLUMN "gatewayPaymentId" VARCHAR(255),
  ADD COLUMN "capturedAt" TIMESTAMP(3),
  ADD COLUMN "refundedAt" TIMESTAMP(3),
  ADD COLUMN "failureCode" VARCHAR(100);
CREATE UNIQUE INDEX "SubscriptionPaymentTransaction_gatewayOrderId_key" ON "SubscriptionPaymentTransaction"("gatewayOrderId");
CREATE UNIQUE INDEX "SubscriptionPaymentTransaction_gatewayPaymentId_key" ON "SubscriptionPaymentTransaction"("gatewayPaymentId");
CREATE INDEX "CustomerEntitlement_paymentTransactionId_idx" ON "CustomerEntitlement"("paymentTransactionId");

CREATE TABLE "BillingMethodConfiguration" (
  "mode" "SubscriptionBillingMode" NOT NULL,
  "isEnabled" BOOLEAN NOT NULL DEFAULT false,
  "updatedById" UUID,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "BillingMethodConfiguration_pkey" PRIMARY KEY ("mode")
);

CREATE TABLE "RazorpayWebhookEvent" (
  "id" UUID NOT NULL,
  "eventId" VARCHAR(255) NOT NULL,
  "eventType" VARCHAR(120) NOT NULL,
  "payloadHash" CHAR(64) NOT NULL,
  "providerOrderId" VARCHAR(255),
  "providerPaymentId" VARCHAR(255),
  "providerSubscriptionId" VARCHAR(255),
  "processedAt" TIMESTAMP(3),
  "outcome" VARCHAR(40) NOT NULL DEFAULT 'RECEIVED',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "RazorpayWebhookEvent_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "RazorpayWebhookEvent_eventId_key" ON "RazorpayWebhookEvent"("eventId");
CREATE INDEX "RazorpayWebhookEvent_eventType_createdAt_idx" ON "RazorpayWebhookEvent"("eventType", "createdAt");

ALTER TABLE "BillingMethodConfiguration" ADD CONSTRAINT "BillingMethodConfiguration_updatedById_fkey" FOREIGN KEY ("updatedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "CustomerEntitlement" ADD CONSTRAINT "CustomerEntitlement_paymentTransactionId_fkey" FOREIGN KEY ("paymentTransactionId") REFERENCES "SubscriptionPaymentTransaction"("id") ON DELETE RESTRICT ON UPDATE CASCADE;