import assert from "node:assert/strict";
import { ServiceUnavailableException } from "@nestjs/common";
import { test } from "node:test";
import { ConfiguredMobileOtpDeliveryService } from "./mobile-identity.service";

test("mobile OTP delivery fails closed when a provider is not configured", async () => {
  const keys = ["MOBILE_OTP_ENDPOINT", "MOBILE_OTP_API_KEY", "MOBILE_OTP_SENDER"] as const;
  const original = keys.map((key) => process.env[key]);
  delete process.env.MOBILE_OTP_ENDPOINT;
  delete process.env.MOBILE_OTP_API_KEY;
  delete process.env.MOBILE_OTP_SENDER;
  try {
    await assert.rejects(() => new ConfiguredMobileOtpDeliveryService().send("+15551234567", "123456"), ServiceUnavailableException);
  } finally {
    keys.forEach((key, index) => { if (original[index] === undefined) delete process.env[key]; else process.env[key] = original[index]; });
  }
});

test("production mobile OTP delivery rejects a plaintext provider endpoint", async () => {
  const previous = [process.env.NODE_ENV, process.env.MOBILE_OTP_ENDPOINT, process.env.MOBILE_OTP_API_KEY, process.env.MOBILE_OTP_SENDER];
  process.env.NODE_ENV = "production";
  process.env.MOBILE_OTP_ENDPOINT = "http://sms.example.test/send";
  process.env.MOBILE_OTP_API_KEY = "test-provider-key";
  process.env.MOBILE_OTP_SENDER = "test-sender";
  try {
    await assert.rejects(() => new ConfiguredMobileOtpDeliveryService().send("+15551234567", "123456"), ServiceUnavailableException);
  } finally {
    ["NODE_ENV", "MOBILE_OTP_ENDPOINT", "MOBILE_OTP_API_KEY", "MOBILE_OTP_SENDER"].forEach((key, index) => {
      if (previous[index] === undefined) delete process.env[key]; else process.env[key] = previous[index]!;
    });
  }
});
