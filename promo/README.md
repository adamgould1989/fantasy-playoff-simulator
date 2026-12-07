# Promo video

`whos-in-promo.mp4` is an 86-second vertical (1080×1920) teaser for the site, with an original synthesised soundtrack.

To change it and record again:

1. `node promo/server.mjs`
2. Open http://127.0.0.1:5310 in Chrome and wait for "Ready." (the music renders first, about two minutes).
3. Click **Record video**. The finished file is saved over `promo/whos-in-promo.mp4`.

The storyboard (captions, timings, which screenshot) is `FEATURES` in `index.html`; the score is `scheduleSong`. Screens in `shots/` are from the live site replaying ShivaNout Redraft 2025, week 14.
