-- CreateEnum
CREATE TYPE "QuestionSourceDisposition" AS ENUM ('ACTIVE', 'DELETED', 'UNRESOLVED');

-- CreateEnum
CREATE TYPE "ImportBatchStatus" AS ENUM ('VALIDATION_FAILED', 'PROCESSING', 'IMPORTED', 'FAILED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "ReproductionPermissionStatus" AS ENUM ('UNKNOWN', 'CONFIRMED', 'NOT_GRANTED');

-- AlterTable
ALTER TABLE "AnswerOption" ADD COLUMN     "optionTextMl" TEXT,
ALTER COLUMN "optionText" DROP NOT NULL;

-- AlterTable
ALTER TABLE "ExaminationPaper" ADD COLUMN     "scoringPolicyReference" VARCHAR(255);

-- AlterTable
ALTER TABLE "Question" ADD COLUMN     "importBatchId" UUID,
ADD COLUMN     "sourceDisposition" "QuestionSourceDisposition" NOT NULL DEFAULT 'ACTIVE';

-- AlterTable
ALTER TABLE "QuestionVersion" ADD COLUMN     "assets" JSONB,
ADD COLUMN     "explanationMl" TEXT,
ADD COLUMN     "questionTextMl" TEXT,
ADD COLUMN     "ruleReferences" JSONB,
ALTER COLUMN "questionText" DROP NOT NULL;

-- AlterTable
ALTER TABLE "SourceDocument" ADD COLUMN     "importBatchId" UUID,
ADD COLUMN     "permissionEvidenceRef" VARCHAR(500),
ADD COLUMN     "provenance" VARCHAR(2000),
ADD COLUMN     "reproductionPermissionStatus" "ReproductionPermissionStatus" NOT NULL DEFAULT 'UNKNOWN',
ADD COLUMN     "sourceOwner" VARCHAR(500),
ADD COLUMN     "uploadedById" UUID;

-- CreateTable
CREATE TABLE "ImportBatch" (
    "id" UUID NOT NULL,
    "status" "ImportBatchStatus" NOT NULL DEFAULT 'PROCESSING',
    "schemaVersion" INTEGER NOT NULL,
    "requestFingerprint" CHAR(64) NOT NULL,
    "idempotencyKey" VARCHAR(200),
    "manifest" JSONB NOT NULL,
    "questionCount" INTEGER NOT NULL,
    "validationErrors" JSONB,
    "failureCode" VARCHAR(80),
    "retryCount" INTEGER NOT NULL DEFAULT 0,
    "createdById" UUID NOT NULL,
    "paperId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "cancelledAt" TIMESTAMP(3),

    CONSTRAINT "ImportBatch_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ImportBatch_requestFingerprint_key" ON "ImportBatch"("requestFingerprint");

-- CreateIndex
CREATE UNIQUE INDEX "ImportBatch_idempotencyKey_key" ON "ImportBatch"("idempotencyKey");

-- CreateIndex
CREATE INDEX "ImportBatch_createdById_createdAt_idx" ON "ImportBatch"("createdById", "createdAt");

-- CreateIndex
CREATE INDEX "ImportBatch_status_createdAt_idx" ON "ImportBatch"("status", "createdAt");

-- AddForeignKey
ALTER TABLE "SourceDocument" ADD CONSTRAINT "SourceDocument_uploadedById_fkey" FOREIGN KEY ("uploadedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SourceDocument" ADD CONSTRAINT "SourceDocument_importBatchId_fkey" FOREIGN KEY ("importBatchId") REFERENCES "ImportBatch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Question" ADD CONSTRAINT "Question_importBatchId_fkey" FOREIGN KEY ("importBatchId") REFERENCES "ImportBatch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ImportBatch" ADD CONSTRAINT "ImportBatch_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ImportBatch" ADD CONSTRAINT "ImportBatch_paperId_fkey" FOREIGN KEY ("paperId") REFERENCES "ExaminationPaper"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
