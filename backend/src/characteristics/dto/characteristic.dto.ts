import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsOptional,
  IsString,
  ValidateNested,
} from 'class-validator';

// Obligatorios y largos los valida el servicio, con mensajes en español.
export class CharacteristicOptionDto {
  @IsOptional()
  @IsString()
  id?: string;

  @IsOptional()
  @IsString()
  label?: string;
}

export class CharacteristicDto {
  @IsOptional()
  @IsString()
  name?: string;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CharacteristicOptionDto)
  options?: CharacteristicOptionDto[];

  @IsOptional()
  @IsBoolean()
  forSupplies?: boolean;

  @IsOptional()
  @IsBoolean()
  forProducts?: boolean;

  @IsOptional()
  @IsBoolean()
  chosenOnSale?: boolean;
}
