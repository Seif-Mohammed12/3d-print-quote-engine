import type { BostaArea } from "./bosta-areas.js";
export { BOSTA_GOVERNORATES } from "./bosta-areas.js";

type Governorate = { name: string; bosta: string; ar: string; areas: BostaArea[] };
type Text = string | null | undefined;
export function findGovernorate(name: Text): Governorate | null;
export function findArea(governorate: Governorate | null, name: Text): { name: string; ar: string; partial: boolean } | null;
export function bostaDelivery(governorate: Text, area: Text): {
  value?: { governorate: string; area: string; cost: number; partial: boolean };
  error?: string;
};
