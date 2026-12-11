# CalendarPto

This project was generated using [Angular CLI](https://github.com/angular/angular-cli) version 21.1.3.

## Development server

To start a local development server, run:

```bash
nvm use && npm start
```

Once the server is running, open your browser and navigate to `http://localhost:4300/`. The application will automatically reload whenever you modify any of the source files.

## Cloud sync (Firebase)

Signed-in users get their PTO synced across devices through Firestore. Without a config the app runs as before, saving only to the browser. Firebase's free Spark plan is enough.

1. In the [Firebase console](https://console.firebase.google.com), add a project.
2. **Authentication** → Get started → Sign-in method → enable **Email/Password** and **Google**.
3. **Authentication** → Settings → Authorized domains → add the Vercel domain (`localhost` is already there).
4. **Firestore Database** → Create database (production mode) → Rules → paste [`firestore.rules`](firestore.rules) → Publish.
5. **Project settings** → Your apps → add a **Web** app and copy its `firebaseConfig` into [`src/app/firebase.config.ts`](src/app/firebase.config.ts).

## Code scaffolding

Angular CLI includes powerful code scaffolding tools. To generate a new component, run:

```bash
ng generate component component-name
```

For a complete list of available schematics (such as `components`, `directives`, or `pipes`), run:

```bash
ng generate --help
```

## Building

To build the project run:

```bash
ng build
```

This will compile your project and store the build artifacts in the `dist/` directory. By default, the production build optimizes your application for performance and speed.

## Installable app (PWA)

Production builds include a service worker (`ngsw-config.json`) and a web manifest (`public/manifest.webmanifest`), so the app can be installed from the browser and opens offline. The app's code and icons are cached on install. Public holidays and Taiga icons are cached the first time they load. The service worker is off under `ng serve`. To try it locally, serve the production build:

```bash
ng build && python3 -m http.server 4301 --directory dist/calendar-pto/browser
```

A new release downloads in the background. The app switches to it the next time it goes to the background (`src/app/services/app-update.service.ts`). The icons in `public/icons/` are drawn for this app.

## Running unit tests

To execute unit tests with the [Vitest](https://vitest.dev/) test runner, use the following command:

```bash
ng test
```

## Running end-to-end tests

For end-to-end (e2e) testing, run:

```bash
ng e2e
```

Angular CLI does not come with an end-to-end testing framework by default. You can choose one that suits your needs.

## Additional Resources

For more information on using the Angular CLI, including detailed command references, visit the [Angular CLI Overview and Command Reference](https://angular.dev/tools/cli) page.
