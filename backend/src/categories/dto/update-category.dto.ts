import {
  IsArray,
  IsEnum,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import { ProductType } from '../../common/enums';

export class UpdateCategoryDto {
  @IsOptional()
  @IsString()
  @MaxLength(255)
  name?: string;

  @IsOptional()
  @IsArray()
  @IsEnum(ProductType, { each: true })
  productTypes?: ProductType[];

  /** null la vuelve principal; omitido no cambia. */
  @IsOptional()
  @IsString()
  @MaxLength(64)
  parentId?: string | null;
}
