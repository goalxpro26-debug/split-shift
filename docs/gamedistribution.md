# Split Shift - GameDistribution (HTML5) notes

## Status
- SDK: gd-defold (https://github.com/GameDistribution/gd-defold, main
  branch), vendored locally under `gamedistribution/` (upstream folder,
  verbatim, copied from the little-tab project) with
  `[library] include_dirs = gamedistribution` in `game.project`. The URL
  dependency line was removed: bob cannot fetch the zip through the
  egress proxy.
- `[gamedistribution] game_id = PLACEHOLDER` - the parent fills the
  real HEX Game ID from the portal Upload tab before upload. The
  bundle's index.html already carries `GD_OPTIONS` (verified present in
  `dist/html5/Split Shift/`).
- Game: original night-shift dress-up game, Defold 1.14.0.
  **12 flights** with missions (score target, win using 0 swaps,
  balanced look with every slot 3+) and 1-3 stars per flight by outfit
  total, progress saved; plus an endless mode (clients keep coming,
  3 failed deliveries end the run). You dress the top half of every
  outfit (hat, top, bag) from the rail; your co-worker Morag dresses
  the bottom half (bottoms, shoes) by her mood (BRIGHT / WARM /
  FORMAL / LIGHT, rotating per level). Her picks are tagged MORAG.
  Garments score 0-5 against the client's brief (warm / bright /
  formal, each 0-3); the flight rule on the split-flap departure
  board (NO BRIGHT, FORMAL ONLY, WARM ONLY, NO FORMAL, LIGHT ONLY)
  makes a breaking garment score 0. SWAP tokens (2 per level on
  flights 1-6, 1 per level on flights 7-12) let you replace one of
  Morag's picks; with 0 swaps her picks are locked. Every unused
  swap is +25 STYLE points at DELIVER. Win a flight by delivering an
  outfit at or above the level threshold (14, rising to 17) out of
  25; below it the client boards unhappy. Controls: mouse or touch,
  Enter to DELIVER, P pause, M mute. Hidden verification aids:
  press **A** (quick tap) to toggle an auto-play bot (greedy best
  garment per own slot, swaps Morag's worst pick when a better rail
  garment exists, delivers at threshold, never swaps on a 0-swap
  mission); press **U** on the title screen to unlock all levels
  (QA aid, not a player feature).
- Audio: 9 synthesized SFX (incl. a swap swish and Morag's grumble)
  + 2 music loops, all generated locally by `tools/synth_audio.py`
  (numpy, no AI audio, no downloads). Art: all sprites drawn in code
  by `tools/make_art.py` (PIL, no AI images, no copied assets).
  Night airport: deep blue sky, rain on the window, runway lights,
  warm terminal floor, split-flap amber-on-black departure board,
  20 distinct garments across 5 slots.

## Ads
- **Animations**: button squash, mission banner slide-in, garment
  pop on pick, Morag grumble shake on swap, deliver confetti, star
  pop-in on the win panel.

## Antialgorithm rationale

Seed roll: dress-up, a night shift, a co-worker who dresses half
the outfit, a departure board. The default pick was a calm dress-up
where you pick pretty clothes and the client always loves them. The
move kept the dressing and dropped the calm: the outfit is SPLIT
between two people who do not get along, so half of every look is
chosen against you by Morag's mood, and your only tool is a few
SWAP tokens. The departure board became a real rule, not decoration:
every flight bans or demands something, so a garment can score a
flat 0. The tension is the game: match the brief, fight Morag's
taste, and spend your swaps where they matter most.

## GameDistribution SDK

- Extension vendored locally under `gamedistribution/` (bob cannot
  fetch the zip through the egress proxy) + `[library] include_dirs =
  gamedistribution` in `game.project`.
- `game.project` has `[gamedistribution] game_id = PLACEHOLDER` - the
  parent fills the real HEX Game ID from the portal Upload tab before
  upload.
- Ads only on user input: pre-roll interstitial on the first Play tap,
  interstitial when the player taps Next on a level-complete screen.
- `SDK_GAME_PAUSE` pauses the game + mutes audio; `SDK_GAME_START` /
  `CONTENT_RESUME_REQUESTED` resumes + unmutes; `SDK_ERROR` / `AD_ERROR`
  / `AD_SDK_CANCELED` also resume if ad-paused (ad-error resume fix).
  `show_play` resets `user_paused` (stale-pause fix). All `gdsdk` calls
  are guarded (`if gdsdk then pcall(...) end`) so the game runs fine
  with no SDK / no network.

## Verification results (Dec 6, 2026)
- `verify/verify.js`: 48/48 checks passed on the shipped build
  (see `verify/results.json`). SDK 4/4 (gdsdk object, GD_OPTIONS
  PLACEHOLDER, GD_DEFOLD.onEvent, SDK_READY); Morag auto-picks shown
  and tagged, own-slot pick changes model + score, rule-breaker
  scores 0, swap consumes a token and replaces her pick, 0-swap lock,
  DELIVER below threshold loses + TRY AGAIN, autoplay wins L1/L5,
  NEXT LEVEL, MENU to title, lose path on L12, pause/resume incl.
  endless, mute, endless ends after 3 failed deliveries + NEW RUN,
  no page/console errors beyond favicon 404s and known GD ad-network
  noise incl. the IMA [object Object] URL noise.
- `verify/sweep_levels.js`: 12/12 levels won by autoplay on the
  shipped build (exit 0). All missions complete, 3 stars everywhere.
  Bot totals (outfit / 25 vs threshold) from
  `verify/sweep_results.json`: L1 18 vs 14, L2 16 vs 14, L3 19 vs 15,
  L4 18 vs 15, L5 16 vs 15, L6 20 vs 16, L7 18 vs 16, L8 20 vs 16,
  L9 21 vs 17, L10 20 vs 17, L11 22 vs 17, L12 22 vs 17. Swaps used:
  L1 2, L2 0, L3 2, L4 2, L5 0, L6 0, L7 0, L8 0, L9 1, L10 1,
  L11 0, L12 0. Style totals (outfit + 25 per unused swap): 18, 66,
  19, 18, 66, 70, 43, 45, 21, 20, 47, 47.

  Star thresholds in `main/levels.lua` are ~55/75/92% of the first
  sweep's bot scores. Thresholds were left unchanged: the bot beats
  every threshold with margin, so a good outfit wins and a careless
  one falls short.

## Verification notes (Dec 6, 2026)
- Headless SwiftShader runs the engine at ~1 FPS. The autoplay bot
  does one action per engine frame, so a dress-up level (a handful
  of picks, swaps and a deliver) finishes in seconds real.
- Level tuning was verified twice: first with a Python simulation of
  the greedy bot (all 12 levels winnable, including the 0-swap
  missions L2/L5/L8/L11 and the balanced missions L3/L6/L9/L12),
  then live with the sweep. Two levels needed a mood change to be
  feasible at all: L8 (WARM ONLY rule + LIGHT mood would make both
  Morag picks score 0 with no way to fix both) uses WARM mood, and
  L12 (FORMAL ONLY + LIGHT mood, same trap) uses FORMAL mood.
  See the tuning note at the top of `main/levels.lua`.
- Disk quota (EDQUOT) hit once during verification: screenshot writes
  failed with error -122. Freed regenerable caches and re-ran; the
  harness can also run from /tmp if the quota bites again.
