-- Stage 3 adds review history and publication classification without rewriting existing content.
CREATE TYPE "QuestionAccessTier" AS ENUM ('FREE_SAMPLE', 'PREMIUM');
CREATE TYPE "QuestionReviewEventAction" AS ENUM ('VALIDATED', 'SUBMITTED', 'APPROVED', 'REJECTED', 'COMMENTED', 'PUBLISHED', 'WITHDRAWN');

ALTER TABLE "Question" ADD COLUMN "withdrawnAt" TIMESTAMP(3);
ALTER TABLE "QuestionVersion" ADD COLUMN "accessTier" "QuestionAccessTier", ADD COLUMN "publishedAt" TIMESTAMP(3);

CREATE TABLE "QuestionReviewEvent" (
    "id" UUID NOT NULL,
    "questionVersionId" UUID NOT NULL,
    "actorUserId" UUID NOT NULL,
    "action" "QuestionReviewEventAction" NOT NULL,
    "fromLifecycle" "QuestionLifecycle",
    "toLifecycle" "QuestionLifecycle",
    "comment" TEXT,
    "rejectionReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "QuestionReviewEvent_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "QuestionReviewEvent_questionVersionId_createdAt_idx" ON "QuestionReviewEvent"("questionVersionId", "createdAt");
CREATE INDEX "QuestionReviewEvent_actorUserId_createdAt_idx" ON "QuestionReviewEvent"("actorUserId", "createdAt");
ALTER TABLE "QuestionReviewEvent" ADD CONSTRAINT "QuestionReviewEvent_questionVersionId_fkey" FOREIGN KEY ("questionVersionId") REFERENCES "QuestionVersion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "QuestionReviewEvent" ADD CONSTRAINT "QuestionReviewEvent_actorUserId_fkey" FOREIGN KEY ("actorUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
