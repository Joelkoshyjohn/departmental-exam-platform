import { BadRequestException, ConflictException, Injectable, ServiceUnavailableException } from "@nestjs/common";
import { createHash, createHmac, randomInt, timingSafeEqual } from "node:crypto";
import { Prisma } from "../generated/prisma/client";
import { PrismaService } from "../prisma/prisma.service";

export interface MobileOtpDeliveryPort { send(phoneNumber: string, code: string): Promise<void>; }

@Injectable()
export class ConfiguredMobileOtpDeliveryService implements MobileOtpDeliveryPort {
  async send(phoneNumber: string, code: string): Promise<void> {
    const endpoint = process.env.MOBILE_OTP_ENDPOINT;
    const apiKey = process.env.MOBILE_OTP_API_KEY;
    const sender = process.env.MOBILE_OTP_SENDER;
    if (!endpoint || !apiKey || !sender) throw new ServiceUnavailableException("Mobile verification is not configured");
    let endpointUrl: URL;
    try { endpointUrl = new URL(endpoint); } catch { throw new ServiceUnavailableException("Mobile verification is not configured"); }
    if (process.env.NODE_ENV === "production" && endpointUrl.protocol !== "https:") throw new ServiceUnavailableException("Mobile verification provider must use HTTPS");
    let response: Response;
    try {
      response = await fetch(endpointUrl, { method: "POST", headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" }, body: JSON.stringify({ to: phoneNumber, from: sender, message: `Your verification code is ${code}` }), signal: AbortSignal.timeout(8000) });
    } catch { throw new ServiceUnavailableException("Mobile verification delivery is unavailable"); }
    if (!response.ok) throw new ServiceUnavailableException("Mobile verification delivery is unavailable");
  }
}

@Injectable()
export class MobileIdentityService {
  constructor(private readonly prisma: PrismaService, private readonly delivery: ConfiguredMobileOtpDeliveryService) {}

  async requestVerification(userId: string, phoneNumber: string, clientIp: string) {
    if (!/^\+[1-9]\d{7,14}$/.test(phoneNumber)) throw new BadRequestException("Phone number must use E.164 format");
    const phoneHash = this.hashIdentity(phoneNumber);
    const existing = await this.prisma.verifiedMobileIdentity.findUnique({ where: { phoneHash }, select: { userId: true } });
    if (existing && existing.userId !== userId) throw new ConflictException("This mobile identity cannot be used");
    await this.consumeRateLimit([`ip:${clientIp}`, `phone:${phoneHash}`]);
    const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
    const codeHash = this.hashOtp(phoneHash, code);
    const challenge = await this.prisma.mobileOtpChallenge.create({ data: { userId, phoneHash, codeHash, expiresAt: new Date(Date.now() + 10 * 60_000) }, select: { id: true } });
    try { await this.delivery.send(phoneNumber, code); }
    catch (error) {
      await this.prisma.mobileOtpChallenge.update({ where: { id: challenge.id }, data: { consumedAt: new Date() } });
      throw error;
    }
    return { message: "If mobile verification is available, a code has been sent", expiresInSeconds: 600 };
  }

  async confirmVerification(userId: string, phoneNumber: string, code: string) {
    const phoneHash = this.hashIdentity(phoneNumber);
    const result = await this.prisma.$transaction(async tx => {
      const challenge = await tx.mobileOtpChallenge.findFirst({ where: { userId, phoneHash, consumedAt: null }, orderBy: { createdAt: "desc" } });
      if (!challenge) return "invalid" as const;
      await tx.$queryRaw(Prisma.sql`SELECT "id" FROM "MobileOtpChallenge" WHERE "id" = ${challenge.id}::uuid FOR UPDATE`);
      const current = await tx.mobileOtpChallenge.findUnique({ where: { id: challenge.id } });
      if (!current || current.consumedAt || current.expiresAt <= new Date() || current.attempts >= 5) return "invalid" as const;
      const bump = await tx.mobileOtpChallenge.updateMany({ where: { id: current.id, consumedAt: null, attempts: { lt: 5 } }, data: { attempts: { increment: 1 } } });
      if (bump.count !== 1) return "invalid" as const;
      const actual = Buffer.from(this.hashOtp(phoneHash, code), "hex"); const expected = Buffer.from(current.codeHash, "hex");
      if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return "invalid" as const;
      const now = new Date();
      await tx.mobileOtpChallenge.update({ where: { id: current.id }, data: { consumedAt: now } });
      const owner = await tx.verifiedMobileIdentity.findUnique({ where: { phoneHash }, select: { userId: true } });
      if (owner && owner.userId !== userId) return "identity-conflict" as const;
      await tx.verifiedMobileIdentity.upsert({ where: { userId }, create: { userId, phoneHash, verifiedAt: now }, update: { phoneHash, verifiedAt: now } });
      return "verified" as const;
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    if (result === "identity-conflict") throw new ConflictException("This mobile identity cannot be used");
    if (result !== "verified") throw new BadRequestException("Verification code is invalid or expired");
    return { verified: true };
  }

  hashIdentity(phoneNumber: string) { return createHmac("sha256", requiredSecret("MOBILE_IDENTITY_HASH_KEY")).update(phoneNumber).digest("hex"); }

  private hashOtp(phoneHash: string, code: string) { return createHmac("sha256", requiredSecret("MOBILE_OTP_HASH_KEY")).update(`${phoneHash}:${code}`).digest("hex"); }

  private async consumeRateLimit(keys: string[]) {
    const now = new Date(); const windowStartedAt = new Date(Math.floor(now.getTime() / 3_600_000) * 3_600_000);
    for (const key of keys) {
      const keyHash = createHash("sha256").update(key).digest("hex");
      const allowed = await this.prisma.$transaction(async tx => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${keyHash}))`;
        const current = await tx.mobileOtpRateLimit.findUnique({ where: { keyHash_windowStartedAt: { keyHash, windowStartedAt } } });
        if ((current?.attempts ?? 0) >= 3) return false;
        await tx.mobileOtpRateLimit.upsert({ where: { keyHash_windowStartedAt: { keyHash, windowStartedAt } }, create: { keyHash, windowStartedAt, attempts: 1 }, update: { attempts: { increment: 1 } } });
        return true;
      });
      if (!allowed) throw new BadRequestException("Too many verification requests");
    }
  }
}

function requiredSecret(name: string) {
  const value = process.env[name];
  if (!value || value.length < 32) throw new ServiceUnavailableException(`${name} must be configured with at least 32 characters`);
  return value;
}
