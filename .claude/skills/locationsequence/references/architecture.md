# locationsequence (warehouse-3d) — architecture reference

## What the app is

A Vite + React + react-three-fiber 3D viewer for warehouse pick-location layouts. Ships with 2 zones: **SH01** (a simple single-section zone) and **PR01** (a combined DP01+PP01+PR01 zone with a 3-way green/blue/red physical split per aisle, separated by truck-driving lanes).

## Current architecture: hardcoded per-zone (by explicit request)

A generic, data-driven geometry engine (one shared engine + an Excel-upload flow for adding new zones without code changes) was built and fully verified during the 2026-07-22/23 session, but was then **explicitly reverted** — "no need of any generic code, keep our code enough" — back to separate, hardcoded per-zone files. Do not reintroduce the generic engine unless asked again.

Current file structure:
- `src/utils/layout.js` — SH01's geometry (`buildFlatLocations`, `getZoneDimensions`, shared physical constants).
- `src/utils/layout_pr01.js` — PR01's own separate geometry (`buildFlatLocationsPR01`), including its hardcoded `SECTION_BREAK`/`BLUE_BREAK` per-aisle tables and pick-code assignment (`assignRedSeq`/`assignBlueSeq`/`assignGreenSeq`).
- `src/components/ZoneView3D.jsx` — SH01's 3D view.
- `src/components/PR01View3D.jsx` — PR01's 3D view (separate component, includes its own `PINNED_RACKS` set and 3-section rack-row alignment logic).
- `src/components/WarehouseScene.jsx` — `isPR01 ? <PR01View3D> : <ZoneView3D>`, nothing more dynamic than that.
- `src/App.jsx` — hardcodes `fetch('/warehouseData.json')` + `fetch('/pr01Data.json')`, two hardcoded zone-tab buttons (SH01/PR01), and an `if (zone.id === 'PR01') ... else ...` dispatch in two places (the `flatLocs` memo and `exportXLSX`).

This is a faithful restore of the original pre-refactor code (reconstructed from what was read in full earlier in the same session, since the files had been deleted mid-session). Known pre-existing lint issues (unused vars in `PR01View3D.jsx`/`layout.js`/`layout_pr01.js`, a couple of hooks-called-after-early-return patterns, one `setState`-in-effect in `App.jsx`) are original, not regressions — left as-is on purpose, matching what shipped before.

**Adding a new zone today means**: a new `layout_<zone>.js` + a new `<Zone>View3D.jsx` + a new dispatch branch in `WarehouseScene.jsx` and `App.jsx` (both the memo and the export) + a new hardcoded tab button. That's the accepted tradeoff for keeping the code simple per the user's explicit choice.

## Notes from the generic-engine attempt (kept in case this direction is revisited)

These are lessons learned while the generic engine existed, worth knowing before attempting this again:

1. **Rack/level/position values in real uploaded data almost always carry a letter prefix** (`"R01"`, `"L1"`, `"P02"`), not plain digits. A naive `parseInt("R01")` returns `NaN` and silently breaks every world position — and even the camera framing, since that's derived from the same numbers — with **zero console errors** (NaN doesn't throw). Any future numeric parsing of user-supplied rack/level/position values must strip non-digit characters first, not assume pure numeric strings.
2. **Section boundaries (PR01's green/blue/red split) have no reliable signal in the location data.** A `zone`-tag transition (DP01→PP01) happens to mark the boundary on some aisles, but other aisles have no DP01 locations at all, so there's nothing to detect there. Don't try to auto-derive this from data — it has to be either hardcoded (as `layout_pr01.js` does today) or asked of the user explicitly.
3. **World-Y position vs. pick-sequence level grouping are different concepts that must not be conflated.** World-Y should use the raw level-id number (normalized against the zone's minimum) so a rack that skips level "01" shows a genuine visual gap. Pick-sequence grouping instead needs each rack's own local sequential level index. Mixing these up was a real bug found during the generic-engine build.
4. **A latent bug in `layout_pr01.js`**: filler locations never get `bayIdx` set on the object (only used internally while computing position), so when grouped/sorted for pick-sequence purposes they all collapse into a single `undefined` bucket (JS sorts `undefined` to the end regardless of comparator), affecting how far the rank counter advances past gaps. This is original, working-as-shipped behavior — not something to "fix" unless explicitly asked, since pick-sequence numbers must stay exactly as they are today.

## Browser-automation gotcha (claude-in-chrome or similar tools)

Screenshotting this app's `<canvas>` via automated browser tools can show solid black even when rendering is completely correct — WebGL canvases sometimes don't composite into a screenshot until something animates or enough time passes for the first frame (thousands of individual mesh objects take a few seconds on first render). Don't trust a single quick screenshot as evidence of a bug:
- Wait 5-10 seconds after navigation before screenshotting, especially on first load of a zone.
- Prefer functional verification over pixel-peeking: click the Demo button and check that `InfoPanel` (a normal DOM element, not canvas) shows correct Zone/Aisle/Rack/Level/Pick# data — reliable independent of canvas compositing.
- If a screenshot looks black, try reading canvas pixels directly in-page (`canvas.getContext` → draw to a 2D canvas → `getImageData`) rather than trusting the external screenshot tool alone.
- Before concluding new code has a rendering bug, A/B test against the untouched original component — if that *also* renders black, the issue is environmental, not a code regression.

## Running the app

See `SKILL.md` in this same skill folder for the step-by-step run instructions (`npm install` + `npm run dev`, checking for an already-running server, verifying with curl).
