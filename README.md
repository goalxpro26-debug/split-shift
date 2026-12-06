# Split Shift

An original night-shift dress-up game for GameDistribution
(HTML5), built with Defold 1.14.0. Game 20 of the GD factory queue.
Landscape 1136x640. Category: Dress-up.

## The game

Night shift at a small Highland airport. You are the dresser. You
dress the TOP half of every outfit (hat, top, bag) from the rail,
while your co-worker Morag dresses the BOTTOM half (bottoms, shoes)
by her own taste, and her picks often clash with the client's brief.

- **The split**: every outfit is half yours, half Morag's. Her picks
  are tagged MORAG on the model. Her mood rotates per level (BRIGHT /
  WARM / FORMAL / LIGHT): she picks the brightest, warmest, most
  formal, or least warm garment in each of her slots.
- **Scoring**: every client has a brief (warm / bright / formal,
  each 0-3) and every garment has the same three values. A garment
  scores 5 minus how far it sits from the brief, 0 to 5.
- **Flight rule**: the split-flap departure board changes every
  level (NO BRIGHT, FORMAL ONLY, WARM ONLY, NO FORMAL, LIGHT ONLY).
  A garment that breaks the rule scores 0 and shows a red X.
- **SWAP tokens**: tap one of Morag's garments, then tap a rail
  garment in the same slot to replace it. Each fix costs 1 SWAP:
  2 per level on flights 1-6, 1 per level on flights 7-12. With 0
  swaps her picks are locked. Every unused swap is +25 STYLE points
  at DELIVER.
- **Win**: tap DELIVER with an outfit total at or above the level
  threshold (14, rising to 17) out of 25. **Lose**: deliver below
  the threshold and the client boards unhappy.
- **12 flights** to real Highland and island places (Stornoway,
  Kirkwall, Sumburgh, Benbecula, Islay, Barra, Tiree, Campbeltown,
  Wick, Oban, Inverness, Edinburgh), each with its own client,
  brief, rule and mood. Missions rotate: a score target, winning
  with 0 swaps ("trust Morag"), or a balanced look with every slot
  3 or more. Stars by outfit total. Progress saved.
- **Endless mode**: clients keep coming, 3 failed deliveries end
  the run.
- **Controls**: mouse or touch; Enter to DELIVER, P pause, M mute.
  Hidden verification aids: quick-tap **A** to toggle an auto-play
  bot (greedy best garment per own slot, swaps Morag's worst pick
  when a better rail garment exists, delivers at threshold);
  **U** on the title screen unlocks all levels.
- **Audio**: 9 synthesized SFX + 2 music loops, all generated
  locally by `tools/synth_audio.py` (numpy, no AI audio, no
  downloads).
- **Art**: all sprites drawn in code by `tools/make_art.py` (PIL, no
  AI images, no copied assets). Night airport: deep blue sky, rain
  on the window, runway lights, warm terminal floor, split-flap
  amber-on-black departure board, 20 distinct garments.
- **Animations**: button squash, mission banner slide-in, garment
  pop on pick, Morag grumble shake on swap, deliver confetti, star
  pop-in on the win panel.

## Build

```sh
export JAVA_TOOL_OPTIONS="-Djava.net.preferIPv4Stack=true -Djavax.net.ssl.trustStore=$HOME/workspace/tools/egress-truststore.jks -Djavax.net.ssl.trustStorePassword=changeit"
~/workspace/defold/run-bob.sh --build-server http://127.0.0.1:8080 \
  --platform wasm-web --variant release --archive \
  --bundle-output dist/html5 resolve build bundle
```

## Verify

```sh
# serve the bundle on 8909, then:
node verify/verify.js file://$PWD/verify/redirect.html
node verify/sweep_levels.js
```

See `docs/gamedistribution.md` for the SDK notes and verification
results, and `docs/gd-listing.md` for the portal listing copy.
