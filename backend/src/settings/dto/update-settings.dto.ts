import { IsBoolean, IsEmail, IsInt, IsOptional, IsString, Max, MaxLength, Min, MinLength } from 'class-validator';

export class UpdateSettingsDto {
  @IsOptional() @IsString() @MinLength(2) @MaxLength(80) companyName?: string;
  @IsOptional() @IsEmail() supportEmail?: string;
  @IsOptional() @IsBoolean() customerReopenAllowed?: boolean;
  @IsOptional() @IsInt() @Min(0) @Max(90) reopenWindowDays?: number;
  @IsOptional() @IsInt() @Min(0) @Max(20) maxReopens?: number;
  @IsOptional() @IsInt() @Min(0) @Max(90) autoCloseDays?: number;
  @IsOptional() @IsBoolean() customerCanEditOpenTicket?: boolean;
}
