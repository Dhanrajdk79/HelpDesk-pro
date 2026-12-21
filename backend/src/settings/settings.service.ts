import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { UpdateSettingsDto } from './dto/update-settings.dto';

export interface AppSettings {
  companyName: string;
  supportEmail: string;
  customerReopenAllowed: boolean;
  reopenWindowDays: number;
  maxReopens: number;
  autoCloseDays: number;
  customerCanEditOpenTicket: boolean;
}

export const DEFAULT_SETTINGS: AppSettings = {
  companyName: 'HelpDesk Pro',
  supportEmail: 'support@helpdeskpro.test',
  customerReopenAllowed: true,
  reopenWindowDays: 7,
  maxReopens: 3,
  autoCloseDays: 5,
  customerCanEditOpenTicket: true,
};

/** Key-value application settings stored in the AppSetting table, with safe defaults. */
@Injectable()
export class SettingsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogsService,
  ) {}

  async getAll(): Promise<AppSettings> {
    const rows = await this.prisma.appSetting.findMany();
    const settings: Record<string, unknown> = { ...DEFAULT_SETTINGS };
    for (const row of rows) {
      if (row.key in DEFAULT_SETTINGS) settings[row.key] = row.value;
    }
    return settings as unknown as AppSettings;
  }

  async update(dto: UpdateSettingsDto, actorId: string, ip?: string): Promise<AppSettings> {
    const before = await this.getAll();
    const entries = Object.entries(dto).filter(([key, value]) => key in DEFAULT_SETTINGS && value !== undefined);
    await this.prisma.$transaction(async (tx) => {
      for (const [key, value] of entries) {
        await tx.appSetting.upsert({
          where: { key },
          create: { key, value: value as never },
          update: { value: value as never },
        });
      }
      await this.audit.log(
        { actorId, action: 'SETTINGS_UPDATED', entityType: 'AppSetting', before, after: Object.fromEntries(entries), ipAddress: ip },
        tx,
      );
    });
    return this.getAll();
  }
}
