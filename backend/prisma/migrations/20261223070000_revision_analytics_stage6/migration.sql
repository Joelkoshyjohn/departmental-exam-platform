-- CreateEnum
CREATE TYPE "MistakeStatus" AS ENUM ('UNRESOLVED', 'RESOLVED');

-- CreateEnum
CREATE TYPE "RevisionSessionSource" AS ENUM ('PAPER', 'RANDOM', 'TOPIC', 'UNATTEMPTED', 'BOOKMARKS', 'MISTAKES');

-- AlterTable
ALTER TABLE "ExamAttempt" ADD COLUMN     "isFullPaper" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "revisionSource" "RevisionSessionSource" NOT NULL DEFAULT 'RANDOM',
ADD COLUMN     "revisionTopicId" UUID;

-- CreateTable
CREATE TABLE "CustomerBookmark" (
    "id" UUID NOT NULL,
    "customerId" UUID NOT NULL,
    "questionId" UUID NOT NULL,
    "savedVersionId" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CustomerBookmark_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CustomerMistake" (
    "id" UUID NOT NULL,
    "customerId" UUID NOT NULL,
    "questionId" UUID NOT NULL,
    "status" "MistakeStatus" NOT NULL DEFAULT 'UNRESOLVED',
    "lastIncorrectAttemptQuestionId" UUID,
    "lastIncorrectAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resolvedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CustomerMistake_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "CustomerBookmark_customerId_createdAt_idx" ON "CustomerBookmark"("customerId", "createdAt");

-- CreateIndex
CREATE INDEX "CustomerBookmark_questionId_idx" ON "CustomerBookmark"("questionId");

-- CreateIndex
CREATE UNIQUE INDEX "CustomerBookmark_customerId_questionId_key" ON "CustomerBookmark"("customerId", "questionId");

-- CreateIndex
CREATE UNIQUE INDEX "CustomerMistake_lastIncorrectAttemptQuestionId_key" ON "CustomerMistake"("lastIncorrectAttemptQuestionId");

-- CreateIndex
CREATE INDEX "CustomerMistake_customerId_status_lastIncorrectAt_idx" ON "CustomerMistake"("customerId", "status", "lastIncorrectAt");

-- CreateIndex
CREATE INDEX "CustomerMistake_questionId_status_idx" ON "CustomerMistake"("questionId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "CustomerMistake_customerId_questionId_key" ON "CustomerMistake"("customerId", "questionId");

-- CreateIndex
CREATE INDEX "ExamAttempt_customerId_examId_revisionSource_completedAt_idx" ON "ExamAttempt"("customerId", "examId", "revisionSource", "completedAt");

-- AddForeignKey
ALTER TABLE "ExamAttempt" ADD CONSTRAINT "ExamAttempt_revisionTopicId_fkey" FOREIGN KEY ("revisionTopicId") REFERENCES "Topic"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CustomerBookmark" ADD CONSTRAINT "CustomerBookmark_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CustomerBookmark" ADD CONSTRAINT "CustomerBookmark_questionId_fkey" FOREIGN KEY ("questionId") REFERENCES "Question"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CustomerBookmark" ADD CONSTRAINT "CustomerBookmark_savedVersionId_fkey" FOREIGN KEY ("savedVersionId") REFERENCES "QuestionVersion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CustomerMistake" ADD CONSTRAINT "CustomerMistake_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CustomerMistake" ADD CONSTRAINT "CustomerMistake_questionId_fkey" FOREIGN KEY ("questionId") REFERENCES "Question"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CustomerMistake" ADD CONSTRAINT "CustomerMistake_lastIncorrectAttemptQuestionId_fkey" FOREIGN KEY ("lastIncorrectAttemptQuestionId") REFERENCES "AttemptQuestion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
