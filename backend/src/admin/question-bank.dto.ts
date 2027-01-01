import { Transform, Type } from "class-transformer";
import {
  ArrayMaxSize, ArrayMinSize, IsArray, IsBoolean, IsDateString, IsEnum, IsIn, IsInt,
  IsDefined, IsObject, IsOptional, IsString, IsUUID, Length, Max, MaxLength, Min,
  ValidateNested,
} from "class-validator";
import { AnswerKeyType, ContentLanguage, QuestionLifecycle, QuestionSourceDisposition } from "../generated/prisma/client";

export class PageQueryDto {
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page = 1;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) pageSize = 25;
  @IsOptional() @IsString() @MaxLength(200) search?: string;
  @IsOptional() @Transform(({ value }) => value === true || value === "true") @IsBoolean() includeArchived = false;
}

export class CategoryDto {
  @IsString() @Length(2, 40) code!: string;
  @IsString() @Length(2, 120) name!: string;
  @IsOptional() @IsString() @MaxLength(2000) description?: string;
}
export class UpdateCategoryDto {
  @IsOptional() @IsString() @Length(2, 40) code?: string;
  @IsOptional() @IsString() @Length(2, 120) name?: string;
  @IsOptional() @IsString() @MaxLength(2000) description?: string;
}
export class EntityDto {
  @IsString() @Length(1, 80) code!: string;
  @IsString() @Length(1, 200) name!: string;
  @IsOptional() @IsString() @MaxLength(4000) description?: string;
}
export class UpdateEntityDto {
  @IsOptional() @IsString() @Length(1, 80) code?: string;
  @IsOptional() @IsString() @Length(1, 200) name?: string;
  @IsOptional() @IsString() @MaxLength(4000) description?: string;
}
export class CreateExamDto extends EntityDto { @IsUUID() categoryId!: string; }
export class UpdateExamDto extends UpdateEntityDto { @IsOptional() @IsUUID() categoryId?: string; }
export class QuestionQueryDto extends PageQueryDto {
  @IsOptional() @IsUUID() paperId?: string;
  @IsOptional() @IsEnum(QuestionLifecycle) lifecycle?: QuestionLifecycle;
}
export class PaperScoringPolicyDto {
  @Type(() => Number) @Min(-9999) @Max(9999) correctMarks!: number;
  @Type(() => Number) @Min(-9999) @Max(9999) incorrectMarks!: number;
  @Type(() => Number) @Min(-9999) @Max(9999) unansweredMarks!: number;
  @IsOptional() @IsString() @MaxLength(255) policyReference?: string;
  @IsOptional() @IsObject() metadata?: Record<string, unknown>;
}
export class CreatePaperDto {
  @Type(() => Number) @IsInt() @Min(1900) @Max(2200) paperYear!: number;
  @IsString() @Length(1, 80) session!: string;
  @IsString() @Length(1, 80) paperCode!: string;
  @IsString() @Length(1, 80) bookletCode!: string;
  @IsOptional() @IsEnum(AnswerKeyType) answerKeyType?: AnswerKeyType;
  @IsOptional() @IsDateString() examDate?: string;
  @IsOptional() @IsUUID() sourceDocumentId?: string;
  @IsOptional() @IsUUID() answerKeyDocumentId?: string;
  @IsOptional() @IsString() @MaxLength(255) officialAnswerKeyRef?: string;
  @IsOptional() @IsObject() officialAnswerKeyMetadata?: Record<string, unknown>;
  @IsDefined() @ValidateNested() @Type(() => PaperScoringPolicyDto) scoringPolicy!: PaperScoringPolicyDto;
  @IsOptional() @IsArray() @ArrayMaxSize(20) @IsString({ each: true }) additionalBookletCodes?: string[];
}
export class UpdatePaperDto {
  @IsOptional() @Type(() => Number) @IsInt() @Min(1900) @Max(2200) paperYear?: number;
  @IsOptional() @IsString() @Length(1, 80) session?: string;
  @IsOptional() @IsString() @Length(1, 80) paperCode?: string;
  @IsOptional() @IsString() @Length(1, 80) bookletCode?: string;
  @IsOptional() @IsEnum(AnswerKeyType) answerKeyType?: AnswerKeyType;
  @IsOptional() @IsDateString() examDate?: string;
  @IsOptional() @IsUUID() sourceDocumentId?: string;
  @IsOptional() @IsUUID() answerKeyDocumentId?: string;
  @IsOptional() @IsString() @MaxLength(255) officialAnswerKeyRef?: string;
  @IsOptional() @IsObject() officialAnswerKeyMetadata?: Record<string, unknown>;
  @IsOptional() @ValidateNested() @Type(() => PaperScoringPolicyDto) scoringPolicy?: PaperScoringPolicyDto;
}
export class DraftOptionDto {
  @IsString() @IsIn(["A", "B", "C", "D"]) key!: string;
  @Type(() => Number) @IsInt() @Min(1) @Max(4) originalOrder!: number;
  @IsString() @Length(1, 12000) text!: string;
  @IsOptional() @IsString() @MaxLength(12000) textMl?: string;
}
export class DraftBookletMappingDto {
  @IsUUID() paperBookletId!: string;
  @IsArray() @ArrayMinSize(4) @ArrayMaxSize(4) @IsIn(["A", "B", "C", "D"], { each: true }) optionOrder!: string[];
  @IsOptional() @IsIn(["A", "B", "C", "D"]) officialCorrectOptionKey?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) answerKeyPage?: number;
}
export class CreateDraftQuestionDto {
  @IsString() @Length(1, 40) originalQuestionNumber!: string;
  @IsOptional() @IsEnum(QuestionSourceDisposition) sourceDisposition?: QuestionSourceDisposition;
  @IsString() @Length(1, 30000) questionText!: string;
  @IsOptional() @IsString() @MaxLength(30000) questionTextMl?: string;
  @IsOptional() @IsEnum(ContentLanguage) originalLanguage?: ContentLanguage;
  @IsOptional() @IsString() @MaxLength(30000) explanation?: string;
  @IsOptional() @IsString() @MaxLength(30000) explanationMl?: string;
  @IsOptional() @IsIn(["A", "B", "C", "D"]) correctOptionKey?: string;
  @IsOptional() @IsString() @MaxLength(2000) unresolvedReason?: string;
  @IsArray() @ArrayMinSize(4) @ArrayMaxSize(4) @ValidateNested({ each: true }) @Type(() => DraftOptionDto) options!: DraftOptionDto[];
  @IsOptional() @IsArray() @ArrayMaxSize(100) @IsUUID("all", { each: true }) topicIds?: string[];
  @IsOptional() @IsUUID() sourceDocumentId?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) sourcePage?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) officialAnswerKeyPage?: number;
  @IsOptional() @IsString() @MaxLength(255) officialAnswerKeyRef?: string;
  @IsOptional() @IsObject() officialAnswerMetadata?: Record<string, unknown>;
  @IsOptional() @IsArray() @ArrayMaxSize(20) @ValidateNested({ each: true }) @Type(() => DraftBookletMappingDto) bookletMappings?: DraftBookletMappingDto[];
}
export class UpdateDraftQuestionDto {
  @IsOptional() @IsString() @MaxLength(2000) revisionReason?: string;
  @IsOptional() @IsString() @MaxLength(4000) revisionEvidence?: string;
  @IsOptional() @IsIn(["A", "B", "C", "D"]) currentRuleAnswerKey?: string;
  @IsOptional() @IsEnum(QuestionSourceDisposition) sourceDisposition?: QuestionSourceDisposition;
  @IsOptional() @IsString() @Length(1, 30000) questionText?: string;
  @IsOptional() @IsString() @MaxLength(30000) questionTextMl?: string;
  @IsOptional() @IsEnum(ContentLanguage) originalLanguage?: ContentLanguage;
  @IsOptional() @IsString() @MaxLength(30000) explanation?: string;
  @IsOptional() @IsString() @MaxLength(30000) explanationMl?: string;
  @IsOptional() @IsIn(["A", "B", "C", "D"]) correctOptionKey?: string;
  @IsOptional() @IsString() @MaxLength(2000) unresolvedReason?: string;
  @IsOptional() @IsArray() @ArrayMinSize(4) @ArrayMaxSize(4) @ValidateNested({ each: true }) @Type(() => DraftOptionDto) options?: DraftOptionDto[];
  @IsOptional() @IsArray() @ArrayMaxSize(100) @IsUUID("all", { each: true }) topicIds?: string[];
  @IsOptional() @IsUUID() sourceDocumentId?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) sourcePage?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) officialAnswerKeyPage?: number;
  @IsOptional() @IsString() @MaxLength(255) officialAnswerKeyRef?: string;
  @IsOptional() @IsObject() officialAnswerMetadata?: Record<string, unknown>;
  @IsOptional() @IsArray() @ArrayMaxSize(20) @ValidateNested({ each: true }) @Type(() => DraftBookletMappingDto) bookletMappings?: DraftBookletMappingDto[];
}
