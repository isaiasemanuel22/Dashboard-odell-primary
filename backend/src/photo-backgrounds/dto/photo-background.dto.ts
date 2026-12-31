import { IsOptional, IsString } from 'class-validator';

// Obligatorios y largos los valida el servicio, con mensajes en español.
export class PhotoBackgroundDto {
  @IsOptional()
  @IsString()
  name?: string;

  @IsOptional()
  @IsString()
  url?: string;
}
