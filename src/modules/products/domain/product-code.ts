/** Stable, non-secret public reference derived from the listing UUID. */
export function productCodeFromId(id: string): string {
  const compact = id.replace(/-/g, "").toUpperCase();
  if (!/^[0-9A-F]{32}$/.test(compact)) {
    throw new Error("A valid UUID is required to generate a product code.");
  }
  return `P-${compact.slice(0, 16)}`;
}
