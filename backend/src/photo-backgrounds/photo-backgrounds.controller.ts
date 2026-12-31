import { Body, Controller, Delete, Get, Param, Post } from '@nestjs/common';
import { PhotoBackgroundDto } from './dto/photo-background.dto';
import { PhotoBackgroundsService } from './photo-backgrounds.service';

@Controller('photo-backgrounds')
export class PhotoBackgroundsController {
  constructor(private readonly backgrounds: PhotoBackgroundsService) {}

  @Get()
  findAll() {
    return this.backgrounds.findAll();
  }

  @Post()
  create(@Body() data: PhotoBackgroundDto) {
    return this.backgrounds.create(data);
  }

  @Delete(':id')
  remove(@Param('id') id: string) {
    this.backgrounds.remove(id);
    return { deleted: true };
  }
}
