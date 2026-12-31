import { IsBoolean, IsOptional } from 'class-validator';

/** Qué stock va a la tienda cuando en Odell es 0 (§29.6). */
export class StockChoiceDto {
  /** true = sin límite; false = 0. Con stock en Odell no se usa. */
  @IsOptional()
  @IsBoolean()
  unlimitedStock?: boolean;
}
