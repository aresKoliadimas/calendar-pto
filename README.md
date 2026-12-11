<div align="center">

<img src="public/icons/icon-192.png" alt="" width="96" height="96" />

# PTO Calendar

**Plan your paid time off around public holidays, and get the most days off for the fewest days booked.**

![Angular](https://img.shields.io/badge/Angular-21-dd0031?logo=angular&logoColor=white)
![Taiga UI](https://img.shields.io/badge/Taiga_UI-4-ff7043)
![Firebase](https://img.shields.io/badge/Firebase-sync-ffca28?logo=firebase&logoColor=black)
![PWA](https://img.shields.io/badge/PWA-installable-5a0fc8?logo=pwa&logoColor=white)
![License: MIT](https://img.shields.io/badge/license-MIT-blue)

</div>

![The 2027 calendar with booked days in blue, holidays outlined and long-weekend picks in amber](docs/calendar.jpg)

<p align="center"><sub>Booked days in blue, public holidays outlined, long-weekend picks in amber. Hovering a pick shows the break it makes.</sub></p>

## Features

- **The whole year on one screen.** All twelve months side by side. Click a weekday to book it and click again to give it back. Weekends can't be booked. Years 2026 to 2036.
- **A running count of what's left.** _Remaining PTO_ updates with every click and turns red at 7 days or fewer. You can't book past your allowance.
- **Public holidays for 200+ countries.** Holidays get a blue outline. Hover one to see its name. They come from the free [Nager.Date](https://date.nager.at) API.
- **Long-weekend finder.** The 🌴 button highlights the working days worth booking: up to four in a row that join a public holiday and a weekend into one longer break. Hover a pick to see the result, for example _"Book these 4 days, get 9 days off in a row (13–21 Mar)"_.
- **Carry-over.** Days you don't use move to the next year. It's on by default and you can switch it off per year. An info icon shows how many days came over.
- **Cloud sync, if you want it.** Sign in with email or Google and your plan follows you to every device, live. Without an account everything stays in your browser.
- **Installable and offline.** Install it like an app on desktop or phone. It opens and works without a connection.

## Settings

<img src="docs/settings.jpg" alt="The settings drawer" width="260" align="right" />

The ⚙️ button opens the settings drawer:

- **Public holidays country:** whose holidays to show and plan around.
- **PTO days per year:** your allowance for the year on screen. The default is 22.
- **Carry remaining days over:** whether this year's unused days move into the next one.
- **Cloud sync:**
  - sign in or create an account with email and password, or continue with Google;
  - _Forgot password?_ sends a reset link;
  - signing out removes the calendar from that browser.

<br clear="right" />

## How it works

| Piece              | What it does                                                                                                                                                                                                                                                                      |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Your browser**   | Your plan lives in `localStorage`, so the app is instant and works signed out or offline.                                                                                                                                                                                         |
| **Firestore**      | Signed in, each user has one document, `users/{uid}`, that mirrors the local copy. Security rules let only you read or write yours.                                                                                                                                               |
| **Sync rules**     | An edit you haven't saved to the cloud yet wins until the cloud confirms it. After that the cloud's copy is the truth. Device clocks are never compared, so a phone with the wrong time can't overwrite newer plans. Offline edits are kept and uploaded when you're back online. |
| **Service worker** | It caches the app, its icons and the holidays you've looked at. It checks for a new release when you come back to the app and switches to it while the app is in the background.                                                                                                  |

## Tech stack

- [Angular 21](https://angular.dev): standalone components, signals, zoneless change detection
- [Taiga UI 4](https://taiga-ui.dev): calendar, drawer, inputs, hints
- [Firebase](https://firebase.google.com): Authentication and Cloud Firestore, on the free Spark plan
- [Nager.Date](https://date.nager.at): public holidays
- [Angular service worker](https://angular.dev/ecosystem/service-workers): offline support and updates
- Hosted on [Vercel](https://vercel.com)

## Getting started

You need [Node 24](.nvmrc) (with [nvm](https://github.com/nvm-sh/nvm): `nvm use`).

```bash
npm install
nvm use && npm start
```

Open <http://localhost:4300>. The page reloads whenever you change a file. The service worker is off in development, so you always see fresh code.

### Production build

```bash
npm run build
```

The output goes to `dist/calendar-pto/browser/`. To try the installable, offline version locally, serve that folder:

```bash
python3 -m http.server 4301 --directory dist/calendar-pto/browser
```

## Cloud sync setup

The app runs without Firebase: leave `FIREBASE_CONFIG` as `null` and the sync section is hidden. To turn sync on for your own deployment:

1. In the [Firebase console](https://console.firebase.google.com), add a project.
2. **Authentication** → Get started → Sign-in method → enable **Email/Password** and **Google**.
3. **Authentication** → Settings → Authorized domains → add your Vercel domain (`localhost` is already there).
4. **Firestore Database** → Create database (production mode) → Rules → paste [`firestore.rules`](firestore.rules) → Publish.
5. **Project settings** → Your apps → add a **Web** app and copy its `firebaseConfig` into [`src/app/firebase.config.ts`](src/app/firebase.config.ts).

The web API key in that file is public by design. Access is controlled by the Firestore rules and the authorized domains. For extra safety, restrict the key to your domains in the Google Cloud console.

## Project structure

```text
src/app/
├── app.ts / app.html / app.scss    the calendar page, header, footer and settings drawer
├── app.config.ts                   providers, including the service worker
├── firebase.config.ts              Firebase web config (null turns sync off)
├── constants/                      year range, default allowance, country and colors
├── interfaces/                     stored data and API response shapes
└── services/
    ├── storage.service.ts          localStorage and local-edit tracking
    ├── cloud-sync.service.ts       sign-in and Firestore sync
    ├── public-holidays.service.ts  Nager.Date API
    ├── long-weekend.service.ts     finds the days worth booking
    ├── carry-over.service.ts       unused days from earlier years
    ├── calendar.service.ts         the months of a year and holiday date parsing
    └── app-update.service.ts       installs new releases quietly
ngsw-config.json                    what the service worker caches
public/manifest.webmanifest         app name, colors and icons for installing
firestore.rules                     who can read and write sync data
docs/                               screenshots for this README
```

## License

[MIT](LICENSE) © 2026 Ares Koliadimas
