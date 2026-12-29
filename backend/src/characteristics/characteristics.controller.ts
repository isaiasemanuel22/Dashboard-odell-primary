import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
} from '@nestjs/common';
import { CharacteristicsService } from './characteristics.service';
import { CharacteristicDto } from './dto/characteristic.dto';

@Controller('characteristics')
export class CharacteristicsController {
  constructor(
    private readonly characteristicsService: CharacteristicsService,
  ) {}

  @Get()
  findAll() {
    return this.characteristicsService.findAll();
  }

  @Post()
  create(@Body() data: CharacteristicDto) {
    return this.characteristicsService.create(data);
  }

  @Patch(':id')
  update(@Param('id') id: string, @Body() data: CharacteristicDto) {
    return this.characteristicsService.update(id, data);
  }

  @Delete(':id')
  remove(@Param('id') id: string) {
    this.characteristicsService.remove(id);
    return { deleted: true };
  }
}
