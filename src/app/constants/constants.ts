export const START_YEAR: number = 2026;
export const END_YEAR: number = START_YEAR + 10;
export const CURRENT_YEAR: number = new Date().getFullYear();
// Taiga's calendar has no per-day class, so styles.scss finds these marker colors to style a day.
export const HOLIDAY_MARKER: [string] = ['var(--app-holiday)'];
export const LONG_WEEKEND_MARKER: [string] = ['var(--app-long-weekend)'];
export const ALLOWANCE: number = 22;
// Unused days move to the next year unless the user turns the switch off for a year.
export const DEFAULT_CARRY_OVER: boolean = true;
export const DEFAULT_COUNTRY: string = 'GR';
