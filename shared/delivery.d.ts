type Method = string | null | undefined;
type Cost = number | string | null | undefined;

export const DELIVERY_GROUPS: Array<{ price: number; governorates: string[] }>;
export const PRICE_ON_REQUEST: string[];
export const DELIVERY_PRICE_RANGE: string;
export const DELIVERY_PRICE_NOTE: string;
export function deliveryPrice(governorate: string): number | null;
export function courierName(method: Method): string;
export function deliveryLabel(method: Method): string;
export function deliveryCostNote(method: Method, cost: Cost): string;
export function totalLabel(method: Method, cost: Cost): string;
export function restDue(rest: { balance: number; method: Method; cost: Cost; money?: (amount: number) => string }): string;
