/**
 * Returns whether seasonal Christmas branding should be shown.
 * Dates are evaluated in the browser's local calendar.
 */
export function isChristmasSeason(date: Date = new Date()): boolean {
  const month = date.getMonth();
  const day = date.getDate();
  return (month === 11 && day >= 1) || (month === 0 && day <= 6);
}
