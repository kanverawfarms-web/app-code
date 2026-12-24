# Kanveraw Farms – customer app

Android app for Kanveraw Farms customers: log in with phone + SMS code, set daily milk, pause,
order extra milk, see the calendar and bills (PDF), get notifications.

It uses the same Supabase database as the admin panel, which lives in the website repo
(`kanverawfarms-web/projectcode`). The database setup for the app is `supabase/2026-12-customer-app.sql` there.

## Folders

| Path | What |
| --- | --- |
| `src/app/` | The app screens: `index.html`, `app.js`, `app.css` |
| `src/assets/` | Logo, product photos, Supabase, Firebase and PDF libraries |
| `android/` | Android project (Capacitor 9) |
| `assets/` | Source images for the app icon and splash screen |

Settings in `src/app/app.js` (`CONFIG`): Supabase URL and key, `FIREBASE` web config (only for
the browser version), `VERSION`.

## Needs

- Node 24+
- JDK 21 as `JAVA_HOME` while building. On this PC: `D:\DevTools\jdk-21.0.13.1+2`, so in Git Bash run
  `export JAVA_HOME="D:/DevTools/jdk-21.0.13.1+2"` first.
- Android SDK with platform 37 (`ANDROID_HOME`), or Android Studio

## Build

```bash
npm install
npm run apk       # debug APK  -> android/app/build/outputs/apk/debug/app-debug.apk
npm run bundle    # Play Store -> android/app/build/outputs/bundle/release/app-release.aab
```

Open in Android Studio: `npx cap open android`. After changing anything in `src/`, run `npm run sync`
(the `apk` and `bundle` scripts do it for you).

Try the screens in a browser: `npm run serve`, then open http://localhost:8080 (login needs the
`FIREBASE` web config in `app.js`).

App icon or splash changed? Replace the images in `assets/` and run
`npx capacitor-assets generate --android --iconBackgroundColor "#2B6E4D" --splashBackgroundColor "#2B6E4D"`.

## Signing (release)

`android/keystore.properties` (never committed) points at the upload key:

```
storeFile=C:/Users/<you>/Documents/KanverawFarms-Android-Keys/upload-keystore.jks
storePassword=...
keyAlias=upload
keyPassword=...
```

Keep the keystore and its password backed up outside git. Google Play keeps the real app-signing key
(Play App Signing); if the upload key is lost, Google can reset it.

## Building on Codemagic

`codemagic.yaml` builds a signed APK (to install on phones) and the Play Store bundle (`.aab`).

1. One time: Codemagic → Settings → codemagic.yaml settings → Code signing identities → Android keystores →
   upload `upload-keystore.jks`, alias `upload`, both passwords, reference name `kanveraw_upload`.
2. Codemagic → app-code → Start new build → "Android: APK + Play Store bundle".
3. Download the `.apk` / `.aab` from the build page.

The version code is Codemagic's build number, so each build can be uploaded to Play.

## New version

1. Raise `versionName` in `android/app/build.gradle` and `VERSION` in `src/app/app.js`.
   (Codemagic sets the version code. For a local release build, set `APP_VERSION_CODE` higher than the
   last upload first, e.g. `export APP_VERSION_CODE=12`.)
2. Build on Codemagic (or `npm run bundle`), then upload the `.aab` in Play Console.

## Firebase (SMS login)

- Project `kanverawfarms-a16ff`; `android/app/google-services.json` is for package `com.kanverawfarms`.
- Firebase → Project settings → Android app: SHA-1 and SHA-256 of every key that signs the app
  (debug key, upload key and, after the first upload, the **App signing key** from
  Play Console → Test and release → App integrity).
- Firebase → Authentication: Phone sign-in on, SMS region policy allows India, Blaze plan.
- Supabase → Authentication → Third-party Auth → Firebase with the project id above.

## Play Console

- App id: `com.kanverawfarms`
- Privacy policy: https://kanverawfarms.com/privacy
- Account deletion: in the app (Account → Delete my account) and https://kanverawfarms.com/delete-account
- Data safety: phone number, name, address (collected, needed for delivery, not shared, encrypted in transit,
  users can ask for deletion). No ads, no location, no contacts.
- Login for the review team: a test phone number and code from Firebase
  (Authentication → Sign-in method → Phone → Phone numbers for testing), entered under "App access".
