import { Transform } from 'class-transformer';
import { IsOptional, IsString, IsUUID, MaxLength, ValidateIf } from 'class-validator';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class AssignTicketDto {
  /** Staff/admin user id; null unassigns (returns the ticket to the team queue). */
  @ValidateIf((_o, v) => v !== null) @IsUUID() assigneeId: string | null;
  /** Optional: move the ticket to this team at the same time. */
  @IsOptional() @IsUUID() teamId?: string;
  /** Required when the ticket already has a different assignee (BR-15). */
  @IsOptional() @Transform(trim) @IsString() @MaxLength(500) reason?: string;
}
