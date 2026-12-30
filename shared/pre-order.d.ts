export type PreOrder = { timing: string; starts: string; pictures?: string };
export const PANELS_SLUG: string;
export const PRE_ORDERS: Record<string, PreOrder>;
export function preOrderFor(slug: string | null | undefined): PreOrder | null;
