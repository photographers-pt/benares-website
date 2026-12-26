# /surprise: rules for Claude

How it works and how to add clips: `README.md` in this folder. Reasons behind these rules: search `notes/history/surprise.md`.

- One self-contained file, `public/surprise/index.html`. The app must not boot on load: the lock script calls `window.startCuttingRoom` after unlock.
- The password is checked only in `src/worker.js`. A new protected path must be added there and in `run_worker_first` in `wrangler.jsonc`.
- Never write the SwissTransfer URL in `index.html`: the Worker sends it after unlock. When it expires, set the new one as the Cloudflare secret `SURPRISE_DOWNLOAD_URL`.
- Keep the two players separate: `#vPrev` previews clips, `#vA`/`#vB` play the timeline. The timeline starts blank.
- Export joins clips without re-encoding, so every clip must come from `compress.sh` with its exact settings. Trims are whole seconds, or the clip's own end; anything finer would force a re-encode.
- Never commit camera originals.
- Admins logged in at `/conta/` open it without the password (`isAdmin` in `src/club.js`). The password stays for everyone else.
- Test with `npx wrangler dev`, not a static server: unlock, clip preview, Play all, drag, trim, timeline playback and export, at desktop and phone widths. Headless Chromium can't play H.264: use WebM stand-ins.
