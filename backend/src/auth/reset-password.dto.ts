import { IsString, Length, MaxLength, MinLength } from "class-validator";
import { CUSTOMER_PASSWORD_MIN, PASSWORD_MAX } from "./password-policy";

export class ResetPasswordDto {
  @IsString()
  @Length(43, 43)
  token!: string;

  @IsString()
  @MinLength(CUSTOMER_PASSWORD_MIN, { message: "Use at least 8 characters for your password." })
  @MaxLength(PASSWORD_MAX)
  password!: string;
}

export class ChangePasswordDto {
  @IsString()
  @Length(1, PASSWORD_MAX)
  currentPassword!: string;

  @IsString()
  @MinLength(CUSTOMER_PASSWORD_MIN, { message: "Use at least 8 characters for your password." })
  @MaxLength(PASSWORD_MAX)
  password!: string;
}
