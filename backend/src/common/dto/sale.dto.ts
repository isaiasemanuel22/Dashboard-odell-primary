import {
  IsArray,
  IsEnum,
  IsIn,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { LOSS_REASON_CODES, LOSS_REASON_NOTE_MAX } from '../loss-reason';
import { PartialType } from '@nestjs/mapped-types';
import { Type } from 'class-transformer';
import { PaymentMethod, TreasuryAccount } from '../enums';
import { CharacteristicSelectionDto } from './characteristic-selection.dto';

export class CreateRetailSaleItemDto {
  @IsOptional()
  @IsString()
  @MaxLength(64)
  productId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  productName?: string;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CharacteristicSelectionDto)
  characteristics?: CharacteristicSelectionDto[];

  @IsNumber()
  @Min(0.0001)
  quantity!: number;

  @IsNumber()
  @Min(0)
  unitPrice!: number;
}

export class CreateRetailSaleDto {
  @ValidateNested({ each: true })
  @Type(() => CreateRetailSaleItemDto)
  items!: CreateRetailSaleItemDto[];

  @IsOptional()
  @IsString()
  notes?: string;

  @IsOptional()
  @IsString()
  soldAt?: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  discountPercent?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  discountAmount?: number;

  @IsOptional()
  @IsString()
  @IsIn(LOSS_REASON_CODES)
  lossReason?: string;

  @IsOptional()
  @IsString()
  @MaxLength(LOSS_REASON_NOTE_MAX)
  lossReasonNote?: string;

  @IsOptional()
  @IsEnum(PaymentMethod)
  method?: PaymentMethod;

  @IsOptional()
  @IsEnum(TreasuryAccount)
  account?: TreasuryAccount;

  /** Comisión del medio de pago en pesos (≤ total: lo valida el servicio). */
  @IsOptional()
  @IsNumber()
  @Min(0)
  fee?: number;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  fairId?: string;
}

export class MarkInvoiceDto {
  @IsString()
  @Matches(/^\d{1,5}-\d{1,8}$/, {
    message: 'El número de factura debe tener el formato 0003-00000041',
  })
  number!: string;

  @IsOptional()
  @IsString()
  issuedAt?: string;
}

export class UpdateRetailSaleDto extends PartialType(CreateRetailSaleDto) {}
