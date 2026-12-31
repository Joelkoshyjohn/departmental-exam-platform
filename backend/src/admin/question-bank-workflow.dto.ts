import { ArrayMaxSize, ArrayMinSize, IsArray, IsEnum, IsOptional, IsString, IsUUID, Length, MaxLength } from "class-validator";
import { QuestionAccessTier, ReproductionPermissionStatus } from "../generated/prisma/client";

export class ReviewCommentDto { @IsString() @Length(1, 5000) comment!: string; }
export class ApproveQuestionDto { @IsOptional() @IsString() @MaxLength(5000) comment?: string; }
export class RejectQuestionDto {
  @IsString() @Length(1, 2000) reason!: string;
  @IsOptional() @IsString() @MaxLength(5000) comment?: string;
}
export class PublishQuestionDto { @IsEnum(QuestionAccessTier) accessTier!: QuestionAccessTier; }
export enum PaperReviewAction { VALIDATE = "validate", SUBMIT = "submit", APPROVE = "approve", PUBLISH = "publish" }
export class PaperReviewActionDto {
  @IsEnum(PaperReviewAction) action!: PaperReviewAction;
  @IsOptional() @IsEnum(QuestionAccessTier) accessTier?: QuestionAccessTier;
}
export class BulkQuestionIdsDto {
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(100) @IsUUID("all", { each: true }) questionIds!: string[];
}
export class PaperPreviewQueryDto {
  @IsOptional() @IsEnum(QuestionAccessTier) accessTier?: QuestionAccessTier;
  @IsOptional() @IsString() @MaxLength(80) bookletCode?: string;
}
export class PublicPaperPreviewQueryDto {
  @IsOptional() @IsString() @MaxLength(80) bookletCode?: string;
}
export class WithdrawDto { @IsString() @Length(1, 2000) reason!: string; }
export class SourceEvidenceDto {
  @IsString() @Length(1, 2000) provenance!: string;
  @IsString() @Length(1, 500) sourceOwner!: string;
  @IsEnum(ReproductionPermissionStatus) reproductionPermissionStatus!: ReproductionPermissionStatus;
  @IsOptional() @IsString() @MaxLength(500) permissionEvidenceRef?: string;
}
