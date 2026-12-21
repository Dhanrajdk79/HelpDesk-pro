import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { EscalationAction, EscalationCondition, TicketPriority } from '@prisma/client';

export class SlaRuleItemDto {
  @IsEnum(TicketPriority) priority: TicketPriority;
  @IsInt() @Min(5) @Max(60 * 24 * 30) firstResponseMinutes: number;
  @IsInt() @Min(5) @Max(60 * 24 * 90) resolutionMinutes: number;
  @IsInt() @Min(10) @Max(99) warningPercent: number;
}

export class UpdateSlaRulesDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(4)
  @ValidateNested({ each: true })
  @Type(() => SlaRuleItemDto)
  rules: SlaRuleItemDto[];
}

export class CreateEscalationRuleDto {
  @IsString() @MinLength(3) @MaxLength(100) name: string;
  @IsOptional() @IsString() @MaxLength(300) description?: string;
  @IsEnum(EscalationCondition) condition: EscalationCondition;
  @IsOptional() @IsEnum(TicketPriority) priority?: TicketPriority | null;
  @IsInt() @Min(0) @Max(60 * 24 * 30) thresholdMinutes: number;
  @IsEnum(EscalationAction) action: EscalationAction;
  @IsOptional() @IsBoolean() isActive?: boolean;
}

export class UpdateEscalationRuleDto {
  @IsOptional() @IsString() @MinLength(3) @MaxLength(100) name?: string;
  @IsOptional() @IsString() @MaxLength(300) description?: string;
  @IsOptional() @IsEnum(EscalationCondition) condition?: EscalationCondition;
  @IsOptional() @IsEnum(TicketPriority) priority?: TicketPriority | null;
  @IsOptional() @IsInt() @Min(0) @Max(60 * 24 * 30) thresholdMinutes?: number;
  @IsOptional() @IsEnum(EscalationAction) action?: EscalationAction;
  @IsOptional() @IsBoolean() isActive?: boolean;
}
