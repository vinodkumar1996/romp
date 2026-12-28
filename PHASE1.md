# Phase 1 — Stability and security

Original project: @yem.cube on Instagram. Unofficial personal-use fork.

## Implemented
- Patched npm lockfile using npm audit fix (no force or major-version upgrade).
- Validated saved data, recovered invalid saves when possible, and handle storage denial/quota failure without crashing.
- Kept simulation scores separate from physical play.
- Prevented overlapping Start clicks. Camera/worker teardown on exit or failure, reconnect screen for stalled or disconnected camera, fallback when partner tracker fails.
- Pause when tracking is lost or app is backgrounded; only Escape during gameplay pauses.
- Game initialization errors return to Home with retry guidance.
- More varied daily quest selection; ignore invisible landmarks in movement accounting.
- Regression assertions for storage and daily quest variety.

## Test commands
```sh
npm ci
npm run check
npm run build
npm audit --audit-level=high
```

## Manual verification required
- Real camera: permission denied/retry, camera unplug/reconnect, background/return, both tracking modes, one and two players, full-body movement, TV display.
- Test game startup error by blocking game chunk, then retry.
- Check both games in solo, versus, team/turn modes; verify local saves remain intact.

## Deferred
Permanent achievements, mode-specific statistics, per-player Classic lives, offline caching, mobile layout and frame-rate-normalized movement metrics are separate improvements. The security audit is point-in-time, not a guarantee against future vulnerabilities.
