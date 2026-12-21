import { Transform, Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsBoolean, IsEmail, IsEnum, IsOptional, IsString, IsUUID, Matches, MaxLength, MinLength } from 'class-validator';
import { Role } from '@prisma/client';
import { PaginationQueryDto } from '../../common/dto/pagination.dto';
import { PASSWORD_MESSAGE, PASSWORD_PATTERN } from '../../auth/password';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const trimLower = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim().toLowerCase() : value);
const toBool = ({ value }: { value: unknown }) => (value === 'true' ? true : value === 'false' ? false : value);

export class CreateUserDto {
  @Transform(trim) @IsString() @MinLength(2) @MaxLength(80) name: string;
  @Transform(trimLower) @IsEmail() @MaxLength(120) email: string;
  @IsString() @Matches(PASSWORD_PATTERN, { message: PASSWORD_MESSAGE }) password: string;
  @IsOptional() @Transform(trim) @IsString() @Matches(/^[0-9+()\-\s]{0,20}$/, { message: 'Enter a valid phone number' }) phone?: string;
  @IsEnum(Role) role: Role;
  @IsOptional() @IsArray() @ArrayMaxSize(10) @IsUUID('all', { each: true }) teamIds?: string[];
  @IsOptional() @IsArray() @ArrayMaxSize(10) @IsUUID('all', { each: true }) leadTeamIds?: string[];
}

export class UpdateUserDto {
  @IsOptional() @Transform(trim) @IsString() @MinLength(2) @MaxLength(80) name?: string;
  @IsOptional() @Transform(trimLower) @IsEmail() @MaxLength(120) email?: string;
  @IsOptional() @Transform(trim) @IsString() @Matches(/^[0-9+()\-\s]{0,20}$/, { message: 'Enter a valid phone number' }) phone?: string;
  @IsOptional() @IsEnum(Role) role?: Role;
  @IsOptional() @IsArray() @ArrayMaxSize(10) @IsUUID('all', { each: true }) teamIds?: string[];
  @IsOptional() @IsArray() @ArrayMaxSize(10) @IsUUID('all', { each: true }) leadTeamIds?: string[];
}

export class UpdateUserStatusDto {
  @IsBoolean() isActive: boolean;
}

export class AdminResetPasswordDto {
  @IsString() @Matches(PASSWORD_PATTERN, { message: PASSWORD_MESSAGE }) password: string;
}

export class UserQueryDto extends PaginationQueryDto {
  @IsOptional() @IsString() @MaxLength(100) search?: string;
  @IsOptional() @IsEnum(Role) role?: Role;
  @IsOptional() @Transform(toBool) @IsBoolean() isActive?: boolean;
  @IsOptional() @IsUUID() teamId?: string;
}

export class StaffQueryDto {
  @IsOptional() @IsUUID() teamId?: string;
  @IsOptional() @Type(() => String) @IsString() includeAdmins?: string;
}
