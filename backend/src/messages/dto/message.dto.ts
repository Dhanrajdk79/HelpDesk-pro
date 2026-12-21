import { Transform } from 'class-transformer';
import { IsEnum, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import { MessageType } from '@prisma/client';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class CreateMessageDto {
  @Transform(trim) @IsString() @MinLength(1, { message: 'Write a message' }) @MaxLength(5000) body: string;
  @IsOptional() @IsEnum(MessageType) type?: MessageType;
}
