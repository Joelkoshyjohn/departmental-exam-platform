import { IsIn, IsInt, IsOptional, IsString, IsUUID, Max, MaxLength, Min } from "class-validator";
import { Type } from "class-transformer";

export class CreateBookmarkDto {
  @IsUUID() questionId!: string;
}

export class StartRevisionDto {
  @IsInt() @Min(1) @Max(100) @IsOptional() questionCount?: number;
  @IsIn(["EN", "ML"]) @IsOptional() language?: "EN" | "ML";
}

export class StartSavedRevisionDto extends StartRevisionDto {
  @IsUUID() @IsOptional() subjectId?: string;
  @IsUUID() @IsOptional() questionId?: string;
}

export class BookmarkSearchDto {
  @IsString() @MaxLength(200) @IsOptional() search?: string;
  @IsUUID() @IsOptional() examId?: string;
  @IsUUID() @IsOptional() subjectId?: string;
  @IsUUID() @IsOptional() topicId?: string;
  @Type(() => Number) @IsInt() @Min(1) @Max(100000) @IsOptional() page?: number;
  @Type(() => Number) @IsInt() @Min(1) @Max(100) @IsOptional() pageSize?: number;
}
