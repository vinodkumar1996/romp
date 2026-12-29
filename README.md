# Romp Demo — personal fork

**Original project by [@yem.cube on Instagram](https://www.instagram.com/yem.cube).** This is Vinod Kumar's unofficial personal-use fork of [harsha20599/romp](https://github.com/harsha20599/romp), not the full commercial product.

**Your body is the controller.** The fork includes ten camera-controlled games, including the two original demo games:

- **Run** — lean, jump, and duck through a three-lane endless runner.
- **Slice** — swipe through fruit and dodge bombs, with Arcade, Classic, and Zen modes.

Eight additional original 2D games cover reaching, reaction, balance, timing and memory. Play solo, together, or take turns. Stars, stages, activity points, daily quests, and profiles are saved on your device.

This repository is the basic demo edition. It uses standard browser-managed camera capture and smoothed body tracking,
without predictive hand positioning, automatic camera exposure tuning, or screen-delay calibration. Tracking quality
and responsiveness depend on your camera, lighting, browser, and display. Development of the full commercial Romp
product is separate from this repository.

## Play it

Romp is a static website. Open it in Chrome on an Android tablet, allow the camera, and optionally connect the tablet
to your TV over USB-C → HDMI. The camera requires **HTTPS** or `localhost`.

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2Fvinodkumar1996%2Fromp&project-name=romp-demo&repository-name=romp-demo)

Deploy the repository, open the resulting HTTPS link on your tablet, and use Chrome's **Add to Home screen** option.
Stand back until your whole body is visible. Point at a button and close your fist to press; holding still is also
available under **Tracking → Press with**. Touch, mouse, and keyboard controls remain available.

Use landscape orientation with the camera facing the room. On a TV, enable Game mode and turn motion smoothing off.
Use a well-lit room so the camera can follow your hands.

## Game library and offline use

Filter by movement category, search by game name or movement, and save favorites with the heart
(touch, mouse, or keyboard). Favorites are stored separately from ranked progress, and simulation
favorites are isolated. Fullscreen is optional via the library navigation; mobile menus support portrait
and landscape, while the legacy 3D games retain their 16:9 playfield.

Use the browser's Add to Home Screen / Install action when available. The first successful online load
installs a version-matched application shell in Cache Storage. If the browser retains that storage,
the app and simulation mode can reopen offline. Camera models, WASM and other optional assets are
cached only after successful online requests, so first-time camera setup and uncached legacy game
assets may still require a connection. An app update installs in the background and activates when
older app tabs are closed. Camera frames and progress records are not stored by the service worker.

## Profiles, backups and reports

Open **Profiles & data** from Start (no camera permission required) or the game library.
Add, rename or delete individual profiles, preserving player-specific records on rename.
Download a versioned JSON backup of profiles, ranked scores, XP, fitness goals, routines and
activity history. Restore a backup only in its original mode (real camera or simulation).
A validated restore preview shows affected data before a typed confirmation replaces it.
The previous saved snapshot is retained locally before managed changes; if storage cannot
retain that snapshot, the change is rejected. Raw invalid saves can also be downloaded for
manual recovery. Download your own backup regularly: browser storage can be cleared, and
the local recovery copy is only one previous snapshot, not a permanent backup. A stale tab
cannot overwrite progress saved by another tab; export any in-memory progress before reloading.

The ranked scores and fitness CSV exports support an optional player filter and neutralize
spreadsheet formula strings. Backups include play and fitness data, not camera calibration,
device settings or favorites. Import is limited to 5 MB, 50 profiles and 50,000 rows per list;
invalid or cross-mode files are rejected without modifying the existing save.
History-only resets retain profiles and routine preferences, while a complete play-data reset
returns to the initial default profiles. These controls require explicit typed confirmation and
are not operated by the hand cursor.

In **Stats**, the performance report shows 7-, 30- or 90-day ranked activity points, measured
game time, round counts and personal records grouped by game, stage and mode. Older untimed
rounds are counted separately; practice does not affect ranked records.

## Training and local cups

Open **Training & cups** for guided 20-second drills, a movement-focus recommendation, and
recent cue statistics. Recommendations select a game and practice preset using recent cue accuracy
(or a gentle starting drill if there is no history). The eight original 2D motion games offer
20, 30, 45, 60 and 90-second practice rounds. Solo adaptive practice adjusts target tolerance
and cue pace in bounded steps after four scored cues. Guided hints and adaptive practice are
unranked; no stars, XP or tournament scores are awarded. The two legacy 3D games retain their
original practice rules. Two-player practice uses fixed difficulty for comparability.

Daily and weekly local cups rotate among the eight 2D titles, using each local player's best
standard ranked stage-1 60-second score within the calendar period. Weekly cups start Monday.
Equal scores share a rank; there is no online tournament service. Results, the training report,
and CSV exports include completed cues, missed cues, accuracy and best streak where measured.
Historical ranked motion notes are recognized; old practice records without metrics and legacy
games do not invent cue statistics. New practice metrics are included in the existing JSON backup.

## Build and develop

Requires Node.js 22+ and Git.

```bash
git clone https://github.com/vinodkumar1996/romp.git
cd romp
npm ci
npm run dev       # http://localhost:5180; add ?sim for mouse/keyboard play without a camera
npm run check     # input, progression, and demo checks, then TypeScript
npm run build     # creates dist/ and versioned service worker
node scripts/check-offline.mjs # verifies the built offline cache behavior
npm run play      # serves dist/ on your network, port 4173
```

Any static host with HTTPS can serve `dist/`, including Vercel, Netlify, Cloudflare Pages, or GitHub Pages at a domain
root. A plain HTTP LAN address will not have camera access unless the browser explicitly trusts that origin;
prefer HTTPS for playing on another device.

In `?sim` mode, move the mouse to control a hand, use the arrow keys to lean/jump/duck, A/D to raise hands, and F to
close a fist. Simulation menus use direct mouse/keyboard input (automatic hand dwell is disabled there). Click or tap during a round to pause; Escape also pauses.

## Setup and verification checklist

- Use a camera-equipped tablet or computer with a recent Chrome browser.
- Host at an HTTPS domain root. Install dependencies with `npm ci`, run `npm run check`, then `npm run build`; publish `dist/`.
- Open the site, grant camera access and verify your full body fits in the frame.
- Allow roughly 2–3 m of clear floor space. For HDMI, confirm the tablet supports video output; alternatively use screen mirroring or play on the tablet.
- Check Run and Slice in solo and two-player modes where supported. Try both fist and hold-to-press controls.
- Check that local player progress survives a reload; camera tracking stays on the device.
- Enable TV Game mode, disable motion smoothing and use a well-lit room. Stop if any movement causes pain.
- The public demo has no automatic display-delay calibration and does not include the other 15 games described in the original setup guide.

## Code map

- `src/main.tsx` — menus, the ten-game catalog, profiles, and results.
- `src/games/run.ts`, `src/games/slice.ts` — the demo games.
- `src/pose.ts`, `src/pose.worker.ts` — camera input and MediaPipe tracking, including two-player support.
- `src/engine.ts` — the persistent PlayCanvas renderer and shared scene tools.
- `src/kit.ts`, `src/stage.tsx` — round timing, hands, hit testing, and the game shell.
- `src/meta.ts`, `src/stats.ts` — progression and local saved sessions. Existing saves are preserved.
- `src/audio.ts` — sound effects and procedural background music.

React draws the menus, HUD and eight 2D games; PlayCanvas draws the two legacy games on one persistent WebGL canvas. Each game's code loads on
demand. Camera processing stays on the device, and this demo does not upload tracking recordings or measurements.

## Assets

Third-party assets retain their own licenses. See `CREDITS.md` and `public/assets/CREDITS.md` for attribution.
`tools/models.mjs` can search and import CC0/CC-BY models with source and license records.

## License

**Free for personal use.** Play it, change it, build on it, and tinker however you like.
**Sharing publicly** (a fork, a hosted copy, a video, or a post) needs a visible credit to **@yem.cube on Instagram**.
**Commercial use** needs written approval first. Ask [@yem.cube on Instagram](https://www.instagram.com/yem.cube).
This covers every version, including older Romp releases. Third-party parts keep their own licenses.
Full terms: [LICENSE](LICENSE).

### Phase 9: device readiness and release quality

Open **Device setup** before starting a real camera or from the library. The wizard checks HTTPS, camera support, video frame delivery, worker acceleration, WebGL 2, local storage and fullscreen without requesting camera access. Connect explicitly, check player/hand visibility and use Tracking for calibration. Permission denial, busy or missing cameras and startup timeouts have actionable recovery messages. Disconnect releases camera resources; player history is unchanged. Older browsers without native video-frame callbacks use decoded-frame polling; the inline route remains available where worker acceleration is unsupported. Display FPS in setup is a local estimate, not end-to-end motion latency.

Romp runs on a camera-equipped phone/tablet/computer; mirror or cast that device to a TV. A TV browser without camera access is not a supported substitute. Physical iOS/Android and TV/casting validation still requires the actual hardware.

Quality commands: `npm run check`, `npm run build`, `node scripts/check-offline.mjs`. With the preview running, `npx playwright install chromium webkit`, then `node scripts/check-health.mjs` and `BROWSER=chromium node scripts/check-browser.mjs` (or `BROWSER=webkit`). Browser tests use isolated simulated scores and mocked camera denial. The GitHub Actions quality workflow runs both browser engines; the health workflow checks the public static release manifest and compiled files daily and on demand. It does not send camera or profile data. Render remains a static site; the manifest is a static availability check, not an API or hardware health probe.
