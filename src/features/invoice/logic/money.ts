export function lineAmount(quantity: number, unitPrice: number, showQty: boolean): number {
  const effectiveQty = showQty ? quantity : 1;
  return Math.round(effectiveQty * unitPrice);
}

export function roundedPercentOf(base: number, rateBps: number): number {
  const sign = base < 0 ? -1 : 1;
  const abs = Math.abs(base);
  return sign * Math.floor((abs * rateBps + 5000) / 10000);
}
