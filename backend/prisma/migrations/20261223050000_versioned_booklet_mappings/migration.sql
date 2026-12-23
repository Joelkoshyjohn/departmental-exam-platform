DROP INDEX "BookletQuestionMapping_paperBookletId_originalQuestionNumbe_key";
CREATE UNIQUE INDEX "BookletQuestionMapping_paperBookletId_questionVersionId_key" ON "BookletQuestionMapping"("paperBookletId", "questionVersionId");
