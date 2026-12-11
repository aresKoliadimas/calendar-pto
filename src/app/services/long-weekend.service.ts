import { Injectable } from '@angular/core';
import { TuiDay } from '@taiga-ui/cdk';

/** A run of working days that, once booked, joins time off around a public holiday. */
export interface LongWeekendSuggestion {
  /** The working days to book. */
  days: TuiDay[];
  /** First and last day of the whole break, weekends and holidays included. */
  start: TuiDay;
  end: TuiDay;
  /** Length of the whole break in days. */
  daysOff: number;
}

export interface LongWeekendOptions {
  holidays: TuiDay[];
  /** Days already booked: they count as time off. */
  taken: TuiDay[];
  /** Only days after this one are suggested. */
  after: TuiDay;
  /** PTO days left; suggestions that need more are left out. */
  budget: number;
}

/**
 * Longest stretch of working days worth bridging. Four days next to a Monday or Friday holiday
 * still give nine or more days off; a fifth would be an ordinary week of leave.
 */
const MAX_DAYS_TO_BOOK: number = 4;

/** Days scanned past each end of the year, so a break that crosses New Year is measured whole. */
const YEAR_EDGE_DAYS: number = 7;

interface ScannedDay {
  day: TuiDay;
  isOff: boolean;
  isHoliday: boolean;
}

@Injectable({
  providedIn: 'root',
})
export class LongWeekendService {
  public findSuggestions(
    year: number,
    { holidays, taken, after, budget }: LongWeekendOptions,
  ): LongWeekendSuggestion[] {
    const isHoliday = (day: TuiDay): boolean => holidays.some((item: TuiDay) => item.daySame(day));
    const isTaken = (day: TuiDay): boolean => taken.some((item: TuiDay) => item.daySame(day));

    // Holidays are only known for this year, so days past its edges count as off on weekends only.
    const days: ScannedDay[] = [];
    const last: TuiDay = new TuiDay(year, 11, 31).append({ day: YEAR_EDGE_DAYS });

    for (
      let day: TuiDay = new TuiDay(year, 0, 1).append({ day: -YEAR_EDGE_DAYS });
      !day.dayAfter(last);
      day = day.append({ day: 1 })
    ) {
      const holiday: boolean = day.year === year && isHoliday(day);

      days.push({
        day,
        isOff: day.isWeekend || holiday || (day.year === year && isTaken(day)),
        isHoliday: holiday,
      });
    }

    const suggestions: LongWeekendSuggestion[] = [];
    let index: number = 0;

    while (index < days.length) {
      if (days[index].isOff) {
        index++;

        continue;
      }

      // A run of working days, from gapStart to gapEnd, with time off on either side.
      const gapStart: number = index;

      while (index < days.length && !days[index].isOff) index++;

      const gapEnd: number = index - 1;
      const gap: ScannedDay[] = days.slice(gapStart, gapEnd + 1);

      if (gapStart === 0 || index === days.length) continue;
      if (gap.length > MAX_DAYS_TO_BOOK || gap.length > budget) continue;
      if (gap.some(({ day }: ScannedDay) => day.year !== year || !day.dayAfter(after))) continue;

      let breakStart: number = gapStart;
      let breakEnd: number = gapEnd;

      while (breakStart > 0 && days[breakStart - 1].isOff) breakStart--;
      while (breakEnd < days.length - 1 && days[breakEnd + 1].isOff) breakEnd++;

      const fullBreak: ScannedDay[] = days.slice(breakStart, breakEnd + 1);

      // Without a holiday this is just more leave next to a weekend, not a long weekend.
      if (!fullBreak.some(({ isHoliday }: ScannedDay) => isHoliday)) continue;

      suggestions.push({
        days: gap.map(({ day }: ScannedDay) => day),
        start: days[breakStart].day,
        end: days[breakEnd].day,
        daysOff: fullBreak.length,
      });
    }

    return suggestions;
  }
}
