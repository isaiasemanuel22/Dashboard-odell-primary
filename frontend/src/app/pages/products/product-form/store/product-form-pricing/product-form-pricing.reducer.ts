import { createReducer, on } from '@ngrx/store';
import { CostBreakdown, ProductType } from '../../../../../core/models';
import { ProductFormPricingCalculationService } from './product-form-pricing-calculation.service';
import { ProductFormPricingActions } from './product-form-pricing.actions';

export interface ProductFormPricingState {
  productType: ProductType | null;
  profitMarginPercent: number;
  profitMarginLabel: string;
  contributions: Record<string, number>;
  totalCost: number;
  componentsPrice: number;
  suggestedPrice: number | null;
  catalogPrice: number | null;
  price: number;
  profit: number;
  calculating: boolean;
  costBreakdown: CostBreakdown | null;
  appliedMarginPercent: number | null;
  /** Precio de insumos con ajustes por línea (§16.6); null = fórmula de siempre. */
  supplyPriceOverride: number | null;
  packagingPriceOverride: number | null;
  /** % guardado del proceso; null = margen del área. */
  processMarginPercent: number | null;
}

const calculator = new ProductFormPricingCalculationService();

export const initialProductFormPricingState: ProductFormPricingState = {
  productType: null,
  profitMarginPercent: 0,
  profitMarginLabel: '',
  contributions: {},
  totalCost: 0,
  componentsPrice: 0,
  suggestedPrice: null,
  catalogPrice: null,
  price: 0,
  profit: 0,
  calculating: false,
  costBreakdown: null,
  appliedMarginPercent: null,
  supplyPriceOverride: null,
  packagingPriceOverride: null,
  processMarginPercent: null,
};

function withTotalCost(
  state: ProductFormPricingState,
  contributions: Record<string, number>,
): ProductFormPricingState {
  return {
    ...state,
    contributions,
    totalCost: calculator.sumContributions(contributions),
  };
}

export const productFormPricingReducer = createReducer(
  initialProductFormPricingState,
  on(ProductFormPricingActions.reset, () => initialProductFormPricingState),
  on(ProductFormPricingActions.setProductTypeMargin, (state, action) => {
    const keepCatalog = (state.catalogPrice ?? 0) > 0;
    return {
      ...initialProductFormPricingState,
      productType: action.productType,
      profitMarginPercent: action.profitMarginPercent,
      profitMarginLabel: action.profitMarginLabel,
      catalogPrice: keepCatalog ? state.catalogPrice : null,
      contributions: keepCatalog ? state.contributions : {},
      totalCost: keepCatalog ? state.totalCost : 0,
      componentsPrice: keepCatalog ? state.componentsPrice : 0,
      suggestedPrice: keepCatalog ? state.suggestedPrice : null,
      price: keepCatalog ? Number(state.catalogPrice) : 0,
      profit: keepCatalog ? Number(state.catalogPrice) - state.totalCost : 0,
      costBreakdown: keepCatalog ? state.costBreakdown : null,
      supplyPriceOverride: state.supplyPriceOverride,
      packagingPriceOverride: state.packagingPriceOverride,
      processMarginPercent: state.processMarginPercent,
    };
  }),
  on(ProductFormPricingActions.setCostContribution, (state, { source, cost }) =>
    withTotalCost(state, {
      ...state.contributions,
      [source]: Math.max(0, Number(cost) || 0),
    }),
  ),
  on(ProductFormPricingActions.clearCostContribution, (state, { source }) => {
    const contributions = { ...state.contributions };
    delete contributions[source];
    return withTotalCost(state, contributions);
  }),
  on(ProductFormPricingActions.setComponentsPrice, (state, { componentsPrice }) => ({
    ...state,
    componentsPrice: Math.max(0, Number(componentsPrice) || 0),
  })),
  on(ProductFormPricingActions.setCalculating, (state, { calculating }) => ({
    ...state,
    calculating,
  })),
  on(ProductFormPricingActions.setCostBreakdown, (state, { costBreakdown }) => ({
    ...state,
    costBreakdown,
  })),
  on(ProductFormPricingActions.setSuggestedPrice, (state, { suggestedPrice }) => ({
    ...state,
    suggestedPrice:
      suggestedPrice != null && Number(suggestedPrice) > 0
        ? Number(suggestedPrice)
        : null,
  })),
  on(ProductFormPricingActions.setCatalogPrice, (state, { catalogPrice }) => ({
    ...state,
    catalogPrice:
      catalogPrice != null && Number(catalogPrice) > 0
        ? Number(catalogPrice)
        : null,
  })),
  on(ProductFormPricingActions.setPriceAdjustments, (state, action) => ({
    ...state,
    supplyPriceOverride: action.supplyPrice,
    packagingPriceOverride: action.packagingPrice,
    processMarginPercent: action.processMarginPercent,
  })),
  on(ProductFormPricingActions.setAppliedMargin, (state, { appliedMarginPercent }) => ({
    ...state,
    appliedMarginPercent,
  })),
  on(ProductFormPricingActions.setPricingResult, (state, action) => ({
    ...state,
    totalCost: action.totalCost,
    price: action.price,
    profit: action.profit,
    appliedMarginPercent: action.appliedMarginPercent,
    calculating: false,
  })),
);
