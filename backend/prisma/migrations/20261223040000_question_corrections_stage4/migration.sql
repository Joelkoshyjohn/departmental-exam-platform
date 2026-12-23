ALTER TYPE "QuestionReviewEventAction" ADD VALUE 'CORRECTION_CREATED';
ALTER TYPE "QuestionReviewEventAction" ADD VALUE 'SUPERSEDED';
CREATE TYPE "QuestionReportReason" AS ENUM ('INCORRECT_ANSWER','TRANSLATION_ERROR','OUTDATED_RULE','UNCLEAR_QUESTION','OTHER');
CREATE TYPE "QuestionReportStatus" AS ENUM ('OPEN','UNDER_REVIEW','RESOLVED','DISMISSED');

ALTER TABLE "QuestionVersion" ADD COLUMN "createdById" UUID, ADD COLUMN "correctionOfVersionId" UUID,
  ADD COLUMN "correctionReason" TEXT, ADD COLUMN "correctionEvidence" TEXT,
  ADD COLUMN "historicalAnswerKey" VARCHAR(1), ADD COLUMN "currentRuleAnswerKey" VARCHAR(1);
ALTER TABLE "QuestionVersion" ADD CONSTRAINT "QuestionVersion_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "QuestionVersion" ADD CONSTRAINT "QuestionVersion_correctionOfVersionId_fkey" FOREIGN KEY ("correctionOfVersionId") REFERENCES "QuestionVersion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "QuestionVersion_correctionOfVersionId_idx" ON "QuestionVersion"("correctionOfVersionId");
CREATE UNIQUE INDEX "QuestionVersion_one_active_published_idx" ON "QuestionVersion"("questionId") WHERE "lifecycle" = 'PUBLISHED';

CREATE TABLE "QuestionErrorReport" (
  "id" UUID NOT NULL, "customerId" UUID NOT NULL, "questionId" UUID NOT NULL,
  "questionVersionId" UUID NOT NULL, "reason" "QuestionReportReason" NOT NULL,
  "detail" TEXT, "status" "QuestionReportStatus" NOT NULL DEFAULT 'OPEN',
  "resolutionComment" TEXT, "resolvedById" UUID,
  "submittedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "reviewedAt" TIMESTAMP(3), "resolvedAt" TIMESTAMP(3),
  CONSTRAINT "QuestionErrorReport_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "QuestionErrorReport_customerId_questionVersionId_key" ON "QuestionErrorReport"("customerId","questionVersionId");
CREATE INDEX "QuestionErrorReport_status_submittedAt_idx" ON "QuestionErrorReport"("status","submittedAt");
CREATE INDEX "QuestionErrorReport_questionId_submittedAt_idx" ON "QuestionErrorReport"("questionId","submittedAt");
ALTER TABLE "QuestionErrorReport" ADD CONSTRAINT "QuestionErrorReport_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "QuestionErrorReport" ADD CONSTRAINT "QuestionErrorReport_questionId_fkey" FOREIGN KEY ("questionId") REFERENCES "Question"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "QuestionErrorReport" ADD CONSTRAINT "QuestionErrorReport_questionVersionId_fkey" FOREIGN KEY ("questionVersionId") REFERENCES "QuestionVersion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "QuestionErrorReport" ADD CONSTRAINT "QuestionErrorReport_resolvedById_fkey" FOREIGN KEY ("resolvedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE OR REPLACE FUNCTION prevent_published_question_version_mutation() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD."lifecycle" IN ('PUBLISHED','SUPERSEDED') THEN
    IF TG_OP = 'UPDATE' AND OLD."lifecycle" = 'PUBLISHED' AND NEW."lifecycle" = 'SUPERSEDED'
       AND (to_jsonb(NEW) - 'lifecycle' - 'updatedAt') = (to_jsonb(OLD) - 'lifecycle' - 'updatedAt') THEN
      RETURN NEW;
    END IF;
    RAISE EXCEPTION 'Published question versions are immutable';
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;
CREATE OR REPLACE FUNCTION prevent_published_question_child_mutation() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE version_id UUID;
BEGIN
  IF TG_OP = 'DELETE' THEN version_id := OLD."questionVersionId"; ELSE version_id := NEW."questionVersionId"; END IF;
  IF EXISTS (SELECT 1 FROM "QuestionVersion" WHERE "id" = version_id AND "lifecycle" IN ('PUBLISHED','SUPERSEDED')) THEN
    RAISE EXCEPTION 'Published question version content is immutable';
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;
