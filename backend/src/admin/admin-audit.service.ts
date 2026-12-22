import { Injectable } from "@nestjs/common";
import { AdminAuditActorType } from "../generated/prisma/client";
import { PrismaService } from "../prisma/prisma.service";

@Injectable()
export class AdminAuditService {
  constructor(private readonly prisma: PrismaService) {}

  async recordProfileView(actorUserId: string): Promise<void> {
    await this.prisma.adminAuditLog.create({
      data: {
        actorType: AdminAuditActorType.USER,
        actorUserId,
        action: "admin.profile.viewed",
      },
      select: { id: true },
    });
  }
}
