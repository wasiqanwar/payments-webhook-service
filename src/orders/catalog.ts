export interface Product {
  sku: string;
  name: string;
  amount: number;
  currency: string;
}

export const CATALOG: readonly Product[] = [
  { sku: 'blue-notebook', name: 'Blue Notebook', amount: 1200, currency: 'usd' },
  { sku: 'desk-lamp', name: 'Desk Lamp', amount: 4500, currency: 'usd' },
  { sku: 'ceramic-mug', name: 'Ceramic Mug', amount: 1800, currency: 'usd' },
];

export function findProduct(sku: string): Product | undefined {
  return CATALOG.find((product) => product.sku === sku);
}

export const PRODUCT_SKUS: readonly string[] = CATALOG.map((product) => product.sku);
