import { Module } from '@nestjs/common';
import { ProductsModule } from '../products/products.module';
import { UploadModule } from '../upload/upload.module';
import { PhotoBackgroundsController } from './photo-backgrounds.controller';
import { PhotoBackgroundsService } from './photo-backgrounds.service';

@Module({
  imports: [ProductsModule, UploadModule],
  controllers: [PhotoBackgroundsController],
  providers: [PhotoBackgroundsService],
})
export class PhotoBackgroundsModule {}
