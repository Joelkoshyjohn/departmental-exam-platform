import { IsString, Length, Matches, MaxLength } from "class-validator";

export class AdminMfaChallengeDto { @IsString() @Length(43, 43) challengeToken!: string; }
export class AdminMfaCodeDto extends AdminMfaChallengeDto { @IsString() @Matches(/^\d{6}$/) code!: string; }
export class AdminMfaRecoveryDto extends AdminMfaChallengeDto { @IsString() @MaxLength(64) recoveryCode!: string; }
