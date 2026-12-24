# GlumGame (regression fixture)

A small browser puzzle game used as a fixed input for Nova's planner and worker regression
suites. The content is illustrative and stable on purpose; do not edit it to match a real project.

## What it is
- Single-player puzzle game: guide a gloomy blob through rain-soaked levels by redirecting
  puddles before the timer runs out.
- Built with Babylon.js and plain ES modules; no build step.
- Twelve levels planned, five playable.

## Current state
- Levels 1-5 are playable end to end.
- Level 6 crashes when two puddles merge on the same tile.
- Sound effects are placeholders; there is no music yet.
- Save progress is kept in localStorage only.

## Risks
- The puddle-merge crash blocks levels 6-12, which all rely on merging.
- Frame rate drops below 30 fps on low-end laptops once more than 40 puddles are on screen.
- No automated tests; every change is checked by playing through by hand.
- The only artist is part-time, so new level art may slip.

## Next steps
1. Fix the puddle-merge crash and add a test that merges two puddles on one tile.
2. Profile the puddle renderer and batch draw calls.
3. Replace placeholder sound effects and add one music loop.
4. Finish levels 6-8 once merging works.
