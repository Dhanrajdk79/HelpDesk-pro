import { Transform } from 'class-transformer';
import { IsEmail, IsOptional, IsString, Matches, MaxLength, MinLength } from 'class-validator';
import { PASSWORD_MESSAGE, PASSWORD_PATTERN } from '../password';

const trimLower = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim().toLowerCase() : value);
const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class RegisterDto {
  @Transform(trim) @IsString() @MinLength(2) @MaxLength(80) name: string;
  @Transform(trimLower) @IsEmail({}, { message: 'Enter a valid email address' }) @MaxLength(120) email: string;
  @IsString() @Matches(PASSWORD_PATTERN, { message: PASSWORD_MESSAGE }) password: string;
  @IsOptional() @Transform(trim) @IsString() @Matches(/^[0-9+()\-\s]{7,20}$/, { message: 'Enter a valid phone number' }) phone?: string;
}

export class LoginDto {
  @Transform(trimLower) @IsEmail({}, { message: 'Enter a valid email address' }) email: string;
  @IsString() @MinLength(1) @MaxLength(72) password: string;
}

export class ChangePasswordDto {
  @IsString() @MinLength(1) @MaxLength(72) currentPassword: string;
  @IsString() @Matches(PASSWORD_PATTERN, { message: PASSWORD_MESSAGE }) newPassword: string;
}

export class UpdateProfileDto {
  @IsOptional() @Transform(trim) @IsString() @MinLength(2) @MaxLength(80) name?: string;
  @IsOptional() @Transform(trim) @IsString() @Matches(/^[0-9+()\-\s]{0,20}$/, { message: 'Enter a valid phone number' }) phone?: string;
}
