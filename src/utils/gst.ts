import type { GstRow } from '@/types/workspace';

// SRC's client asked for 18% GST on every booking, split equally into CGST and SGST.
// New records take this rate and keep it if it changes later.
export const GST_RATE = 18;

export function calculateGst(taxable: number, rate: number): GstRow[] {
  const cents = Math.round(taxable * 100);
  const half = Math.round((cents * rate) / 200) / 100;
  return [{ rate, taxable: cents / 100, cgst: half, sgst: half }];
}
