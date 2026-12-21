import { Transform } from 'class-transformer';
import {
  IsDateString,
  IsEnum,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  MinLength,
  ValidateIf,
} from 'class-validator';
import { TicketPriority, TicketStatus } from '@prisma/client';
import { PaginationQueryDto } from '../../common/dto/pagination.dto';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
/** Accepts "OPEN,ASSIGNED" or repeated query params and returns an array. */
const toList = ({ value }: { value: unknown }) =>
  value === undefined || value === '' ? undefined : (Array.isArray(value) ? value : String(value).split(',')).map((v) => String(v).trim()).filter(Boolean);

/** Multipart form fields arrive as strings; class-validator checks them here. */
export class CreateTicketDto {
  @IsUUID('all', { message: 'Choose a category' }) categoryId: string;
  @Transform(trim) @IsString() @MinLength(5, { message: 'Subject must be at least 5 characters' }) @MaxLength(150) subject: string;
  @Transform(trim) @IsString() @MinLength(10, { message: 'Description must be at least 10 characters' }) @MaxLength(5000) description: string;
  @IsEnum(TicketPriority) priority: TicketPriority;
  /** Admin only: create on behalf of this customer. */
  @IsOptional() @IsUUID() customerId?: string;
}

export class UpdateTicketDto {
  @IsOptional() @Transform(trim) @IsString() @MinLength(5) @MaxLength(150) subject?: string;
  @IsOptional() @Transform(trim) @IsString() @MinLength(10) @MaxLength(5000) description?: string;
  @IsOptional() @IsUUID() categoryId?: string;
  @IsOptional() @IsEnum(TicketPriority) priority?: TicketPriority;
  /** ISO date-time, or null to go back to the SLA-calculated due date. */
  @IsOptional() @ValidateIf((_o, v) => v !== null) @IsDateString() dueAt?: string | null;
  /** Optimistic locking: the updatedAt value the client last saw. */
  @IsOptional() @IsDateString() expectedUpdatedAt?: string;
}

export class ChangeStatusDto {
  @IsEnum(TicketStatus) status: TicketStatus;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(1000) note?: string;
  @IsOptional() @Transform(trim) @IsString() @MinLength(10, { message: 'Resolution summary must be at least 10 characters' }) @MaxLength(5000) resolutionSummary?: string;
  @IsOptional() @IsDateString() expectedUpdatedAt?: string;
}

export class ReopenTicketDto {
  @Transform(trim) @IsString() @MinLength(5, { message: 'Tell us why you are reopening (at least 5 characters)' }) @MaxLength(2000) reason: string;
}

export const SORT_FIELDS = ['createdAt', 'updatedAt', 'dueAt', 'priority', 'status', 'reference', 'subject'] as const;

export class TicketQueryDto extends PaginationQueryDto {
  @IsOptional() @Transform(trim) @IsString() @MaxLength(100) search?: string;
  @IsOptional() @Transform(toList) @IsEnum(TicketStatus, { each: true }) status?: TicketStatus[];
  @IsOptional() @Transform(toList) @IsEnum(TicketPriority, { each: true }) priority?: TicketPriority[];
  @IsOptional() @IsUUID() categoryId?: string;
  @IsOptional() @IsUUID() teamId?: string;
  /** "me", "unassigned" or a user id. */
  @IsOptional() @Matches(/^(me|unassigned|[0-9a-fA-F-]{36})$/) assignedTo?: string;
  @IsOptional() @IsUUID() customerId?: string;
  @IsOptional() @IsIn(['true', 'false']) overdue?: string;
  @IsOptional() @IsDateString() dueFrom?: string;
  @IsOptional() @IsDateString() dueTo?: string;
  @IsOptional() @IsDateString() createdFrom?: string;
  @IsOptional() @IsDateString() createdTo?: string;
  @IsOptional() @IsIn(SORT_FIELDS as unknown as string[]) sortBy?: (typeof SORT_FIELDS)[number];
  @IsOptional() @IsIn(['asc', 'desc']) sortOrder?: 'asc' | 'desc';
}
