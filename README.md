# Awood

A private app for running and for training for races. It reads an Apple Health export in your browser and keeps
only your running workouts, on this device.

## Start the app

Open a terminal in this folder and run:

    npm.cmd run dev

Then open http://localhost:5173/race-app/. Leave the terminal open while you use the app,
and press Ctrl+C in it to stop.

## Put it on an iPhone

1. Open the published address in Safari.
2. Tap Share, then Add to Home Screen.
3. Open it from the new icon **before** adding any data. The home screen app and
   Safari keep separate data.
4. On the Data screen, import your export or restore a backup.

After the first opening it works offline. When a new version is published, the app
shows an Update button. Updating replaces the app's files only, never your data.

## Publishing

Every push to `main` runs `.github/workflows/deploy.yml`, which tests, builds and
publishes the app to GitHub Pages. `BASE` in `vite.config.ts` must match the
repository name. The code is public. Your runs and records are not in it.

## Try it with made-up data

Import `sample-data/sample-export.zip`. It has 12 made-up runs, a walk and a bike
ride, so you should see "12 runs found". The newest 10 are on the Runs screen.

## How the dashboard counts

- Weeks run Monday to Sunday. A run belongs to the week it started in.
- 4-week averages leave out the current week and count weeks with no runs as zero.
- "Last 30 days" means today and the 29 days before it. "Last 90 days" works the
  same way.
- Average pace is total time divided by total distance.
- A run with no recorded distance counts as a run, but is left out of distance
  and pace. The dashboard says when this happens.

## Races and plans

- Each race has its own plan. One race is active, and the others are paused.
- The original Half Marathon plan is kept in `src/lib/firstRace.ts`, because older
  data and backups need it. Do not edit it.
- New plans are made from fixed rules in `src/lib/planner.ts`, with no AI service.
  Your answers about health are not saved.
- Weekly distance grows by at most 10% or 3 km, whichever is greater, and the long
  run by at most 2 km. Both are compared with the last normal week, not a lighter one.
- Rebuilding a plan changes only future sessions, and shows you the changes first.
- Missed distance is never added to a later session.
- Moves, skips and matched runs only happen when you press a button.
- "Running days" means sessions in the plan that are not skipped. Other runs you
  import are not counted.

## Progress

- Progress is the planned distance of completed sessions out of all planned
  distance, including the race. Skipped sessions are left out of both.
- It stops at 99% until you mark the race as finished. If you miss the race, its
  plan closes without reaching 100%.

## Runs you type in

- When you mark a session done, you can enter its start time, time taken,
  distance and heart rate. The run then counts like an imported one.
- If you import a run from the same day, the app asks if it is the same one. Until
  you answer, only the imported run is counted.

## Backup and restore

On the Data screen, **Save backup** downloads one file with your runs, races and
plan entries. **Restore** replaces everything in the app with that file, after asking.
Keep backups out of public places: they contain health data.

## Other commands

- `npm.cmd test` checks the import, dashboard, plan and backup code.
- `npm.cmd run build` checks for mistakes and makes a finished version in `dist`.
- `npm.cmd run sample` makes the sample file again.

## Your data

- Runs are saved in this browser, at this exact address. Another browser or
  device will not show them, and clearing the browser's site data deletes them.
  Importing your export again brings runs back, but only a backup brings back
  what you recorded in the plan.
- `.gitignore` keeps zip, XML and GPX files and backups out of Git.
