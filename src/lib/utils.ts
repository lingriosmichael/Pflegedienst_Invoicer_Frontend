import { clsx, type ClassValue } from "clsx"
import { twMerge } from "tailwind-merge"

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

// Billing month format used across import/re-import flows, e.g. "072026".
export const MONTH_RE = /^((0[1-9])|(1[0-2]))\d{4}$/;

export function isValidBillingMonth(value: string): boolean {
  return MONTH_RE.test(value);
}
