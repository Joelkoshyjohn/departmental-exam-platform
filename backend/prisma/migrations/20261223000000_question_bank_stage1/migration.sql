-- CreateEnum
CREATE TYPE "QuestionLifecycle" AS ENUM ('DRAFT', 'VALIDATED', 'PENDING_REVIEW', 'APPROVED', 'PUBLISHED', 'WITHDRAWN', 'SUPERSEDED');

-- AlterTable
ALTER TABLE "AdminAuditLog" ADD COLUMN     "targetRecordId" UUID,
ADD COLUMN     "targetType" VARCHAR(80);

-- CreateTable
CREATE TABLE "ExamCategory" (
    "id" UUID NOT NULL,
    "code" VARCHAR(40) NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "description" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "archivedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ExamCategory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Exam" (
    "id" UUID NOT NULL,
    "categoryId" UUID NOT NULL,
    "code" VARCHAR(80) NOT NULL,
    "name" VARCHAR(200) NOT NULL,
    "description" TEXT,
    "archivedAt" TIMESTAMP(3),
    "createdById" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Exam_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Subject" (
    "id" UUID NOT NULL,
    "examId" UUID NOT NULL,
    "code" VARCHAR(80) NOT NULL,
    "name" VARCHAR(200) NOT NULL,
    "description" TEXT,
    "archivedAt" TIMESTAMP(3),
    "createdById" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Subject_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Topic" (
    "id" UUID NOT NULL,
    "subjectId" UUID NOT NULL,
    "code" VARCHAR(80) NOT NULL,
    "name" VARCHAR(200) NOT NULL,
    "description" TEXT,
    "archivedAt" TIMESTAMP(3),
    "createdById" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Topic_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SourceDocument" (
    "id" UUID NOT NULL,
    "originalFileName" VARCHAR(255) NOT NULL,
    "mimeType" VARCHAR(120) NOT NULL,
    "sha256" CHAR(64) NOT NULL,
    "storageReference" VARCHAR(500) NOT NULL,
    "pageCount" INTEGER,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SourceDocument_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ExaminationPaper" (
    "id" UUID NOT NULL,
    "subjectId" UUID NOT NULL,
    "paperYear" INTEGER NOT NULL,
    "session" VARCHAR(80) NOT NULL,
    "paperCode" VARCHAR(80) NOT NULL,
    "bookletCode" VARCHAR(80) NOT NULL,
    "examDate" DATE,
    "sourceDocumentId" UUID,
    "answerKeyDocumentId" UUID,
    "officialAnswerKeyRef" VARCHAR(255),
    "officialAnswerKeyMetadata" JSONB,
    "archivedAt" TIMESTAMP(3),
    "createdById" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ExaminationPaper_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PaperScoringPolicy" (
    "id" UUID NOT NULL,
    "paperId" UUID NOT NULL,
    "correctMarks" DECIMAL(8,3) NOT NULL,
    "incorrectMarks" DECIMAL(8,3) NOT NULL,
    "unansweredMarks" DECIMAL(8,3) NOT NULL,
    "policyReference" VARCHAR(255),
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PaperScoringPolicy_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PaperBooklet" (
    "id" UUID NOT NULL,
    "paperId" UUID NOT NULL,
    "code" VARCHAR(80) NOT NULL,

    CONSTRAINT "PaperBooklet_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Question" (
    "id" UUID NOT NULL,
    "paperId" UUID NOT NULL,
    "originalQuestionNumber" VARCHAR(40) NOT NULL,
    "lifecycle" "QuestionLifecycle" NOT NULL DEFAULT 'DRAFT',
    "archivedAt" TIMESTAMP(3),
    "createdById" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Question_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "QuestionVersion" (
    "id" UUID NOT NULL,
    "questionId" UUID NOT NULL,
    "version" INTEGER NOT NULL,
    "lifecycle" "QuestionLifecycle" NOT NULL DEFAULT 'DRAFT',
    "questionText" TEXT NOT NULL,
    "explanation" TEXT,
    "correctOptionKey" VARCHAR(1),
    "unresolvedReason" TEXT,
    "sourceDocumentId" UUID,
    "sourcePage" INTEGER,
    "officialAnswerKeyPage" INTEGER,
    "officialAnswerKeyRef" VARCHAR(255),
    "officialAnswerMetadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "QuestionVersion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "QuestionTopic" (
    "questionId" UUID NOT NULL,
    "topicId" UUID NOT NULL,

    CONSTRAINT "QuestionTopic_pkey" PRIMARY KEY ("questionId","topicId")
);

-- CreateTable
CREATE TABLE "AnswerOption" (
    "id" UUID NOT NULL,
    "questionVersionId" UUID NOT NULL,
    "optionKey" VARCHAR(1) NOT NULL,
    "originalOrder" INTEGER NOT NULL,
    "optionText" TEXT NOT NULL,

    CONSTRAINT "AnswerOption_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BookletQuestionMapping" (
    "id" UUID NOT NULL,
    "paperBookletId" UUID NOT NULL,
    "questionVersionId" UUID NOT NULL,
    "originalQuestionNumber" VARCHAR(40) NOT NULL,
    "optionOrder" JSONB NOT NULL,
    "officialCorrectOptionKey" VARCHAR(1),
    "answerKeyPage" INTEGER,

    CONSTRAINT "BookletQuestionMapping_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ExamCategory_code_key" ON "ExamCategory"("code");

-- CreateIndex
CREATE INDEX "Exam_archivedAt_idx" ON "Exam"("archivedAt");

-- CreateIndex
CREATE INDEX "Exam_name_idx" ON "Exam"("name");

-- CreateIndex
CREATE UNIQUE INDEX "Exam_categoryId_code_key" ON "Exam"("categoryId", "code");

-- CreateIndex
CREATE INDEX "Subject_archivedAt_idx" ON "Subject"("archivedAt");

-- CreateIndex
CREATE INDEX "Subject_name_idx" ON "Subject"("name");

-- CreateIndex
CREATE UNIQUE INDEX "Subject_examId_code_key" ON "Subject"("examId", "code");

-- CreateIndex
CREATE INDEX "Topic_archivedAt_idx" ON "Topic"("archivedAt");

-- CreateIndex
CREATE INDEX "Topic_name_idx" ON "Topic"("name");

-- CreateIndex
CREATE UNIQUE INDEX "Topic_subjectId_code_key" ON "Topic"("subjectId", "code");

-- CreateIndex
CREATE INDEX "ExaminationPaper_paperYear_session_idx" ON "ExaminationPaper"("paperYear", "session");

-- CreateIndex
CREATE INDEX "ExaminationPaper_archivedAt_idx" ON "ExaminationPaper"("archivedAt");

-- CreateIndex
CREATE UNIQUE INDEX "ExaminationPaper_subjectId_paperYear_session_paperCode_key" ON "ExaminationPaper"("subjectId", "paperYear", "session", "paperCode");

-- CreateIndex
CREATE UNIQUE INDEX "PaperScoringPolicy_paperId_key" ON "PaperScoringPolicy"("paperId");

-- CreateIndex
CREATE UNIQUE INDEX "PaperBooklet_paperId_code_key" ON "PaperBooklet"("paperId", "code");

-- CreateIndex
CREATE INDEX "Question_lifecycle_archivedAt_idx" ON "Question"("lifecycle", "archivedAt");

-- CreateIndex
CREATE UNIQUE INDEX "Question_paperId_originalQuestionNumber_key" ON "Question"("paperId", "originalQuestionNumber");

-- CreateIndex
CREATE INDEX "QuestionVersion_lifecycle_idx" ON "QuestionVersion"("lifecycle");

-- CreateIndex
CREATE UNIQUE INDEX "QuestionVersion_questionId_version_key" ON "QuestionVersion"("questionId", "version");

-- CreateIndex
CREATE INDEX "QuestionTopic_topicId_idx" ON "QuestionTopic"("topicId");

-- CreateIndex
CREATE UNIQUE INDEX "AnswerOption_questionVersionId_optionKey_key" ON "AnswerOption"("questionVersionId", "optionKey");

-- CreateIndex
CREATE UNIQUE INDEX "AnswerOption_questionVersionId_originalOrder_key" ON "AnswerOption"("questionVersionId", "originalOrder");

-- CreateIndex
CREATE INDEX "BookletQuestionMapping_questionVersionId_idx" ON "BookletQuestionMapping"("questionVersionId");

-- CreateIndex
CREATE UNIQUE INDEX "BookletQuestionMapping_paperBookletId_originalQuestionNumbe_key" ON "BookletQuestionMapping"("paperBookletId", "originalQuestionNumber");

-- CreateIndex
CREATE INDEX "AdminAuditLog_targetType_targetRecordId_createdAt_idx" ON "AdminAuditLog"("targetType", "targetRecordId", "createdAt");

-- AddForeignKey
ALTER TABLE "Exam" ADD CONSTRAINT "Exam_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "ExamCategory"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Exam" ADD CONSTRAINT "Exam_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Subject" ADD CONSTRAINT "Subject_examId_fkey" FOREIGN KEY ("examId") REFERENCES "Exam"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Subject" ADD CONSTRAINT "Subject_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Topic" ADD CONSTRAINT "Topic_subjectId_fkey" FOREIGN KEY ("subjectId") REFERENCES "Subject"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Topic" ADD CONSTRAINT "Topic_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExaminationPaper" ADD CONSTRAINT "ExaminationPaper_subjectId_fkey" FOREIGN KEY ("subjectId") REFERENCES "Subject"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExaminationPaper" ADD CONSTRAINT "ExaminationPaper_sourceDocumentId_fkey" FOREIGN KEY ("sourceDocumentId") REFERENCES "SourceDocument"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExaminationPaper" ADD CONSTRAINT "ExaminationPaper_answerKeyDocumentId_fkey" FOREIGN KEY ("answerKeyDocumentId") REFERENCES "SourceDocument"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExaminationPaper" ADD CONSTRAINT "ExaminationPaper_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaperScoringPolicy" ADD CONSTRAINT "PaperScoringPolicy_paperId_fkey" FOREIGN KEY ("paperId") REFERENCES "ExaminationPaper"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaperBooklet" ADD CONSTRAINT "PaperBooklet_paperId_fkey" FOREIGN KEY ("paperId") REFERENCES "ExaminationPaper"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Question" ADD CONSTRAINT "Question_paperId_fkey" FOREIGN KEY ("paperId") REFERENCES "ExaminationPaper"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Question" ADD CONSTRAINT "Question_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QuestionVersion" ADD CONSTRAINT "QuestionVersion_questionId_fkey" FOREIGN KEY ("questionId") REFERENCES "Question"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QuestionVersion" ADD CONSTRAINT "QuestionVersion_sourceDocumentId_fkey" FOREIGN KEY ("sourceDocumentId") REFERENCES "SourceDocument"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QuestionTopic" ADD CONSTRAINT "QuestionTopic_questionId_fkey" FOREIGN KEY ("questionId") REFERENCES "Question"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QuestionTopic" ADD CONSTRAINT "QuestionTopic_topicId_fkey" FOREIGN KEY ("topicId") REFERENCES "Topic"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AnswerOption" ADD CONSTRAINT "AnswerOption_questionVersionId_fkey" FOREIGN KEY ("questionVersionId") REFERENCES "QuestionVersion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BookletQuestionMapping" ADD CONSTRAINT "BookletQuestionMapping_paperBookletId_fkey" FOREIGN KEY ("paperBookletId") REFERENCES "PaperBooklet"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BookletQuestionMapping" ADD CONSTRAINT "BookletQuestionMapping_questionVersionId_fkey" FOREIGN KEY ("questionVersionId") REFERENCES "QuestionVersion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
INSERT INTO "ExamCategory" ("id", "code", "name", "isActive", "createdAt", "updatedAt") VALUES
('10000000-0000-4000-8000-000000000001', 'KSR_HIGHER', 'KSR Higher', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
('10000000-0000-4000-8000-000000000002', 'KSR_LOWER', 'KSR Lower', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
('10000000-0000-4000-8000-000000000003', 'KFC', 'KFC', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
('10000000-0000-4000-8000-000000000004', 'KTC', 'KTC', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
('10000000-0000-4000-8000-000000000005', 'MOP', 'MOP', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
('10000000-0000-4000-8000-000000000006', 'ACCOUNTS_AUDIT', 'Accounts & Audit', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP);

CREATE FUNCTION prevent_published_question_version_mutation() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD."lifecycle" = 'PUBLISHED' THEN
    RAISE EXCEPTION 'Published question versions are immutable';
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER "QuestionVersion_immutable_published" BEFORE UPDATE OR DELETE ON "QuestionVersion" FOR EACH ROW EXECUTE FUNCTION prevent_published_question_version_mutation();

CREATE FUNCTION prevent_published_question_child_mutation() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  version_id UUID;
BEGIN
  IF TG_OP = 'DELETE' THEN version_id := OLD."questionVersionId"; ELSE version_id := NEW."questionVersionId"; END IF;
  IF EXISTS (SELECT 1 FROM "QuestionVersion" WHERE "id" = version_id AND "lifecycle" = 'PUBLISHED') THEN
    RAISE EXCEPTION 'Published question version content is immutable';
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER "AnswerOption_immutable_published" BEFORE INSERT OR UPDATE OR DELETE ON "AnswerOption" FOR EACH ROW EXECUTE FUNCTION prevent_published_question_child_mutation();
CREATE TRIGGER "BookletMapping_immutable_published" BEFORE INSERT OR UPDATE OR DELETE ON "BookletQuestionMapping" FOR EACH ROW EXECUTE FUNCTION prevent_published_question_child_mutation();