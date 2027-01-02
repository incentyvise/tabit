# PWA: seamless updates and audit fixes (December 2026)

Goal: the app works well when installed on iOS and Android, and updates itself
without the user doing anything. Plan and reference for what was built.

## Findings

| # | Finding | Fixed in |
| --- | --- | --- |
| 1 | Every deploy blocked the app with an "Update available" dialog | A |
| 2 | A reload (update, notification tap, iOS closing the app) lost a half-filled form | B |
| 3 | After logging out, the device kept getting the old account's notifications | C |
| 4 | The same browser could be stored several times, also for two accounts | C |
| 5 | Dropped push subscriptions stayed broken until the user re-enabled push | C |
| 6 | Accept/Reject on a notification was lost when offline: the queue did nothing inside the service worker | D |
| 7 | Tapping a notification reloaded the whole app | E |
| 8 | Light-mode leftovers with no way to choose a theme | F |
| 9 | The offline page blocked zooming | G |

Already right, unchanged: manifest, icons, splash screens, safe areas, cache
headers, `index.html` from the precache, old chunks kept on the server.

## A. Silent updates

`src/lib/sw-update.ts`, `lib/update-guard.ts`

1. The browser checks `sw.js` on launch, resume, focus, reconnect, screen change
   (at most once a minute) and every 30 minutes. A new build downloads in the
   background and waits.
2. It's applied when nobody would notice:
   - within 5 s of opening or resuming, if the screen hasn't been touched
   - when the app goes to the background
   - on a screen change, unless a toast is showing (for desktop windows that are
     never hidden)
3. Applying is: tell the waiting worker to take over, wait for
   `controllerchange`, reload. Reloading earlier would load the old build again.
4. Nothing is applied while `hasUnsavedWork()`:
   - any text field the user typed in and hasn't cleared (tracked for the whole
     document, so new forms are covered without code)
   - an open dialog or file picker
   - explicit holds: every API write, the sign-in code step, onboarding, OAuth
     consent, CSV import, data export, the expense forms

   New multi-step screens that keep state outside text fields should call
   `useHoldUpdates(active)`.
5. Other open windows reload at their own next good moment, not immediately.
6. If a page is broken without the new build (missing chunk), it updates at once,
   at most once per 30 s.

7. The takeover is asked for once, and not in the first second after loading.
   In test launches in Chrome, asking during startup left the new worker waiting
   for good in about 1 of 5, and asking again didn't help. Asking later always
   worked.
8. A takeover that lands more than 5 s after it was asked for waits for the next
   good moment, as the app may be in use by then.
9. After an update, a toast says "App updated to the latest version", once the app
   is on screen (`src/lib/updated-notice.ts`). It compares the build with the one
   this device last ran. When the update brings an announced feature the account
   hasn't seen, the What's new card on Tabs says so instead.
10. An update downloads only what changed, 8 files at a time:
    - `chunkImportMap` in `vite.config.mts` keeps a file's name when only a file it
      imports changed. Without it, one small change renamed 124 of 141 files.
    - The app therefore needs import maps: Safari and iOS 16.4, Chrome 111 (Tailwind
      needs that one anyway). Older browsers get a message to update, from
      `index.html`.
    - `src/lib/parallel-precache.ts` replaces Workbox's one-at-a-time download.
      Right after a deploy Cloudflare has none of the new files, and each takes
      about a second.
    - `src/lib/stall-timeout.ts` fails a download that has received nothing for a
      minute, so the next check can start over.
    - On a first visit the download starts after the page has loaded.
    - Don't merge small files into shared chunks (`codeSplitting` groups): in tests
      that undid most of what the import map saves.
    - `app_update_downloaded` and `app_update_failed` in Rybbit show how it goes.

### Why this way (checked against current guidance, December 2026)

| Guidance | Here |
| --- | --- |
| Don't call `skipWaiting()` on install: the new worker would serve pages from the old build ([web.dev](https://web.dev/learn/pwa/update)) | The worker waits until the page asks |
| Reload once, on `controllerchange` ([Workbox](https://developer.chrome.com/docs/workbox/handling-service-worker-updates)) | Same |
| Apps with forms should ask before updating, as an automatic reload can lose input ([Vite PWA](https://vite-pwa-org.netlify.app/guide/auto-update.html)) | We don't ask; unsaved work blocks the reload instead |
| Check regularly in apps that stay open, e.g. hourly ([web.dev](https://web.dev/articles/service-worker-lifecycle)) | Every 30 min, and on resume |
| Don't let `sw.js` come from the HTTP cache | `no-cache` header and `updateViaCache: "none"` |
| A takeover waits for the old worker's pending events ([specification](https://w3c.github.io/ServiceWorker/)) | Points 7 and 8 |

**Rule for the API:** a page can run an old build for as long as it stays open.
Old chunks are kept for 14 days (`docker/retain-assets.sh`), so keep the API
compatible with clients up to 14 days old.

What popular open-source apps do (source read December 2026):

| App | Update |
| --- | --- |
| [Home Assistant](https://github.com/home-assistant/frontend/blob/dev/src/util/register-service-worker.ts) | Automatic after a 60 s countdown toast; held back while there's unsaved work. Closest to ours |
| [Excalidraw](https://github.com/excalidraw/excalidraw) | Automatic reload as soon as a build is ready (`autoUpdate`); no service worker guard for unsaved work |
| [Elk](https://github.com/elk-zone/elk), [Squoosh](https://github.com/GoogleChromeLabs/squoosh), [Actual Budget](https://github.com/actualbudget/actual) | Ask the user |
| [Immich](https://github.com/immich-app/immich), [Element](https://github.com/element-hq/element-web) | `skipWaiting()` on install; their workers handle media requests, not the app shell |

## B. Unsaved forms

`lib/form-drafts.ts`: `useFormDraft(key, value, dirty)` saves to localStorage
while the form is dirty; `readDraft` fills it in again. Used by the new expense
form, the AI text and the settlement form.

- Kept 24 h, per user and tab, and removed at sign-out.
- Leaving the form inside the app discards it, so only a dead page restores it.
- Someone who left the tab since is dropped from the form, with the split.
- Not kept: edit forms (they open in their own screen with the saved data), and
  the AI text while checking several drafts (reading it again would add the saved
  ones twice).

## C. Push subscriptions

- `push_subscription.endpoint` is unique (migration `0026`, which first removes
  duplicates, keeping the newest). Subscribing again moves it to the current
  account.
- Every launch registers the browser's subscription again (`syncPush`), creating
  one if the browser dropped it or the server key changed. Needed on iOS, which
  has no event for it. `pushsubscriptionchange` in `src/sw.ts` covers the rest.
- When the push service rejects an endpoint, the worker sends it along in
  `push_resubscription_required`, so only that device subscribes again. The old
  toast appears only if that fails.
- Logging out removes the subscription on the server and in the browser (3 s cap,
  so it works offline).

## D. Offline Accept/Reject

`lib/offline-queue.ts` is shared by the page and the worker. One of them drains it
at a time (Web Locks); an action is removed only once it's finished. Offline or
signed out: kept. Server errors: 3 tries. Refused: dropped, and the user is told.
Drained on launch, resume, reconnect and Background Sync (Chromium only).

## E. Notification taps

The worker asks the open window to go to the link (`NAVIGATE` message) and the
router handles it, without a reload. No answer in 5 s: it navigates the window the
old way. With unfinished work the app asks first.

**iOS 18.4+:** with declarative web push the system opens the link itself and the
worker isn't involved, so the app reloads. Section B covers forms.

## F. Dark mode only

`class="dark"` and `color-scheme` are fixed in `index.html`, there's one set of
colours in `globals.css`, and `next-themes` is gone from the PWA. The admin app
keeps its theme switcher.

## G. Offline page

Zooming is allowed again.

## Rollout

1. The API runs the migration when it starts. Deploy API and workers before or
   together with the PWA.
2. **The first deploy still shows the old dialog once**, because it comes from the
   build people have now. From the next deploy on, updates are silent.
3. iOS only runs the new code once the app is opened, so someone who hasn't opened
   it for weeks updates right after launch.

## Device tests

Automated tests cover the rules; these need real devices. Use an installed app on
iOS 18.4+ and on Android, on this build, then deploy a newer one.

1. Open the app, don't touch it: the new build date shows at the bottom of `/me`
   within a few seconds, without any prompt.
2. Deploy while the app is in the background; resume: same result.
3. Type an expense, deploy, switch apps and come back: the text is still there.
   Save it, change screens: the new build is running.
4. Type an expense, force-close the app, open the form again: "We kept your
   unsaved expense".
5. Sign in with an email code, switching to the mail app for it: still on the code
   step.
6. Tap a notification with the app open on another screen. Android: no reload.
   iOS: opens the link.
7. Android, in airplane mode: tap Accept on a friend request, then reconnect: it's
   accepted.
8. Log out, then have someone poke that account: no notification.
9. Log in as someone else on the same device: only their notifications arrive.
