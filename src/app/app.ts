import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  OnDestroy,
  OnInit,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { TuiDay, TuiIdentityMatcher, TuiMonth, TuiStringHandler } from '@taiga-ui/cdk';
import {
  TuiButtonLoading,
  TuiChevron,
  TuiComboBox,
  TuiDataListWrapper,
  TuiDrawer,
  TuiFieldErrorPipe,
  TuiFilterByInputPipe,
  TuiInputNumberDirective,
  TuiPassword,
  TuiSwitch,
  TuiTooltip,
  tuiValidationErrorsProvider,
} from '@taiga-ui/kit';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import {
  ALLOWANCE,
  CURRENT_YEAR,
  DEFAULT_CARRY_OVER,
  DEFAULT_COUNTRY,
  END_YEAR,
  LONG_WEEKEND_MARKER,
  ONE_DOT,
  START_YEAR,
} from './constants/constants';
import {
  TuiButton,
  TuiCalendar,
  TuiError,
  TuiHint,
  TuiIcon,
  TuiLink,
  TuiLoader,
  TuiMarkerHandler,
  TuiMonthPipe,
  TuiPopup,
  TuiRoot,
  TuiTextfield,
} from '@taiga-ui/core';
import {
  CalendarService,
  CarryOverService,
  CloudSyncService,
  LongWeekendService,
  LongWeekendSuggestion,
  PublicHolidaysService,
  StorageService,
} from './services';
import {
  BehaviorSubject,
  catchError,
  combineLatest,
  distinctUntilChanged,
  filter,
  map,
  merge,
  of,
  Subject,
  switchMap,
  takeUntil,
  tap,
} from 'rxjs';
import {
  AvailableCountriesResponse,
  AvailableCountryResponse,
  PublicHolidayResponse,
  PublicHolidaysResponse,
  YearState,
} from './interfaces';

interface PublicHoliday {
  name: string;
  day: TuiDay;
}

/** "1–4 May", "29 Apr – 3 May" or "28 Dec 2026 – 3 Jan 2027". */
function formatDayRange(start: TuiDay, end: TuiDay): string {
  const format = (day: TuiDay, options: Intl.DateTimeFormatOptions): string =>
    new Date(day.year, day.month, day.day).toLocaleDateString('en-GB', options);

  if (start.year !== end.year) {
    const withYear: Intl.DateTimeFormatOptions = {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    };

    return `${format(start, withYear)} – ${format(end, withYear)}`;
  }

  if (start.month === end.month) {
    return `${start.day}–${format(end, { day: 'numeric', month: 'short' })}`;
  }

  return `${format(start, { day: 'numeric', month: 'short' })} – ${format(end, { day: 'numeric', month: 'short' })}`;
}

@Component({
  selector: 'app-root',
  templateUrl: './app.html',
  styleUrls: ['./app.scss'],
  standalone: true,
  imports: [
    CommonModule,
    ReactiveFormsModule,
    TuiRoot,
    TuiCalendar,
    TuiMonthPipe,
    TuiButton,
    TuiIcon,
    TuiHint,
    TuiTextfield,
    TuiInputNumberDirective,
    TuiComboBox,
    TuiChevron,
    TuiDataListWrapper,
    TuiFilterByInputPipe,
    TuiSwitch,
    TuiTooltip,
    TuiDrawer,
    TuiPopup,
    TuiError,
    TuiFieldErrorPipe,
    TuiLoader,
    TuiLink,
    TuiPassword,
    TuiButtonLoading,
  ],
  providers: [
    tuiValidationErrorsProvider({
      required: 'Required field',
      email: 'Enter a valid email address',
      minlength: ({ requiredLength }: { requiredLength: number }) =>
        `Use at least ${requiredLength} characters`,
    }),
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class App implements OnInit, OnDestroy {
  public readonly startYear: number = START_YEAR;
  public readonly endYear: number = END_YEAR;
  public readonly allowanceControl: FormControl<number | null> = new FormControl<number | null>(
    ALLOWANCE,
    Validators.required,
  );
  public readonly carryOverControl: FormControl<boolean> = new FormControl<boolean>(
    DEFAULT_CARRY_OVER,
    { nonNullable: true },
  );
  public readonly countryControl: FormControl<AvailableCountryResponse | string | null> =
    new FormControl<AvailableCountryResponse | string | null>(null);
  public readonly authForm = new FormGroup({
    email: new FormControl<string>('', {
      nonNullable: true,
      validators: [Validators.required, Validators.email],
    }),
    // Firebase's own minimum password length.
    password: new FormControl<string>('', {
      nonNullable: true,
      validators: [Validators.required, Validators.minLength(6)],
    }),
  });
  public authMode: 'signIn' | 'register' = 'signIn';
  public isLoading: boolean = true;
  public isSettingsOpen: boolean = false;
  public year: number = CURRENT_YEAR;
  public months: TuiMonth[] = [];
  public allowance: number = 0;
  public carriedOver: number = 0;
  public remaining: number = 0;
  public taken: TuiDay[] = [];
  public countries: AvailableCountriesResponse = [];
  /** Text for the popover on the hovered day: a holiday's name or a long-weekend tip. */
  public hoverHint: string | undefined = undefined;
  public hoveredCell: HTMLElement | undefined = undefined;
  public markerHandler: TuiMarkerHandler = () => [];
  public isLongWeekendFinderOn: boolean = false;
  public longWeekendSuggestions: LongWeekendSuggestion[] = [];

  public readonly stringifyCountry: TuiStringHandler<AvailableCountryResponse> = ({
    name,
  }: AvailableCountryResponse) => name;
  public readonly matchCountry: TuiIdentityMatcher<AvailableCountryResponse> = (
    a: AvailableCountryResponse,
    b: AvailableCountryResponse,
  ) => a.countryCode === b.countryCode;

  private _carryOver: boolean = DEFAULT_CARRY_OVER;
  private _publicHolidays: PublicHoliday[] = [];

  private readonly destroyStreams$: Subject<void> = new Subject<void>();

  private readonly _yearSubject: Subject<number> = new Subject<number>();
  private readonly _countrySubject: BehaviorSubject<string> = new BehaviorSubject<string>(
    DEFAULT_COUNTRY,
  );
  private readonly _holidays$ = combineLatest([
    this._yearSubject,
    this._countrySubject.pipe(distinctUntilChanged()),
  ]).pipe(
    switchMap(([year, countryCode]: [number, string]) =>
      this._publicHolidaysService.getPublicHolidays$(year, countryCode).pipe(
        catchError(() => {
          console.error('Failed to load public holidays');

          return of([] as PublicHolidaysResponse);
        }),
        map((holidays: PublicHolidaysResponse) =>
          holidays.map((holiday: PublicHolidayResponse) => {
            const parsedPublicHoliday: { month: number; day: number } =
              this._calendarService.parseIsoDateToDayMonth(holiday.date);

            return {
              name: holiday.localName,
              day: new TuiDay(year, parsedPublicHoliday.month, parsedPublicHoliday.day),
            };
          }),
        ),
      ),
    ),
    tap((holidays: PublicHoliday[]) => {
      this._publicHolidays = holidays;
      this.isLoading = false;

      this._refreshMarkers();

      this._cdr.markForCheck();
    }),
    takeUntil(this.destroyStreams$),
  );

  constructor(
    private readonly _cdr: ChangeDetectorRef,
    private readonly _storageService: StorageService,
    private readonly _calendarService: CalendarService,
    private readonly _carryOverService: CarryOverService,
    private readonly _publicHolidaysService: PublicHolidaysService,
    private readonly _longWeekendService: LongWeekendService,
    public readonly cloudSync: CloudSyncService,
  ) {
    this._countrySubject.next(this._storageService.loadCountry());
    this._loadYear(this.year);
  }

  public ngOnInit(): void {
    this._holidays$.subscribe();

    this._yearSubject.next(this.year);

    void this.cloudSync.init();

    // Data arrived from another device or another tab, or the user signed out: show what is
    // now stored.
    merge(this.cloudSync.remoteChanges$, this._storageService.otherTabChanges$)
      .pipe(
        tap(() => {
          this._countrySubject.next(this._storageService.loadCountry());
          this._resetCountryControl();
          this._loadYear(this.year);
          this._refreshMarkers();

          this._cdr.markForCheck();
        }),
        takeUntil(this.destroyStreams$),
      )
      .subscribe();

    this._publicHolidaysService
      .getAvailableCountries$()
      .pipe(
        catchError(() => {
          console.error('Failed to load countries');

          return of([] as AvailableCountriesResponse);
        }),
        tap((countries: AvailableCountriesResponse) => {
          this.countries = [...countries].sort((a, b) => a.name.localeCompare(b.name));
          this._resetCountryControl();

          this._cdr.markForCheck();
        }),
        takeUntil(this.destroyStreams$),
      )
      .subscribe();

    this.countryControl.valueChanges
      .pipe(
        filter(
          (value: AvailableCountryResponse | string | null): value is AvailableCountryResponse =>
            typeof value === 'object' && value !== null,
        ),
        tap(({ countryCode }: AvailableCountryResponse) => {
          this._storageService.saveCountry(countryCode);
          this._countrySubject.next(countryCode);
        }),
        takeUntil(this.destroyStreams$),
      )
      .subscribe();

    this.allowanceControl.valueChanges
      .pipe(
        filter((value: number | null): value is number => value !== null),
        tap((value: number) => {
          this.allowance = value;
          this._updateRemaining();
          this._saveYearState();
          this._refreshMarkers();

          this._cdr.markForCheck();
        }),
        takeUntil(this.destroyStreams$),
      )
      .subscribe();

    this.carryOverControl.valueChanges
      .pipe(
        tap((carryOver: boolean) => {
          this._carryOver = carryOver;
          this._saveYearState();
        }),
        takeUntil(this.destroyStreams$),
      )
      .subscribe();
  }

  public onPrevYear(): void {
    if (this.year === START_YEAR) return;

    this._goToYear(this.year - 1);
  }

  public onNextYear(): void {
    if (this.year === END_YEAR) return;

    const nextYear: number = this.year + 1;

    if (!this._storageService.hasYearState(nextYear)) {
      this._storageService.saveYearState(nextYear, {
        allowance: this.allowance,
        taken: [],
        carryOver: this._carryOver,
      });
    }

    this._goToYear(nextYear);
  }

  public onDayClick(day: TuiDay): void {
    if (day.isWeekend) return;

    const isTaken: boolean = this.taken.some((item: TuiDay) => item.daySame(day));

    if (!isTaken && this.remaining <= 0) return;

    this.taken = isTaken
      ? this.taken.filter((item: TuiDay) => !item.daySame(day))
      : this.taken.concat(day);

    this._updateRemaining();
    this._saveYearState();
    this._refreshMarkers();

    // The clicked day is still hovered: drop a long-weekend tip that no longer applies.
    this.onHoveredDayChange(day);
  }

  public toggleLongWeekendFinder(): void {
    this.isLongWeekendFinderOn = !this.isLongWeekendFinderOn;

    this._refreshMarkers();
  }

  public onHoveredDayChange(day: TuiDay | null): void {
    if (!day) {
      this.hoverHint = undefined;
    } else {
      const holiday: PublicHoliday | undefined = this._publicHolidays.find(
        ({ day: holidayDay }: PublicHoliday) => holidayDay.daySame(day),
      );
      const suggestion: LongWeekendSuggestion | undefined = this._findSuggestion(day);

      this.hoverHint =
        holiday?.name ?? (suggestion ? this._describeSuggestion(suggestion) : undefined);
    }

    this._cdr.markForCheck();
  }

  public onCalendarMouseOver(event: MouseEvent): void {
    const cell: HTMLElement | undefined =
      (event.target as HTMLElement).closest<HTMLElement>('.t-cell') ?? undefined;

    if (cell === this.hoveredCell) return;

    this.hoveredCell = cell;

    this._cdr.markForCheck();
  }

  public toggleAuthMode(): void {
    this.authMode = this.authMode === 'signIn' ? 'register' : 'signIn';

    this.cloudSync.error.set(null);
    this.cloudSync.notice.set(null);
  }

  public async onEmailSubmit(): Promise<void> {
    if (this.authForm.invalid) {
      this.authForm.markAllAsTouched();

      return;
    }

    const { email, password } = this.authForm.getRawValue();

    await (this.authMode === 'signIn'
      ? this.cloudSync.signInWithEmail(email, password)
      : this.cloudSync.registerWithEmail(email, password));

    if (!this.cloudSync.error()) this.authForm.reset();

    this._cdr.markForCheck();
  }

  public async onForgotPassword(): Promise<void> {
    const { email } = this.authForm.controls;

    if (email.invalid) {
      email.markAsTouched();

      return;
    }

    await this.cloudSync.sendPasswordReset(email.value);

    this._cdr.markForCheck();
  }

  public openSettings(): void {
    this.isSettingsOpen = true;
  }

  public closeSettings(): void {
    if (!this.isSettingsOpen) return;

    this.isSettingsOpen = false;

    // Drop any half-typed search text so the picker shows the active country again.
    this._resetCountryControl();

    this._cdr.markForCheck();
  }

  public ngOnDestroy(): void {
    this.destroyStreams$.next();
    this.destroyStreams$.complete();
  }

  private _goToYear(year: number): void {
    this.isLoading = true;
    this.year = year;

    this._loadYear(year);
    this._yearSubject.next(year);

    this._cdr.markForCheck();
  }

  private _loadYear(year: number): void {
    const state: YearState | void = this._storageService.loadYearState(year);

    this.allowance = state?.allowance ?? ALLOWANCE;
    this.taken = state?.taken ?? [];
    this._carryOver = state?.carryOver ?? DEFAULT_CARRY_OVER;
    this.carriedOver = this._carryOverService.getCarriedOver(year);
    this.months = this._calendarService.rebuildMonths(year);

    this._updateRemaining();

    this.allowanceControl.setValue(this.allowance, { emitEvent: false });
    this.carryOverControl.setValue(this._carryOver, { emitEvent: false });

    // The last viewable year has no next year to carry into.
    if (year === END_YEAR) {
      this.carryOverControl.disable({ emitEvent: false });
    } else {
      this.carryOverControl.enable({ emitEvent: false });
    }
  }

  private _updateRemaining(): void {
    this.remaining = this.allowance + this.carriedOver - this.taken.length;
  }

  private _saveYearState(): void {
    this._storageService.saveYearState(this.year, {
      allowance: this.allowance,
      taken: this.taken,
      carryOver: this._carryOver,
    });
  }

  private _resetCountryControl(): void {
    const countryCode: string = this._countrySubject.value;
    const country: AvailableCountryResponse = this.countries.find(
      (item: AvailableCountryResponse) => item.countryCode === countryCode,
    ) ?? { countryCode, name: countryCode };

    this.countryControl.setValue(country, { emitEvent: false });
  }

  /** Rebuilds the calendar dots and highlights after holidays, bookings or the finder change. */
  private _refreshMarkers(): void {
    const holidays: TuiDay[] = this._publicHolidays.map(({ day }: PublicHoliday) => day);

    this.longWeekendSuggestions = this.isLongWeekendFinderOn
      ? this._longWeekendService.findSuggestions(this.year, {
          holidays,
          taken: this.taken,
          after: TuiDay.currentLocal(),
          budget: this.remaining,
        })
      : [];

    // A new function each time, so the calendars redraw their markers.
    this.markerHandler = (day: TuiDay) => {
      if (holidays.some((holiday: TuiDay) => holiday.daySame(day))) return ONE_DOT;

      return this._findSuggestion(day) ? LONG_WEEKEND_MARKER : [];
    };

    this._cdr.markForCheck();
  }

  private _findSuggestion(day: TuiDay): LongWeekendSuggestion | undefined {
    return this.longWeekendSuggestions.find(({ days }: LongWeekendSuggestion) =>
      days.some((item: TuiDay) => item.daySame(day)),
    );
  }

  private _describeSuggestion({ days, start, end, daysOff }: LongWeekendSuggestion): string {
    const toBook: string = days.length === 1 ? 'this day' : `these ${days.length} days`;

    return `Book ${toBook}, get ${daysOff} days off in a row (${formatDayRange(start, end)})`;
  }
}
