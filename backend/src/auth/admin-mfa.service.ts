import { BadRequestException, ForbiddenException, Injectable, Logger, type OnModuleInit, ServiceUnavailableException } from "@nestjs/common";
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { generateSecret, generateURI } from "otplib";
import { verifyTotp } from "./totp";
import { AdminMfaChallengePurpose, AdminAuditActorType, Role } from "../generated/prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import { hashSecret, sessionTtlMs } from "./auth-cookies";

const challengeTtl = 5 * 60_000;
const maxAttempts = 5;
const recoveryCount = 10;
const issuer = "Departmental Exam Platform";

@Injectable()
export class AdminMfaService implements OnModuleInit {
  private readonly logger = new Logger(AdminMfaService.name);

  constructor(private readonly prisma: PrismaService) {}

  onModuleInit() {
    if (!this.encryptionConfigured()) {
      const issue = process.env.ADMIN_MFA_ENCRYPTION_KEY ? "must be a base64-encoded 32-byte key" : "is missing";
      this.logger.warn(`Administrator MFA unavailable: ADMIN_MFA_ENCRYPTION_KEY ${issue}.`);
    }
  }

  encryptionConfigured(): boolean { return this.readKey() !== null; }

  async beginLogin(user: { id: string; email: string; role: Role; mfaEnabledAt: Date | null; mfaSecretEncrypted: string | null; mfaEnrollmentAuthorizedAt: Date | null }) {
    this.key();
    const enabled = Boolean(user.mfaEnabledAt && user.mfaSecretEncrypted);
    const authorized = user.mfaEnrollmentAuthorizedAt && Date.now() - user.mfaEnrollmentAuthorizedAt.getTime() < 24 * 60 * 60_000;
    if (!enabled && !authorized) throw new ForbiddenException("Administrator MFA enrollment is required");
    const purpose = enabled ? AdminMfaChallengePurpose.LOGIN : AdminMfaChallengePurpose.ENROLLMENT;
    const challengeToken = randomBytes(32).toString("base64url");
    const expiresAt = new Date(Date.now() + challengeTtl);
    await this.prisma.adminMfaChallenge.upsert({
      where: { userId_purpose: { userId: user.id, purpose } },
      create: { userId: user.id, purpose, tokenHash: hashSecret(challengeToken), expiresAt },
      update: { tokenHash: hashSecret(challengeToken), expiresAt, attempts: 0, consumedAt: null, pendingSecretEncrypted: null },
    });
    return { mfaRequired: true as const, purpose, challengeToken, expiresAt };
  }

  async startEnrollment(challengeToken: string, remote?: { userAgent?: string }) {
    const challenge = await this.challenge(challengeToken, AdminMfaChallengePurpose.ENROLLMENT);
    if (!challenge.user.mfaEnrollmentAuthorizedAt || Date.now() - challenge.user.mfaEnrollmentAuthorizedAt.getTime() >= 24 * 60 * 60_000) throw new ForbiddenException();
    if (challenge.pendingSecretEncrypted) throw new BadRequestException("Enrollment has already started");
    const secret = generateSecret();
    const encrypted = this.encrypt(secret);
    const saved = await this.prisma.adminMfaChallenge.updateMany({
      where: { id: challenge.id, consumedAt: null, expiresAt: { gt: new Date() }, attempts: { lt: maxAttempts }, pendingSecretEncrypted: null },
      data: { pendingSecretEncrypted: encrypted },
    });
    if (saved.count !== 1) throw new BadRequestException("MFA challenge is invalid or expired");
    return { secret, otpauthUri: generateURI({ issuer, label: challenge.user.email, secret }), expiresAt: challenge.expiresAt };
  }

  async confirmEnrollment(token: string, code: string) {
    const challenge = await this.challenge(token, AdminMfaChallengePurpose.ENROLLMENT);
    if (!challenge.pendingSecretEncrypted) throw new BadRequestException("MFA enrollment has not started");
    const secret = this.decrypt(challenge.pendingSecretEncrypted);
    const verified = await verifyTotp(secret, code);
    const step = Math.floor(Date.now() / 30_000) + (verified.valid ? verified.delta : 0);
    return this.complete(challenge, verified.valid, async (tx) => {
      const updated = await tx.user.updateMany({ where: { id: challenge.userId, role: { in: [Role.ADMIN, Role.SUPER_ADMIN] }, emailVerifiedAt: { not: null }, mfaEnabledAt: null, mfaEnrollmentAuthorizedAt: { not: null } }, data: { mfaSecretEncrypted: challenge.pendingSecretEncrypted!, mfaEnabledAt: new Date(), mfaLastUsedStep: BigInt(step), mfaEnrollmentAuthorizedAt: null } });
      if (updated.count !== 1) throw new ForbiddenException("MFA enrollment is no longer authorized");
      await tx.adminMfaRecoveryCode.deleteMany({ where: { userId: challenge.userId } });
      const codes = Array.from({ length: recoveryCount }, () => randomBytes(12).toString("hex").toUpperCase());
      await tx.adminMfaRecoveryCode.createMany({ data: codes.map((code) => ({ userId: challenge.userId, codeHash: hashSecret(code) })) });
      await tx.adminAuditLog.create({ data: { actorType: AdminAuditActorType.USER, actorUserId: challenge.userId, targetUserId: challenge.userId, action: "admin.mfa.enrolled" } });
      return { recoveryCodes: codes };
    }, step);
  }

  async verifyLogin(token: string, code: string) {
    const challenge = await this.challenge(token, AdminMfaChallengePurpose.LOGIN);
    if (!challenge.user.mfaSecretEncrypted || !challenge.user.mfaEnabledAt) throw new ForbiddenException();
    const secret = this.decrypt(challenge.user.mfaSecretEncrypted);
    const result = await verifyTotp(secret, code, challenge.user.mfaLastUsedStep === null ? undefined : Number(challenge.user.mfaLastUsedStep));
    const step = Math.floor(Date.now() / 30_000) + (result.valid ? result.delta : 0);
    return this.complete(challenge, result.valid, async (tx) => {
      const updated = await tx.user.updateMany({ where: { id: challenge.userId, mfaLastUsedStep: challenge.user.mfaLastUsedStep }, data: { mfaLastUsedStep: BigInt(step) } });
      if (updated.count !== 1) throw new BadRequestException("Authenticator code was already used");
      await tx.adminAuditLog.create({ data: { actorType: AdminAuditActorType.USER, actorUserId: challenge.userId, targetUserId: challenge.userId, action: "admin.mfa.login" } });
      return {};
    }, step);
  }

  async recover(token: string, code: string) {
    const challenge = await this.challenge(token, AdminMfaChallengePurpose.LOGIN);
    const exists = await this.prisma.adminMfaRecoveryCode.findFirst({ where: { userId: challenge.userId, codeHash: hashSecret(code.trim().toUpperCase()) }, select: { id: true } });
    if (!exists) return this.complete(challenge, false, async () => ({}));
    return this.complete(challenge, true, async (tx) => {
      const consumed = await tx.adminMfaRecoveryCode.deleteMany({ where: { userId: challenge.userId, codeHash: hashSecret(code.trim().toUpperCase()) } });
      if (consumed.count !== 1) return false;
      await tx.adminAuditLog.create({ data: { actorType: AdminAuditActorType.USER, actorUserId: challenge.userId, targetUserId: challenge.userId, action: "admin.mfa.recovery_used" } });
      return {};
    });
  }

  private async complete<T>(challenge: any, valid: boolean, action: (tx: any) => Promise<T>, _step?: number): Promise<T & { sessionToken: string; csrfToken: string; expiresAt: Date; user: any }> {
    const now = new Date();
    if (!valid) {
      const failed = await this.prisma.adminMfaChallenge.updateMany({ where: { id: challenge.id, consumedAt: null, expiresAt: { gt: now }, attempts: { lt: maxAttempts } }, data: { attempts: { increment: 1 }, ...(challenge.attempts + 1 >= maxAttempts ? { consumedAt: now } : {}) } });
      if (failed.count !== 1) throw new BadRequestException("MFA challenge is invalid or expired");
      throw new BadRequestException("Authenticator code is invalid");
    }
    const sessionToken = randomBytes(32).toString("base64url");
    const csrfToken = randomBytes(32).toString("base64url");
    const result = await this.prisma.$transaction(async (tx) => {
      const claimed = await tx.adminMfaChallenge.updateMany({ where: { id: challenge.id, consumedAt: null, expiresAt: { gt: now }, attempts: { lt: maxAttempts } }, data: { attempts: { increment: 1 }, ...(valid ? { consumedAt: now } : {}) } });
      if (claimed.count !== 1) throw new BadRequestException("MFA challenge is invalid or expired");
      const extra = await action(tx);
      if (extra === false) return { failed: true as const };
      if (challenge.purpose === AdminMfaChallengePurpose.ENROLLMENT) await tx.session.updateMany({ where: { userId: challenge.userId, revokedAt: null }, data: { revokedAt: now } });
      const user = await tx.user.findUniqueOrThrow({ where: { id: challenge.userId }, select: { id: true, name: true, email: true, role: true, emailVerifiedAt: true } });
      const expiresAt = new Date(now.getTime() + sessionTtlMs());
      await tx.session.create({ data: { userId: user.id, tokenHash: hashSecret(sessionToken), csrfTokenHash: hashSecret(csrfToken), expiresAt, mfaVerifiedAt: now } });
      return { ...extra, user, expiresAt };
    });
    if ("failed" in result) throw new BadRequestException("Recovery code is invalid or has already been used");
    return { ...result, sessionToken, csrfToken };
  }

  private async challenge(token: string, purpose: AdminMfaChallengePurpose): Promise<any> {
    this.key();
    const challenge = await this.prisma.adminMfaChallenge.findUnique({
      where: { tokenHash: hashSecret(token) },
      include: { user: { select: { id: true, email: true, role: true, emailVerifiedAt: true, mfaEnabledAt: true, mfaSecretEncrypted: true, mfaLastUsedStep: true, mfaEnrollmentAuthorizedAt: true } } },
    });
    if (!challenge || challenge.purpose !== purpose || challenge.consumedAt || challenge.expiresAt <= new Date() || challenge.attempts >= maxAttempts || (challenge.user.role !== Role.ADMIN && challenge.user.role !== Role.SUPER_ADMIN) || !challenge.user.emailVerifiedAt) throw new BadRequestException("MFA challenge is invalid or expired");
    return challenge;
  }

  private key(): Buffer {
    const key = this.readKey();
    if (!key) throw new ServiceUnavailableException("Administrator MFA is unavailable");
    return key;
  }

  private readKey(): Buffer | null {
    const value = process.env.ADMIN_MFA_ENCRYPTION_KEY;
    if (!value) return null;
    const key = Buffer.from(value, "base64");
    const canonical = key.toString("base64");
    return key.length === 32 && (value === canonical || value === canonical.slice(0, -1)) ? key : null;
  }

  private encrypt(plain: string): string {
    const iv = randomBytes(12); const cipher = createCipheriv("aes-256-gcm", this.key(), iv);
    const encrypted = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
    return `v1.${iv.toString("base64url")}.${cipher.getAuthTag().toString("base64url")}.${encrypted.toString("base64url")}`;
  }
  private decrypt(value: string): string {
    try { const [version, iv, tag, data] = value.split("."); if (version !== "v1" || !iv || !tag || !data) throw new Error(); const decipher = createDecipheriv("aes-256-gcm", this.key(), Buffer.from(iv, "base64url")); decipher.setAuthTag(Buffer.from(tag, "base64url")); return Buffer.concat([decipher.update(Buffer.from(data, "base64url")), decipher.final()]).toString("utf8"); } catch { throw new ServiceUnavailableException("Administrator MFA credential is unavailable"); }
  }
}
