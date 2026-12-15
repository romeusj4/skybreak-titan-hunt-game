# SKYBREAK: TITAN HUNT

A browser-playable 3D action game with a warm, low-poly presentation, fixed original character rosters, and original gameplay. It is built with React, Three.js, and React Three Fiber; the city, squad, and creatures are generated in code.

## Run it

Serve this folder over HTTP (ES modules and local face scans do not load reliably from `file://`). On Windows, run:

```powershell
powershell -ExecutionPolicy Bypass -File .\start.ps1
```

Then open `http://127.0.0.1:8000`. Press **Ctrl+C** in the PowerShell window to stop the local server. Alternatively, with Python installed, run `python -m http.server 8000`. The first load needs an internet connection to fetch React, Three.js, React Three Fiber, and the display fonts from their CDNs.

## Controls

- **W A S D** — move; **Shift** — sprint; **Space** — jump
- **Mouse** — look around; click the game to capture the mouse; **Esc** releases it
- **Left click** — Scout sword strike / Titan smash; **right click** — Scout grapple / Titan ground rush
- **F** — character signature move; **Ctrl** or **X** — dodge
- On a phone or tablet, use the left side to move and the on-screen action buttons; drag the right side to aim.
- In character selection, switch between Scout Amazing Trio and Titan Terrible Trio, drag the preview to rotate it, and choose from the fixed names: Mikasa, Levi, Eren, Chopped Beast, Chopped Cart, and Chopped Colossal. The six selected faces remain fixed.

Only the six selected, cropped face images in `faces/` are included with the game. Original group photos in `App.images/` are excluded from public hosting. The shared link is unlisted, not access-controlled: anyone with it can play or forward it. Search indexing is discouraged, but this is not a security boundary. The game synthesizes its ambient music and action cues locally in the browser.
