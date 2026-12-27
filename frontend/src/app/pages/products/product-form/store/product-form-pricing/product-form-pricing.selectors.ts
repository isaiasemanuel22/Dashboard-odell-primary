import { createFeatureSelector, createSelector } from '@ngrx/store';
import { ProductFormPricingState } from './product-form-pricing.reducer';

export const selectProductFormPricingState =
  createFeatureSelector<ProductFormPricingState>('productFormPricing');

export const selectProductFormPricingVm = createSelector(
  selectProductFormPricingState,
  (state) => ({
    productType: state.productType,
    profitMarginPercent: state.appliedMarginPercent ?? state.profitMarginPercent,
    profitMarginLabel: state.profitMarginLabel,
    totalCost: state.totalCost,
    price: state.price,
    profit: state.profit,
    calculating: state.calculating,
    costBreakdown: state.costBreakdown,
    componentsPrice: state.componentsPrice,
  }),
);
