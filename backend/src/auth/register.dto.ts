import { Transform } from "class-transformer";
import { IsEmail, IsString, MaxLength, MinLength } from "class-validator";
import { CUSTOMER_PASSWORD_MIN, PASSWORD_MAX } from "./password-policy";

export class RegisterDto {
  @Transform(({ value }) => (typeof value === "string" ? value.trim() : value))
  @IsString()
  @MinLength(1)
  @MaxLength(120)
  name!: string;

  @Transform(({ value }) =>
    typeof value === "string" ? value.trim().toLowerCase() : value,
  )
  @IsEmail()
  @MaxLength(320)
  email!: string;

  @IsString()
  @MinLength(CUSTOMER_PASSWORD_MIN, { message: "Use at least 8 characters for your password." })
  @MaxLength(PASSWORD_MAX)
  password!: string;
}
