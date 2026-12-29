import type { LineCharacteristic } from '../../core/models';

export interface SaleCartLine {
  key: string;
  productId: string;
  productName: string;
  /** Lo elegido (§31); distingue líneas del mismo producto. */
  characteristics?: LineCharacteristic[];
  quantity: number;
  unitPrice: number;
}
