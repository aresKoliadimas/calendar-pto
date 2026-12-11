import { Injectable } from '@angular/core';
import { TuiDay } from '@taiga-ui/cdk';
import { StoredPtoDay, StoredYearState, YearState } from '../interfaces';
import { DEFAULT_COUNTRY } from '../constants/constants';

const COUNTRY_KEY: string = 'calendar-pto:country';

@Injectable({
  providedIn: 'root',
})
export class StorageService {
  private _storageKey(year: number): string {
    return `calendar-pto:${year}`;
  }

  public hasYearState(year: number): boolean {
    return localStorage.getItem(this._storageKey(year)) !== null;
  }

  public saveYearState(year: number, { allowance, taken, carryOver }: YearState): void {
    const payload: StoredYearState = {
      allowance,
      taken: taken.map(({ day, month }: TuiDay) => ({ day, month })),
      carryOver,
    };

    localStorage.setItem(this._storageKey(year), JSON.stringify(payload));
  }

  public loadYearState(year: number): YearState | void {
    const raw: string | null = localStorage.getItem(this._storageKey(year));

    if (!raw) return;

    try {
      const { allowance, taken, carryOver }: StoredYearState = JSON.parse(raw);

      return {
        allowance,
        taken: taken.map(({ day, month }: StoredPtoDay) => new TuiDay(year, month, day)),
        carryOver: carryOver ?? false,
      };
    } catch {}
  }

  public loadCountry(): string {
    return localStorage.getItem(COUNTRY_KEY) || DEFAULT_COUNTRY;
  }

  public saveCountry(countryCode: string): void {
    localStorage.setItem(COUNTRY_KEY, countryCode);
  }
}
