import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  OnDestroy,
  OnInit,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { TuiDay, TuiMonth } from '@taiga-ui/cdk';
import {
  TuiFieldErrorPipe,
  TuiInputDateTime,
  TuiInputNumberDirective,
  TuiInputRange,
  tuiValidationErrorsProvider,
} from '@taiga-ui/kit';
import { FormControl, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { ALLOWANCE, CURRENT_YEAR, ONE_DOT, START_YEAR } from './constants/constants';
import {
  TuiButton,
  TuiError,
  TuiLoader,
  TuiMarkerHandler,
  TuiTextfieldComponent,
} from '@taiga-ui/core';
import { CalendarService, PublicHolidaysService, StorageService } from './services';
import { catchError, filter, map, of, Subject, switchMap, takeUntil, tap } from 'rxjs';
import { PublicHolidayResponse, PublicHolidaysResponse } from './interfaces';

@Component({
  selector: 'app-root',
  templateUrl: './app.html',
  styleUrls: ['./app.scss'],
  standalone: true,
  imports: [
    CommonModule,
    TuiInputDateTime,
    ReactiveFormsModule,
    FormsModule,
    TuiButton,
    TuiTextfieldComponent,
    TuiInputRange,
    TuiInputNumberDirective,
    TuiError,
    TuiFieldErrorPipe,
    TuiLoader,
  ],
  providers: [
    StorageService,
    CalendarService,
    tuiValidationErrorsProvider({
      required: 'Required field',
    }),
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class App implements OnInit, OnDestroy {
  public readonly startYear: number = START_YEAR;
  public readonly allowanceControl: FormControl = new FormControl<number | null>(
    ALLOWANCE,
    Validators.required,
  );
  public isLoading: boolean = true;
  public year: number = CURRENT_YEAR;
  public months: TuiMonth[] = [];
  public allowance: number = 0;
  public remaining: number = 0;
  public taken: TuiDay[] = [];
  public hoveredDay: string | undefined = undefined;

  private _publicHolidays: { name: string; day: TuiDay }[] = [];

  private readonly destroyStreams$: Subject<void> = new Subject<void>();

  private readonly _yearSubject: Subject<number> = new Subject<number>();
  public readonly _year$ = this._yearSubject.asObservable().pipe(
    tap((year: number) => (this.year = year)),
    switchMap((year: number) =>
      this._publicHolidaysService.getPublicHolidays$(year).pipe(
        catchError(() => {
          console.error('Failed to load public holidays');

          return of([] as PublicHolidaysResponse);
        }),
      ),
    ),
    map((holidays: PublicHolidaysResponse) =>
      holidays.map((holiday: PublicHolidayResponse) => {
        const parsedPublicHoliday: { month: number; day: number } =
          this._calendarService.parseIsoDateToDayMonth(holiday.date);

        return {
          name: holiday.localName,
          day: new TuiDay(this.year, parsedPublicHoliday.month, parsedPublicHoliday.day),
        };
      }),
    ),
    tap((holidays: { name: string; day: TuiDay }[]) => (this._publicHolidays = holidays)),
    tap(() => {
      this.isLoading = false;

      this._cdr.markForCheck();
    }),
    takeUntil(this.destroyStreams$),
  );

  constructor(
    private readonly _cdr: ChangeDetectorRef,
    private readonly _storageService: StorageService,
    private readonly _calendarService: CalendarService,
    private readonly _publicHolidaysService: PublicHolidaysService,
  ) {
    const loadedYearState: { allowance: number; taken: TuiDay[] } | void =
      this._storageService.loadYearState(this.year);

    this.allowance = loadedYearState?.allowance ?? ALLOWANCE;
    this.taken = loadedYearState?.taken || [];
    this.months = this._calendarService.rebuildMonths(this.year);
    this.remaining = this.allowance - this.taken.length;

    this.allowanceControl.patchValue(this.allowance);

    this._cdr.markForCheck();
  }

  public ngOnInit(): void {
    this._year$.subscribe();

    this._yearSubject.next(this.year);

    this.allowanceControl.valueChanges
      .pipe(
        filter((value: number | null): value is number => value !== null),
        tap((value: number) => {
          this.allowance = value;
          this.remaining = this.allowance - this.taken.length;
          this._storageService.saveYearState(this.year, this.allowance, this.taken);

          this._cdr.markForCheck();
        }),
      )
      .subscribe();
  }

  public onPrevYear(): void {
    if (this.year === START_YEAR) return;

    this.isLoading = true;

    const previousYear: number = this.year - 1;

    this._yearSubject.next(previousYear);

    if (this._storageService.hasYearState(previousYear)) {
      const state: { allowance: number; taken: TuiDay[] } | void =
        this._storageService.loadYearState(previousYear);

      if (state) {
        this.allowance = state.allowance;
        this.taken = state.taken;
      }
    } else {
      this.allowance = ALLOWANCE;
      this.taken = [];
    }

    this.remaining = this.allowance - this.taken.length;
    this.months = this._calendarService.rebuildMonths(previousYear);

    this._cdr.markForCheck();
  }

  public onNextYear(): void {
    if (this.year === START_YEAR + 10) return;

    this.isLoading = true;

    const nextYear: number = this.year + 1;

    this._yearSubject.next(nextYear);

    if (!this._storageService.hasYearState(nextYear)) {
      this._storageService.saveYearState(nextYear, this.allowanceControl.value ?? ALLOWANCE, []);
    }

    const state: { allowance: number; taken: TuiDay[] } | void =
      this._storageService.loadYearState(nextYear);

    if (state) {
      this.allowance = state.allowance;
      this.taken = state.taken;
    } else {
      this.allowance = ALLOWANCE;
      this.taken = [];
      this._storageService.saveYearState(nextYear, this.allowance, this.taken);
    }

    this.remaining = this.allowance - this.taken.length;
    this.months = this._calendarService.rebuildMonths(this.year);

    this._cdr.markForCheck();
  }

  public readonly markerHandler: TuiMarkerHandler = (day: TuiDay) => {
    const isPublicHoliday: boolean = this._publicHolidays.some(
      ({ day: holiday }: { name: string; day: TuiDay }) => holiday.daySame(day),
    );

    return isPublicHoliday ? ONE_DOT : [];
  };

  public onDayClick(day: TuiDay): void {
    if (day.isWeekend) return;

    const isTaken: boolean = this.taken.some((item: TuiDay) => item.daySame(day));

    if (!isTaken && this.remaining <= 0) return;

    this.taken = isTaken
      ? this.taken.filter((item: TuiDay) => !item.daySame(day))
      : this.taken.concat(day);

    this.remaining = this.allowance - this.taken.length;

    this._storageService.saveYearState(this.year, this.allowance, this.taken);

    this._cdr.markForCheck();
  }

  public onHoveredDayChange(day: TuiDay | null): void {
    if (!day) return;

    this.hoveredDay = this._publicHolidays.find(({ day: holiday }: { name: string; day: TuiDay }) =>
      holiday.daySame(day),
    )?.name;

    this._cdr.markForCheck();
  }

  public ngOnDestroy(): void {
    this.destroyStreams$.next();
    this.destroyStreams$.complete();
  }
}
