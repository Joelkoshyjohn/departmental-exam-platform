DROP INDEX "PasswordResetToken_userId_idx";
CREATE UNIQUE INDEX "PasswordResetToken_userId_key" ON "PasswordResetToken"("userId");
