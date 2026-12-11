import { Injectable } from '@angular/core';
import { TuiDay } from '@taiga-ui/cdk';
import { filter, fromEvent, map, Observable, Subject } from 'rxjs';
import {
  StorageChange,
  StoredCountry,
  StoredPtoDay,
  StoredYearState,
  YearState,
} from '../interfaces';
import { DEFAULT_CARRY_OVER, DEFAULT_COUNTRY } from '../constants/constants';

const KEY_PREFIX: string = 'calendar-pto:';
const COUNTRY_KEY: string = `${KEY_PREFIX}country`;
const COUNTRY_PENDING_KEY: string = `${KEY_PREFIX}country-pending`;
/** Written by older versions, which compared device clocks. */
const LEGACY_COUNTRY_UPDATED_AT_KEY: string = `${KEY_PREFIX}country-updated-at`;
/** The account this browser's data was last synced with. */
const ACCOUNT_KEY: string = `${KEY_PREFIX}account`;
const YEAR_KEY_PATTERN: RegExp = /^calendar-pto:(\d{4})$/;

@Injectable({
  providedIn: 'root',
})
export class StorageService {
  private readonly _changes: Subject<StorageChange> = new Subject<StorageChange>();

  /** Local edits only; writes coming from the cloud are silent. */
  public readonly changes$: Observable<StorageChange> = this._changes.asObservable();

  /**
   * Another tab of this app changed the stored data. Tabs share localStorage, so a cloud update
   * that another tab already saved looks old here; this is how such a tab learns of it.
   */
  public readonly otherTabChanges$: Observable<void> = fromEvent<StorageEvent>(
    window,
    'storage',
  ).pipe(
    filter(({ key }: StorageEvent) => key === null || key.startsWith(KEY_PREFIX)),
    map(() => undefined),
  );

  private _storageKey(year: number): string {
    return `${KEY_PREFIX}${year}`;
  }

  public hasYearState(year: number): boolean {
    return localStorage.getItem(this._storageKey(year)) !== null;
  }

  public saveYearState(year: number, { allowance, taken, carryOver }: YearState): void {
    this.writeStoredYear(year, {
      allowance,
      taken: taken.map(({ day, month }: TuiDay) => ({ day, month })),
      carryOver,
      pending: true,
    });

    this._changes.next({ kind: 'year', year });
  }

  public loadYearState(year: number): YearState | void {
    const stored: StoredYearState | null = this.loadStoredYear(year);

    if (!stored) return;

    return {
      allowance: stored.allowance,
      taken: stored.taken.map(({ day, month }: StoredPtoDay) => new TuiDay(year, month, day)),
      carryOver: stored.carryOver ?? DEFAULT_CARRY_OVER,
    };
  }

  public loadCountry(): string {
    return localStorage.getItem(COUNTRY_KEY) || DEFAULT_COUNTRY;
  }

  public saveCountry(countryCode: string): void {
    this.writeCountry({ code: countryCode, pending: true });

    this._changes.next({ kind: 'country' });
  }

  // Raw access for cloud sync. These writes emit no change, so synced data is not pushed back.

  public listStoredYears(): number[] {
    return Object.keys(localStorage)
      .map((key: string) => YEAR_KEY_PATTERN.exec(key)?.[1])
      .filter((year: string | undefined): year is string => year !== undefined)
      .map(Number);
  }

  public loadStoredYear(year: number): StoredYearState | null {
    const raw: string | null = localStorage.getItem(this._storageKey(year));

    if (!raw) return null;

    try {
      return JSON.parse(raw);
    } catch {
      return null;
    }
  }

  public writeStoredYear(year: number, state: StoredYearState): void {
    localStorage.setItem(this._storageKey(year), JSON.stringify(state));
  }

  /** The country the user picked, or null while the default is in use. */
  public loadStoredCountry(): StoredCountry | null {
    const code: string | null = localStorage.getItem(COUNTRY_KEY);

    if (!code) return null;

    return { code, pending: localStorage.getItem(COUNTRY_PENDING_KEY) === 'true' };
  }

  public writeCountry({ code, pending }: StoredCountry): void {
    localStorage.setItem(COUNTRY_KEY, code);
    localStorage.removeItem(LEGACY_COUNTRY_UPDATED_AT_KEY);

    if (pending) {
      localStorage.setItem(COUNTRY_PENDING_KEY, 'true');
    } else {
      localStorage.removeItem(COUNTRY_PENDING_KEY);
    }
  }

  /** The account this browser's data belongs to, or null if it was never synced. */
  public loadSyncedAccount(): string | null {
    return localStorage.getItem(ACCOUNT_KEY);
  }

  public saveSyncedAccount(uid: string): void {
    localStorage.setItem(ACCOUNT_KEY, uid);
  }

  /** Removes all calendar data from this browser. */
  public clearAll(): void {
    Object.keys(localStorage)
      .filter((key: string) => key.startsWith(KEY_PREFIX))
      .forEach((key: string) => localStorage.removeItem(key));
  }
}
