import { IsIn, IsInt, IsOptional, IsString, IsUUID, Max, MaxLength, Min } from "class-validator";
import { ContentLanguage } from "../generated/prisma/client";

export class StartAttemptDto {
  @IsUUID() @IsOptional() paperId?: string;
  @IsString() @MaxLength(80) @IsOptional() bookletCode?: string;
  @IsInt() @Min(1) @Max(100) @IsOptional() questionCount?: number;
  @IsIn([ContentLanguage.EN, ContentLanguage.ML]) @IsOptional() language?: ContentLanguage;
}

export class SaveAnswerDto {
  @IsIn(["A", "B", "C", "D"]) @IsOptional() optionKey?: string | null;
}

export class AttemptLanguageDto {
  @IsIn([ContentLanguage.EN, ContentLanguage.ML]) language!: ContentLanguage;
}
