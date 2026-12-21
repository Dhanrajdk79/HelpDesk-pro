import { Transform } from 'class-transformer';
import { IsDateString, IsEnum, IsOptional, IsUUID } from 'class-validator';
import { TicketPriority, TicketStatus } from '@prisma/client';
import { PaginationQueryDto } from '../../common/dto/pagination.dto';

const toList = ({ value }: { value: unknown }) =>
  value === undefined || value === '' ? undefined : (Array.isArray(value) ? value : String(value).split(',')).map((v) => String(v).trim()).filter(Boolean);

export const EXPORT_TYPES = ['summary', 'tickets', 'status', 'priority', 'category', 'team', 'staff', 'monthly'] as const;

export class ReportQueryDto {
  /** Ticket creation date range (inclusive). */
  @IsOptional() @IsDateString() from?: string;
  @IsOptional() @IsDateString() to?: string;
  @IsOptional() @IsUUID() teamId?: string;
  @IsOptional() @IsUUID() staffId?: string;
  @IsOptional() @IsUUID() categoryId?: string;
  @IsOptional() @Transform(toList) @IsEnum(TicketStatus, { each: true }) status?: TicketStatus[];
  @IsOptional() @Transform(toList) @IsEnum(TicketPriority, { each: true }) priority?: TicketPriority[];
}

export class ActivityQueryDto extends PaginationQueryDto {
  @IsOptional() @IsUUID() staffId?: string;
  @IsOptional() @IsDateString() from?: string;
  @IsOptional() @IsDateString() to?: string;
}
