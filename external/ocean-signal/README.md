# Ocean Signal for Flight3d

Ocean Signal is a standalone add-on. On a northbound offshore survey, a buoy
surfaces just right of the flight path, sends a flash and a chime, and then
returns below the water. The package owns the scenario, the QuickJS script, and
the original low-poly GLB. It has no add-on dependencies.

## Install the published add-on

Use this catalog URL in Flight3d's Add-on Manager:

```text
https://raw.githubusercontent.com/stlim0727/flight3d-addons/ocean-signal-1.0.0/external/ocean-signal/release/catalog.json
```

After adding Ocean Signal, return to the **Base** lobby. Open **Choose
location** (장소 선택) and scroll below the map to **Default bookmarks**
(기본 북마크). Select **Ocean Signal**, click **Confirm location** (선택 완료),
then **Start flight** (비행 시작). This location is listed in the bookmarks
section. The map's search field and the flight-start presets do not list it.
If Pacific War or another exclusive pack is active, switch back to Base
before choosing the location.

## Build and install a custom release

Use Node.js 22 or newer. No npm install is required to build the pack.

```sh
node build.mjs https://YOUR-HOST.example/ocean-signal/1.0.0/ dist
```

Replace the URL with the HTTPS directory where you will publish this release.
Upload the contents of `dist/` to that exact directory. The server must allow
cross-origin reads from Flight3d and serve the final URLs directly. Use an
immutable directory or exact commit to keep pins stable.

In Flight3d, open the lobby's **Options → Add-on Manager**, enter the published
`catalog.json` URL, and select **Ocean Signal**. Use **Choose location → Default bookmarks → Ocean Signal** as above. Hold the northbound heading and altitude and look just
right of the flight path. Unmute simulator audio if desired.

Use a Flight3d build containing PRs #1255 and #1256. The add-on manifest declares
the host's current catalog compatibility number, which alone does not identify
the build that introduced those capabilities.

## Customize and verify

- Edit `src/encounter.mjs` to change when the buoy triggers, moves, and emits cues.
- Edit `src/buoy-model.mjs` to change the buoy geometry and materials.
- Edit `build.mjs` to change the flight preset or bump the pack version. Build to a
  new versioned directory when releasing changes. The builder recalculates the
  GLB, script, and manifest checksums in dependency order.

```sh
node verify.mjs /path/to/flight3d
# Optionally pass the published HTTPS release directory as a second argument.
```

Install dependencies in the Flight3d checkout before running the verifier. It
uses the production catalog resolver, manifest checks, QuickJS Worker, GLB
loader, and scenario driver against the generated release files. The flight path
is driven by a test fixture and Web Audio nodes are simulated. It checks the
approach gate, surfacing and interpolation, cues, despawning, objective completion,
and teardown. The verifier was run against Flight3d commit `8d51d3ec`.

The host does not expose a model-ready signal to scripts. The script requests
the small buoy model at the beginning of the flight to give it time to load.
A slow host may delay the visible buoy relative to its cues. Browser visuals
and live sound still need a flight check after publication.
