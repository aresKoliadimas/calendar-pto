import { Injectable } from '@angular/core';
import { SwUpdate, VersionEvent } from '@angular/service-worker';
import { filter, fromEvent } from 'rxjs';

/**
 * Keeps an installed copy of the app current. A copy left open for days would never see a new
 * release, so it checks whenever the app comes back to the foreground. A release that is ready
 * is switched to while the app is in the background, so the reload is never seen mid-click.
 */
@Injectable({
  providedIn: 'root',
})
export class AppUpdateService {
  private _isUpdateReady: boolean = false;

  constructor(private readonly _swUpdate: SwUpdate) {}

  public init(): void {
    if (!this._swUpdate.isEnabled) return;

    this._swUpdate.versionUpdates
      .pipe(filter(({ type }: VersionEvent) => type === 'VERSION_READY'))
      .subscribe(() => {
        this._isUpdateReady = true;

        if (document.hidden) document.location.reload();
      });

    fromEvent(document, 'visibilitychange').subscribe(() => {
      if (document.hidden) {
        if (this._isUpdateReady) document.location.reload();
      } else {
        this._swUpdate.checkForUpdate().catch(() => undefined);
      }
    });
  }
}
