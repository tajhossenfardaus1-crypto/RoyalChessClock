# Royal Chess Clock

**Royal Chess Clock** is a premium, standalone two-player chess clock web app built with HTML5, CSS3, and Vanilla JavaScript. It features a black-and-gold luxury interface, accurate timestamp-based timing, presets, custom time controls, and offline PWA support.

## Features

- **Premium black & gold UI** designed for clarity and elegance
- **Vertical split-screen layout** (Player 1 top, Player 2 bottom)
- **Accurate timing** using `performance.now()` timestamps (not drift-prone countdown ticks)
- **Turn switching** by tapping the active player's clock area
- **Time presets**
  - Bullet: `1+0`, `2+1`
  - Blitz: `3+0`, `3+2`, `5+0`
  - Rapid: `10+0`, `10+5`, `15+10`
  - Classical: `30+0`, `60+0`
- **Custom time controls** (minutes per player + increment in seconds)
- **Increment support** (Fischer-style increment added after a completed move)
- **Game controls**: Start/Pause/Resume, Restart, Settings
- **Toggles**: Sound, Vibration, Fullscreen
- **Game over detection** with winner announcement
- **Confirmation before restarting** an active game
- **Local settings persistence** (`localStorage`)
- **Offline support** via Service Worker
- **Installable PWA** (`manifest.json`)
- **Mobile-optimized** for Android (responsive portrait/landscape, touch-friendly)

## Project Structure

```text
RoyalChessClock/
├── index.html          # App markup
├── style.css           # Premium black & gold styling
├── app.js              # Chess clock logic and UI behavior
├── manifest.json       # PWA manifest
├── service-worker.js   # Offline caching
├── assets/
│   ├── icon.svg        # App icon (SVG)
│   ├── icon-192.png    # PWA icon (192x192)
│   └── icon-512.png    # PWA icon (512x512)
└── README.md           # This file
```

## Setup / Run Locally

Because Service Workers and PWA installability require a secure context, run the app using a local web server (not `file://`).

### Option 1: Python (simple)

From the `RoyalChessClock` folder:

```bash
python3 -m http.server 8000
```

Then open:

```text
http://localhost:8000
```

### Option 2: Node.js (if available)

```bash
npx serve .
```

Then open the URL shown in the terminal.

## Usage

1. **Choose a time control** in **Settings** (preset or custom), then close settings.
2. **Start the game**:
   - Tap **Player 1** or **Player 2** area to start that player's clock, **or**
   - Press **Start** (starts Player 1 by default).
3. **End your turn** by tapping your own active clock area. This:
   - stops your clock,
   - adds the configured increment to your time (if any),
   - starts the opponent's clock.
4. Use **Pause/Resume** to pause and continue the game.
5. Use **Restart** to reset the current time control (confirmation appears if a game is active).
6. Use **Sound**, **Vibrate**, and **Fullscreen** toggles as needed.

## Time Control Format

Presets use the format:

```text
minutes + increment(seconds)
```

Examples:
- `5+0` = 5 minutes per player, no increment
- `3+2` = 3 minutes per player, 2 seconds increment after each completed move
- `10/15+5` (custom) = Player 1 gets 10 minutes, Player 2 gets 15 minutes, 5-second increment

## Offline / PWA Notes

- The service worker caches the app shell for offline use after the first successful load.
- For best results, open the app once while online so assets can be cached.
- On Android Chrome, you can install it from the browser menu (**Add to Home screen** / **Install app**) when served over HTTPS or localhost.

## Accuracy & Mobile Behavior Notes

- The clock calculates remaining time from timestamps (`performance.now()` + epoch snapshot for restore), so it stays accurate across UI refreshes.
- When the browser tab is backgrounded or the phone is locked/unlocked, the app recalculates time on visibility/focus changes.
- If the browser fully suspends the page, the app restores the last saved running state and adjusts the active player's remaining time based on elapsed real time.

## Development / QA Checks Performed

The following checks were executed during development in this environment:

- JavaScript syntax check (`node --check`) for `app.js` and `service-worker.js`
- Manifest JSON validation
- Local Node-based logic tests for:
  - time formatting
  - config normalization
  - increment application
  - turn switching behavior
  - pause/resume timestamp logic
  - timeout/game-over condition
  - runtime restore after elapsed time

Browser/UI interaction testing (tap gestures, fullscreen, vibration, Android screen lock behavior) should also be verified on a real Android device or emulator for final device-specific validation.

## License

This project is provided as a standalone local web app project.
