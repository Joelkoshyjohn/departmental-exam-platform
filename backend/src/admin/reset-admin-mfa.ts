import "dotenv/config";
import { createInterface } from "node:readline/promises";
import { stdin, stdout } from "node:process";
import { AdminAuditActorType, Role } from "../generated/prisma/client";
import { PrismaService } from "../prisma/prisma.service";

async function main(): Promise<void> {
  if (!stdin.isTTY || !stdout.isTTY) throw new Error("Run this command from an interactive server-operator terminal");
  const prisma = new PrismaService();
  const prompt = createInterface({ input: stdin, output: stdout });
  try {
    await prisma.$connect();
    const email = (await prompt.question("Verified administrator email for MFA reset: ")).trim().toLowerCase();
    const user = await prisma.user.findUnique({ where: { email }, select: { id: true, email: true, role: true, emailVerifiedAt: true } });
    if (!user || !user.emailVerifiedAt || (user.role !== Role.ADMIN && user.role !== Role.SUPER_ADMIN)) throw new Error("No verified administrator can be reset");
    if ((await prompt.question(`Type RESET MFA ${email} to confirm: `)) !== `RESET MFA ${email}`) throw new Error("Confirmation did not match");
    const now = new Date();
    await prisma.$transaction(async (tx) => {
      await tx.adminMfaChallenge.deleteMany({ where: { userId: user.id } });
      await tx.adminMfaRecoveryCode.deleteMany({ where: { userId: user.id } });
      await tx.session.updateMany({ where: { userId: user.id, revokedAt: null }, data: { revokedAt: now } });
      await tx.user.update({ where: { id: user.id }, data: { mfaSecretEncrypted: null, mfaEnabledAt: null, mfaLastUsedStep: null, mfaEnrollmentAuthorizedAt: now } });
      await tx.adminAuditLog.create({ data: { actorType: AdminAuditActorType.SERVER_OPERATOR, targetUserId: user.id, action: "admin.mfa.reset" } });
    });
    stdout.write("MFA reset. The administrator must complete enrollment after the next password sign-in.\n");
  } finally { prompt.close(); await prisma.$disconnect(); }
}
main().catch(() => { process.stderr.write("Administrator MFA reset failed.\n"); process.exitCode = 1; });
