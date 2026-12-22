CREATE TYPE "AdminAuditActorType" AS ENUM ('USER', 'SERVER_OPERATOR');

CREATE TABLE "AdminAuditLog" (
    "id" UUID NOT NULL,
    "actorType" "AdminAuditActorType" NOT NULL DEFAULT 'USER',
    "actorUserId" UUID,
    "targetUserId" UUID,
    "action" VARCHAR(120) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AdminAuditLog_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "AdminAuditLog_actorUserId_createdAt_idx" ON "AdminAuditLog"("actorUserId", "createdAt");
CREATE INDEX "AdminAuditLog_targetUserId_createdAt_idx" ON "AdminAuditLog"("targetUserId", "createdAt");

ALTER TABLE "AdminAuditLog"
ADD CONSTRAINT "AdminAuditLog_actorUserId_fkey"
FOREIGN KEY ("actorUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
