import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query, UploadedFiles, UseInterceptors } from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import { Role } from '@prisma/client';
import { MAX_FILES_PER_UPLOAD, UploadedFileLike } from '../attachments/file-validation';
import { uploadOptions } from '../attachments/upload-options';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { AuthUser } from '../common/types';
import { ChangeStatusDto, CreateTicketDto, ReopenTicketDto, TicketQueryDto, UpdateTicketDto } from './dto/tickets.dto';
import { TicketsService } from './tickets.service';

@Controller('tickets')
export class TicketsController {
  constructor(private readonly tickets: TicketsService) {}

  /** Server-side search, filters, sorting and pagination, always inside the user's scope. */
  @Get()
  list(@CurrentUser() user: AuthUser, @Query() query: TicketQueryDto) {
    return this.tickets.list(user, query);
  }

  /** multipart/form-data: categoryId, subject, description, priority, [customerId], files[] */
  @Post()
  @Roles(Role.CUSTOMER, Role.ADMIN)
  @UseInterceptors(FilesInterceptor('files', MAX_FILES_PER_UPLOAD, uploadOptions))
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateTicketDto, @UploadedFiles() files: UploadedFileLike[]) {
    return this.tickets.create(user, dto, files);
  }

  @Get(':id')
  findOne(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.tickets.findOne(user, id);
  }

  @Patch(':id')
  update(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateTicketDto) {
    return this.tickets.update(user, id, dto);
  }

  @Post(':id/status')
  @HttpCode(200)
  @Roles(Role.SUPPORT_STAFF, Role.ADMIN)
  changeStatus(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ChangeStatusDto) {
    return this.tickets.changeStatus(user, id, dto);
  }

  @Post(':id/reopen')
  @HttpCode(200)
  reopen(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ReopenTicketDto) {
    return this.tickets.reopen(user, id, dto);
  }

  @Post(':id/close')
  @HttpCode(200)
  close(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.tickets.close(user, id);
  }

  @Get(':id/history')
  history(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.tickets.timeline(user, id);
  }

  @Get(':id/status-history')
  @Roles(Role.SUPPORT_STAFF, Role.ADMIN)
  statusHistory(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.tickets.statusHistory(user, id);
  }
}
