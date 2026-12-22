/** Days since 1970 for a calendar day; month from 1 to 12. */
export function dayNumber(year, month, day) {
  const date = new Date(Date.UTC(2000, month - 1, day));
  date.setUTCFullYear(year, month - 1, day);
  return Math.round(date.getTime() / 864e5);
}
