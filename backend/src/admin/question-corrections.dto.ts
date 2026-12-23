import { IsEnum, IsIn, IsOptional, IsString, IsUUID, Length, MaxLength } from "class-validator";
import { QuestionReportReason, QuestionReportStatus } from "../generated/prisma/client";

export class CreateReportDto {
  @IsUUID() versionId!: string;
  @IsEnum(QuestionReportReason) reason!: QuestionReportReason;
  @IsOptional() @IsString() @MaxLength(2000) detail?: string;
}
export class ResolveReportDto {
  @IsEnum(QuestionReportStatus) status!: QuestionReportStatus;
  @IsOptional() @IsString() @MaxLength(2000) comment?: string;
}
export class CreateCorrectionDto {
  @IsString() @Length(1, 2000) reason!: string;
  @IsString() @Length(1, 2000) evidence!: string;
  @IsOptional() @IsIn(["A", "B", "C", "D"]) currentRuleAnswerKey?: string;
}
