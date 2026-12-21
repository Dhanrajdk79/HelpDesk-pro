import { Body, Controller, Get, Param, ParseUUIDPipe, Post, UploadedFiles, UseInterceptors } from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import { MAX_FILES_PER_UPLOAD, UploadedFileLike } from '../attachments/file-validation';
import { uploadOptions } from '../attachments/upload-options';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { AuthUser } from '../common/types';
import { CreateMessageDto } from './dto/message.dto';
import { MessagesService } from './messages.service';

@Controller('tickets/:id/messages')
export class MessagesController {
  constructor(private readonly messages: MessagesService) {}

  @Get()
  list(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.messages.list(user, id);
  }

  /** multipart/form-data: body, type (PUBLIC_REPLY | INTERNAL_NOTE), files[] */
  @Post()
  @UseInterceptors(FilesInterceptor('files', MAX_FILES_PER_UPLOAD, uploadOptions))
  create(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: CreateMessageDto, @UploadedFiles() files: UploadedFileLike[]) {
    return this.messages.create(user, id, dto, files);
  }
}
