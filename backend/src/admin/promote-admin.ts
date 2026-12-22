import "dotenv/config";
import { createInterface } from "node:readline/promises";
import { stdin, stdout } from "node:process";
import { AdminAuditActorType, Role } from "../generated/prisma/client";
import { PrismaService } from "../prisma/prisma.service";

async function main(): Promise<void> {
  if (!stdin.isTTY || !stdout.isTTY) {
    throw new Error("Run this command from an interactive server-operator terminal");
  }

  const prisma = new PrismaService();
  const prompt = createInterface({ input: stdin, output: stdout });
  try {
    await prisma.$connect();
    const email = (await prompt.question("Verified account email to promote to ADMIN: "))
      .trim()
      .toLowerCase();
    const user = await prisma.user.findUnique({
      where: { email },
      select: { id: true, email: true, role: true, emailVerifiedAt: true },
    });
    if (
      !user ||
      !user.emailVerifiedAt ||
      user.role === Role.ADMIN ||
      user.role === Role.SUPER_ADMIN
    ) {
      throw new Error("No verified, eligible account can be promoted");
    }

    const confirmation = await prompt.question(`Type PROMOTE ${email} to confirm: `);
    if (confirmation !== `PROMOTE ${email}`) {
      throw new Error("Confirmation did not match; no changes were made");
    }

    await prisma.$transaction(async (tx) => {
      const updated = await tx.user.updateMany({
        where: {
          id: user.id,
          emailVerifiedAt: { not: null },
          role: { notIn: [Role.ADMIN, Role.SUPER_ADMIN] },
        },
        data: { role: Role.ADMIN, mfaEnrollmentAuthorizedAt: new Date() },
      });
      if (updated.count !== 1) throw new Error("Account changed before promotion; no changes were made");
      await tx.adminAuditLog.create({
        data: {
          actorType: AdminAuditActorType.SERVER_OPERATOR,
          targetUserId: user.id,
          action: "admin.role.granted",
        },
        select: { id: true },
      });
    });
    stdout.write("Verified account promoted to ADMIN.\n");
  } finally {
    prompt.close();
    await prisma.$disconnect();
  }
}

main().catch(() => {
  process.stderr.write("Administrator provisioning failed.\n");
  process.exitCode = 1;
});
