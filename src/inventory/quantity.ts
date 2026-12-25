// Quantities are stored as whole thousandths, so that sums are exact.

/**
 * Returns undefined if the quantity has more than 3 decimal places. Accepts
 * values such as 1.005, although 1.005 * 1000 is not a whole number in binary
 * floating point.
 */
export function toThousandths(quantity: number): number | undefined {
  const thousandths = Math.round(quantity * 1000);
  return fromThousandths(thousandths) === quantity ? thousandths : undefined;
}

export function fromThousandths(thousandths: number): number {
  return thousandths / 1000;
}
