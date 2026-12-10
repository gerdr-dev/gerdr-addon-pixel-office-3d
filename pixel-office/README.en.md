# Pixel Office 3D

Your [Superagent](https://github.com/gerdr-dev/gerdr-panel-superagent) task board drawn as a three-storey pixel building, viewed in your own browser.

<p align="center"><img src="screenshot.jpg" alt="A three-storey pixel office: the secretary and the boss on the third floor, rows of desks on the second, a lounge and a gym on the ground floor, a bus and taxis on the road outside" width="100%" /></p>

Each task is a worker: the ones working type at their desks, the ones waiting on someone play something, the ones waiting for your call get a "?" over their heads, and the stopped ones hang out in the gym or on the sofa.
Messages from outside come by courier on an e-bike to the mailbox; the secretary goes down for the mail and takes it to the right worker. New tasks' workers arrive by taxi, finished ones hail a cab at the kerb and leave.

## Opening it

"Open Pixel Office" in the command palette, "Open in browser" in the settings, or the little building on the rail (hidden by default: turn on "Rail button" in the settings) opens `http://127.0.0.1:7880/` in the computer's default browser (the port is a setting).
It doesn't live inside Gerdr: it's only for looking at, so a separate browser window beside it is enough, and ⌘` doesn't gain an extra Gerdr window.

Needs Node (the background service is `node service.mjs`). A Gerdr project on the same computer must have the Superagent panel installed: the office reads its data.
One office per project, switched at the top left. With no data it shows a demo office.

## What's drawn

- **Workers = tasks** (those past to-do: in progress, to review).
  - Working: typing at the desk, code scrolling on screen.
  - Waiting on someone: playing at the desk, a little game on screen.
  - Waiting for your call: a "?" pops up over the head now and then, the task number on a yellow tag, the screen flashing yellow.
  - Stopped: off to the ground-floor gym, the lounge, the lobby sofa or the second-floor balcony, getting up for a walk when tired of sitting.
  - Click a person: a card with the task number, title, the question it asks you and what it waits on.
- **The secretary**: goes down when there's mail and takes each letter to the worker the board routed it to; mail not routed yet goes into the in-tray.
  To-dos and questions for you go to the boss's desk as files. While the secretary itself waits for your answer, it gets a yellow tag and a "?".
  At dusk it folds the parasols on the terrace and opens them again when the sun is out.
- **The boss (you)**: the files on the desk are what waits for you (blue tab: to-do, red tab: question). When idle you lie on the terrace for a while, and run back when a new file comes in.
- **Outside**: traffic (queueing, waiting at lights), buses, a metro entrance, the garden in front. Sky and weather follow where you are: the real sun position, clear, cloudy, rain, snow, thunder; street lights and windows light up at night.

## Controls

| Computer | Phone |
|---|---|
| Middle-drag: pan<br>Right-drag: rotate / tilt<br>Wheel: zoom at the pointer<br>Left-click a person: see the task<br>R: back to the default view<br>B: depth-of-field level<br>D: debug panel | One-finger drag: rotate<br>Two-finger drag: pan<br>Pinch: zoom<br>Tap a person: see the task |

The camera position is remembered for next time. The debug panel can play a demo (send a letter, a new task, the boss to the terrace, change weather and time), only on the page, without touching the board.

## Settings

- **Rail button**: off by default, so it takes no room on the rail; on, a little building button opens the office.
- **Port**: 7880 by default, the next free one when it's taken; the actual address is in this add-on's status on the settings page, and the "Open in browser" button uses it.

## Performance

- Power-saving by default: 30 fps while nobody touches it, full rate while dragging, scrolling or pressing keys, back to 30 fps 3 seconds after.
- Stops entirely on another tab or when the window is minimised: no drawing, no data reads, no sound.
- Resolution is automatic by default, following the frame rate. The debug panel changes resolution, depth of field and the frame-rate cap.
- The frame rate shows at the top left; on a Mac also this computer's GPU use, per program (from `ioreg`, no sudo).
- Needs WebGL 2. Every frame has shadows, ambient occlusion, volumetric light, depth of field and bloom: heavier on the GPU than a usual page.

## Data

- Read only. It reads the Superagent panel's `user/data` in each Gerdr project on this computer (tasks, where each message went, the secretary's questions), plus `gerdr session list` (which conversations run),
  and writes nothing there. It reads every 3 seconds while the page is visible.
- It listens on this computer only (127.0.0.1) and only answers requests made to the local address: another web page pointing at it through DNS rebinding can't read task data.
- Camera position and quality settings stay in the browser.
- Weather: on first open the browser asks for your location. If you allow it, the rough latitude / longitude goes to [Open-Meteo](https://open-meteo.com) for the local weather every 10 minutes; if not, a position is guessed from the time zone, only for the sun.

## Files

- `service.mjs`: the background service (Node's built-in modules only): the page, `/api/state`.
- `index.tsx`: the rail button and the "Open Pixel Office" command.
- `www/pixel-office.min.js`: the office itself, bundled and minified with three.js (MIT); the source and the rendering engine aren't public.
