import { IsNotEmpty, IsString, MaxLength } from 'class-validator';

export class MergeCategoryDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  targetId!: string;
}
