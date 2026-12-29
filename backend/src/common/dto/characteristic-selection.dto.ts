import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  MaxLength,
  ValidateNested,
} from 'class-validator';

/** Elección de una línea (§31). `name` y `label` los pisa el servidor. */
export class CharacteristicSelectionDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  characteristicId!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  optionId!: string;

  @IsOptional()
  @IsString()
  name!: string;

  @IsOptional()
  @IsString()
  label!: string;
}

export class OptionRefDto {
  @IsString()
  @IsNotEmpty()
  characteristicId!: string;

  @IsString()
  @IsNotEmpty()
  optionId!: string;
}

export class ProductCharacteristicDto {
  @IsString()
  @IsNotEmpty()
  characteristicId!: string;

  @IsArray()
  @ArrayMaxSize(200)
  @IsString({ each: true })
  optionIds!: string[];

  @IsBoolean()
  separatesStock!: boolean;

  @IsOptional()
  @IsBoolean()
  allOptions?: boolean;
}

export class VariantStockCellDto {
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => OptionRefDto)
  options!: OptionRefDto[];

  @IsNumber()
  quantity!: number;
}

export class VariantPriceOptionDto {
  @IsString()
  @IsNotEmpty()
  characteristicId!: string;

  @IsArray()
  @IsString({ each: true })
  optionIds!: string[];
}

export class VariantPriceDto {
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => VariantPriceOptionDto)
  options!: VariantPriceOptionDto[];

  @IsNumber()
  price!: number;
}
