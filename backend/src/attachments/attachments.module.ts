import { Global, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AttachmentsController } from './attachments.controller';
import { AttachmentsService } from './attachments.service';
import { LocalStorageDriver } from './storage/local-storage.driver';
import { STORAGE_DRIVER, StorageDriver } from './storage/storage.driver';
import { SupabaseStorageDriver } from './storage/supabase-storage.driver';

@Global()
@Module({
  controllers: [AttachmentsController],
  providers: [
    AttachmentsService,
    {
      provide: STORAGE_DRIVER,
      inject: [ConfigService],
      useFactory: (config: ConfigService): StorageDriver => {
        const driver = config.get<string>('STORAGE_DRIVER', 'local');
        if (driver === 'supabase') {
          return new SupabaseStorageDriver(
            config.get<string>('SUPABASE_URL', ''),
            config.get<string>('SUPABASE_SERVICE_KEY', ''),
            config.get<string>('SUPABASE_BUCKET', 'ticket-attachments'),
          );
        }
        return new LocalStorageDriver(config.get<string>('UPLOAD_DIR', './uploads'));
      },
    },
  ],
  exports: [AttachmentsService],
})
export class AttachmentsModule {}
