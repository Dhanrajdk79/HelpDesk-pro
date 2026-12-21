import { Controller, Get, Param, Query, Res } from '@nestjs/common';
import { Role } from '@prisma/client';
import { Response } from 'express';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { AuthUser } from '../common/types';
import { ActivityQueryDto, ReportQueryDto } from './dto/report-query.dto';
import { ReportsService } from './reports.service';

@Controller('reports')
export class ReportsController {
  constructor(private readonly reports: ReportsService) {}

  @Get('overview')
  @Roles(Role.ADMIN)
  overview(@Query() query: ReportQueryDto) {
    return this.reports.overview(query);
  }

  @Get('staff-activity')
  @Roles(Role.ADMIN)
  staffActivity(@Query() query: ActivityQueryDto) {
    return this.reports.staffActivity(query);
  }

  /** Support staff see only their own statistics. */
  @Get('my-performance')
  @Roles(Role.SUPPORT_STAFF, Role.ADMIN)
  myPerformance(@CurrentUser() user: AuthUser) {
    return this.reports.myPerformance(user.id);
  }

  /** CSV download: /reports/export/summary|tickets|status|priority|category|team|staff|monthly */
  @Get('export/:type')
  @Roles(Role.ADMIN)
  async export(@Param('type') type: string, @Query() query: ReportQueryDto, @Res() res: Response) {
    const { filename, csv } = await this.reports.exportCsv(type, query);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('Cache-Control', 'no-store');
    res.send('\uFEFF' + csv); // BOM so Excel on Windows opens UTF-8 correctly
  }
}
