import { TuiDay } from '@taiga-ui/cdk';

export interface StoredYearState {
  allowance: number;
  taken: StoredPtoDay[];
  carryOver?: boolean;
  /**
   * Changed on this device and not yet confirmed saved in the cloud. While set, this copy wins
   * over the cloud's. Device clocks are never compared: they can be wrong.
   */
  pending?: boolean;
}

export interface StoredPtoDay {
  month: number;
  day: number;
}

export interface YearState {
  allowance: number;
  taken: TuiDay[];
  carryOver: boolean;
}

export interface StoredCountry {
  code: string;
  /** Changed on this device and not yet confirmed saved in the cloud. */
  pending: boolean;
}

/** A change the user made locally, which cloud sync pushes up. */
export type StorageChange = { kind: 'year'; year: number } | { kind: 'country' };
