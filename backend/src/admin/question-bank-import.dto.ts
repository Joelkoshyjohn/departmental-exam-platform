import { IsIn, IsOptional, IsString, MaxLength } from "class-validator";
export class SourceProvenanceDto {
  @IsString() @MaxLength(2000) provenance!: string;
  @IsString() @MaxLength(500) sourceOwner!: string;
  @IsIn(["UNKNOWN", "CONFIRMED", "NOT_GRANTED"]) reproductionPermissionStatus!: "UNKNOWN" | "CONFIRMED" | "NOT_GRANTED";
  @IsOptional() @IsString() @MaxLength(500) permissionEvidenceRef?: string;
}
