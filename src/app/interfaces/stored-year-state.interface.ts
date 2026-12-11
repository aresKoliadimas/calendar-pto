import { TuiDay } from '@taiga-ui/cdk';

export interface StoredYearState {
  allowance: number;
  taken: StoredPtoDay[];
  carryOver?: boolean;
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
