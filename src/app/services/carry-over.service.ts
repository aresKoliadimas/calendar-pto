import { Injectable } from '@angular/core';
import { START_YEAR } from '../constants/constants';
import { YearState } from '../interfaces';
import { StorageService } from './storage.service';

@Injectable({
  providedIn: 'root',
})
export class CarryOverService {
  constructor(private readonly _storageService: StorageService) {}

  /**
   * Days carried into `year` from the year before. A year passes on its unused days
   * (its allowance plus what it received itself, minus what it booked) only when its
   * carry-over switch is on, so the chain breaks at the first year without it.
   */
  public getCarriedOver(year: number): number {
    let carried: number = 0;

    for (let previousYear: number = START_YEAR; previousYear < year; previousYear++) {
      const state: YearState | void = this._storageService.loadYearState(previousYear);

      carried = state?.carryOver ? Math.max(0, state.allowance + carried - state.taken.length) : 0;
    }

    return carried;
  }
}
