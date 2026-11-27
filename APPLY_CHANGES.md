# KAVACH 2.0 – Applying the Firebase dashboard update

## What changed
- `server/src/index.js`: reads nested `data/ESP32*/Info/Latest` and `Info/Personal`, with fallbacks to legacy `data/latest` and `data/Personal_info`; returns per-device history from `Info/History` (and legacy history fallback).
- `client/src/App.jsx`: replaces the sample personnel roster and generated chart data with records returned by the Firebase snapshot API; safely renders missing sensor values as `—`; shows panic flag separately; removes simulated sensor updates and sample alerts.
- `client/.env.example`: documents the optional API base URL.
- `.gitignore`: excludes local secrets and `node_modules`.

## Apply safely
1. Stop the running frontend and backend terminals (`Ctrl+C`).
2. Make a backup copy of your existing `client` and `server` folders.
3. Extract this ZIP to a NEW folder first and compare the updated files.
4. Copy the updated `client` and `server` folders into your existing project, replacing the same source files.
5. **Do not replace your local `server/.env` or `server/serviceAccountKey.json`.** Keep those existing local secret files unchanged.
6. From the project root run:
   ```bash
   npm install
   npm --prefix client install
   npm --prefix server install
   ```
7. Start the project:
   ```bash
   npm run dev
   ```
   Or use separate terminals with `npm --prefix server run dev` and `npm --prefix client run dev`.
8. Test:
   - `http://localhost:5000/api/health`
   - `http://localhost:5000/api/devices`
   - `http://localhost:5000/api/kavach/snapshot`
   - `http://localhost:5000/api/history/ESP32D01`

## Notes
- The frontend polls the snapshot every five seconds.
- Missing sensor fields display as `—`; a numeric zero is preserved as zero and is not treated as missing.
- The dashboard does not generate simulated sensor values. The trend chart is blank until Firebase history records with recognized sensor fields are returned.
- Device-to-soldier assignment is only as reliable as the profile data stored under that device's `Info/Personal` node.
- The browser-location map is still the operator's current browser location, not yet a soldier-tracking map. Soldier GPS map markers are a separate next integration step.
- This is a development prototype, not a certified medical or military safety system. Do not use readings or alerts for diagnosis or operational decisions without validated hardware, thresholds, authentication, authorization, and security review.
