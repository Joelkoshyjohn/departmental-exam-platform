-- CreateEnum
CREATE TYPE "AnswerKeyType" AS ENUM ('FINAL', 'PROVISIONAL', 'NONE');

-- CreateEnum
CREATE TYPE "ContentLanguage" AS ENUM ('EN', 'ML');

-- CreateEnum
CREATE TYPE "QuestionReviewStatus" AS ENUM ('UNREVIEWED', 'PENDING_REVIEW', 'VERIFIED', 'REJECTED');

-- AlterTable
ALTER TABLE "ExaminationPaper" ADD COLUMN     "answerKeyType" "AnswerKeyType",
ALTER COLUMN "bookletCode" DROP NOT NULL;

-- AlterTable
ALTER TABLE "QuestionVersion" ADD COLUMN     "answerVerifiedAt" TIMESTAMP(3),
ADD COLUMN     "originalLanguage" "ContentLanguage",
ADD COLUMN     "reviewEvidence" JSONB,
ADD COLUMN     "reviewStatus" "QuestionReviewStatus" NOT NULL DEFAULT 'UNREVIEWED',
ADD COLUMN     "reviewedAt" TIMESTAMP(3),
ADD COLUMN     "reviewedById" UUID,
ADD COLUMN     "ruleEvidence" JSONB,
ADD COLUMN     "sourceVerifiedAt" TIMESTAMP(3),
ADD COLUMN     "translationVerifiedAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "SourceDocument" ADD COLUMN     "sourceReference" VARCHAR(120);

-- CreateIndex
CREATE UNIQUE INDEX "SourceDocument_importBatchId_sourceReference_key" ON "SourceDocument"("importBatchId", "sourceReference");

-- AddForeignKey
ALTER TABLE "QuestionVersion" ADD CONSTRAINT "QuestionVersion_reviewedById_fkey" FOREIGN KEY ("reviewedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
