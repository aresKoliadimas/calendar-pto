import { TuiDay } from '@taiga-ui/cdk';

export interface StoredYearState {
  allowance: number;
  taken: StoredPtoDay[];
  carryOver?: boolean;
  /** Epoch ms of the last change; the newer copy wins when syncing with the cloud. */
  updatedAt?: number;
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
  updatedAt: number;
}

/** A change the user made locally, which cloud sync pushes up. */
export type StorageChange = { kind: 'year'; year: number } | { kind: 'country' };
