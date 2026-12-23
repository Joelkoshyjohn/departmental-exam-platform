import { Injectable } from "@nestjs/common";
import { SubscriptionBillingMode } from "../generated/prisma/client";

export interface OneTimePaymentGateway {
  createPaymentIntent(input: { amountPaise: number; currency: "INR"; subscriptionId: string; idempotencyKey: string }): Promise<{ gateway: string; gatewayRef: string }>;
  verifyPayment(input: { gatewayRef: string; payload: unknown; signature: string }): Promise<{ verified: boolean; settledAt?: Date }>;
}

export interface RecurringMandateGateway {
  createMandate(input: { amountPaise: number; currency: "INR"; subscriptionId: string; customerId: string; consentId: string }): Promise<{ gateway: string; mandateRef: string }>;
  cancelMandate(input: { mandateRef: string }): Promise<boolean>;
  verifyRenewal(input: { gatewayRef: string; payload: unknown; signature: string }): Promise<{ verified: boolean; settledAt?: Date }>;
}

@Injectable()
export class PaymentGatewayReadiness {
  readonly supportedModes = [SubscriptionBillingMode.ONE_TIME, SubscriptionBillingMode.AUTO_RENEW];
  // Keeps older readiness consumers aligned with the TEST-only provider gate.
  get configured() { return process.env.RAZORPAY_MODE === "TEST" && /^rzp_test_[A-Za-z0-9]+$/.test(process.env.RAZORPAY_KEY_ID ?? "") && !!process.env.RAZORPAY_KEY_SECRET?.trim(); }
}
