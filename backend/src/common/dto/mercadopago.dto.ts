import { OmitType } from '@nestjs/mapped-types';
import {
  IsBoolean,
  IsIn,
  IsNumber,
  IsOptional,
  IsString,
  MaxLength,
  Min,
} from 'class-validator';
import { CreateRetailSaleDto } from './sale.dto';

/** Link de pago de un pedido o presupuesto (§29.6). */
export class CreatePaymentLinkDto {
  @IsIn(['order', 'quote'])
  kind!: 'order' | 'quote';

  @IsString()
  @MaxLength(64)
  refId!: string;

  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  amount!: number;

  @IsOptional()
  @IsBoolean()
  deposit?: boolean;
}

/** QR de una venta de feria: el monto lo calcula el servidor. */
export class CreateFairQrDto extends OmitType(CreateRetailSaleDto, [
  'method',
  'account',
  'fee',
  'fairId',
] as const) {
  @IsString()
  @MaxLength(64)
  fairId!: string;
}
