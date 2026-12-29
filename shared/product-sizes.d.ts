export type ProductSize = { text?: string; note?: string; unconfirmed?: string };
export const PRODUCT_SIZES: Record<string, ProductSize>;
export function sizeForCustomers(slug: string | null | undefined): string;
