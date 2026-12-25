# My runs

A private running app. It reads an Apple Health export in your browser and keeps
only your running workouts, on this device.

## Start the app

Open a terminal in this folder and run:

    npm.cmd run dev

Then open http://localhost:5173. Leave the terminal open while you use the app,
and press Ctrl+C in it to stop.

## Try it with made-up data

Import `sample-data/sample-export.zip`. It has 12 made-up runs, a walk and a bike
ride, so you should see "12 runs found" and the newest 10 in the list.

## Other commands

- `npm.cmd test` checks the import code.
- `npm.cmd run build` checks for mistakes and makes a finished version in `dist`.
- `npm.cmd run sample` makes the sample file again.

## Your data

- Runs are saved in this browser, at this exact address. Another browser or
  device will not show them, and clearing the browser's site data deletes them.
  Importing your export again brings them back.
- `.gitignore` keeps zip, XML and GPX files and backups out of Git.
