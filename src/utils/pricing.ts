export type Pricing = {
  package_price: string;
  discount_type: 'fixed' | 'percent';
  discount_value: string;
  tax_rate: string;
};
export function pricingPayload(value: Pricing) {
  return {
    ...value,
    package_price: value.package_price || null,
    discount_value: value.discount_value || '0',
    tax_rate: value.tax_rate || '0',
  };
}
