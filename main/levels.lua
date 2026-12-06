-- Split Shift: level definitions for a night-shift dress-up game at a
-- small Highland airport. You dress the TOP half of every outfit
-- (hat, top, bag); your co-worker Morag dresses the BOTTOM half
-- (bottoms, shoes) by her own mood. The team does not get along:
-- her picks often clash with the client's brief, and you have
-- limited SWAP tokens to fix them.
--
-- 5 slots: hat, top, bottoms, shoes, bag. 4 garments per slot.
-- Each garment has warm / bright / formal (each 0-3).
-- Garment score = 5 - |warm-W| - |bright-B| - |formal-F|, clamped
-- 0-5, where (W,B,F) is the client's brief. A garment breaking the
-- flight rule scores 0 and shows a red X.
--
-- Flight rules (one per level, shown on the split-flap board):
--   NO BRIGHT   bright >= 2 breaks
--   FORMAL ONLY formal < 2 breaks
--   WARM ONLY   warm < 2 breaks
--   NO FORMAL   formal >= 2 breaks
--   LIGHT ONLY  warm > 1 breaks
--
-- Morag moods (rotate per level): BRIGHT picks the brightest
-- garment in each of her slots, WARM the warmest, FORMAL the most
-- formal, LIGHT the least warm. Her picks are tagged MORAG.
--
-- SWAP tokens: 2 per level (L1-L6), 1 per level (L7-L12). Tap one
-- of Morag's garments, then tap a rail garment in the same slot to
-- replace it; consumes 1 swap. With 0 swaps her picks are locked.
-- Unused swap = +25 STYLE points at DELIVER.
--
-- DELIVER when total (max 25) >= level threshold (14 at L1 rising
-- to 17 at L12). Below threshold DELIVER = lose (TRY AGAIN).
-- Missions rotate per level: (a) score target, (b) win using 0
-- swaps ("trust Morag"), (c) balanced look (every slot >= 3).
--
-- Level tuning was verified with a Python simulation of the greedy
-- autoplay bot (best-scoring garment per own slot; swap Morag's
-- worst pick when a better rail garment exists and swaps remain;
-- DELIVER when total >= threshold). Every level is winnable by the
-- bot, including the 0-swap missions (L2/L5/L8/L11) and the
-- balanced missions (L3/L6/L9/L12). Two levels needed a mood
-- change to be feasible at all: L8 (WARM ONLY rule + LIGHT mood
-- would make both Morag picks score 0 with no way to fix both)
-- uses WARM mood, and L12 (FORMAL ONLY + LIGHT mood, same trap)
-- uses FORMAL mood.
local M = {}

M.SLOTS = { "hat", "top", "bottoms", "shoes", "bag" }
M.OWN_SLOTS = { "hat", "top", "bag" }
M.MORAG_SLOTS = { "bottoms", "shoes" }
M.SLOT_LABELS = {
  hat = "HAT", top = "TOP", bottoms = "BOTTOMS", shoes = "SHOES",
  bag = "BAG",
}
M.MAX_SCORE = 25
M.SWAP_BONUS = 25 -- STYLE points per unused swap at DELIVER

-- garments[slot][i] = { name, warm, bright, formal }
M.GARMENTS = {
  hat = {
    { name = "Wool Beanie",    warm = 3, bright = 0, formal = 0 },
    { name = "Sun Hat",        warm = 0, bright = 3, formal = 0 },
    { name = "Bowler",         warm = 1, bright = 1, formal = 3 },
    { name = "Night Cap",      warm = 2, bright = 1, formal = 1 },
  },
  top = {
    { name = "Aran Jumper",    warm = 3, bright = 0, formal = 1 },
    { name = "Hi-vis Vest",    warm = 0, bright = 3, formal = 0 },
    { name = "Blazer",         warm = 1, bright = 1, formal = 3 },
    { name = "Linen Shirt",    warm = 1, bright = 2, formal = 1 },
  },
  bottoms = {
    { name = "Wool Skirt",       warm = 3, bright = 0, formal = 2 },
    { name = "Neon Leggings",    warm = 0, bright = 3, formal = 0 },
    { name = "Tailored Trousers", warm = 1, bright = 0, formal = 3 },
    { name = "Shorts",           warm = 0, bright = 2, formal = 0 },
  },
  shoes = {
    { name = "Boots",    warm = 3, bright = 0, formal = 1 },
    { name = "Trainers", warm = 0, bright = 3, formal = 0 },
    { name = "Oxfords",  warm = 1, bright = 0, formal = 3 },
    { name = "Sandals",  warm = 0, bright = 2, formal = 0 },
  },
  bag = {
    { name = "Leather Satchel", warm = 2, bright = 0, formal = 2 },
    { name = "Neon Tote",      warm = 0, bright = 3, formal = 0 },
    { name = "Clutch",         warm = 1, bright = 1, formal = 3 },
    { name = "Canvas Bag",     warm = 1, bright = 1, formal = 1 },
  },
}

M.PLACES = {
  "Stornoway", "Kirkwall", "Sumburgh", "Benbecula",
  "Islay", "Barra", "Tiree", "Campbeltown",
  "Wick", "Oban", "Inverness", "Edinburgh",
}

M.CLIENTS = {
  "Eilidh", "Callum", "Fiona", "Alasdair",
  "Morven", "Hamish", "Isla", "Duncan",
  "Catriona", "Lachlan", "Ailsa", "Fraser",
}

-- One spoken line per client (flowing-script speech bubble).
M.BRIEFS = {
  { w = 1, b = 1, f = 2, line = "I am off to the islands at dawn. Smart but not stiff, nothing bright, please." },
  { w = 1, b = 1, f = 3, line = "A formal do in Kirkwall tonight. I must look the part, head to toe." },
  { w = 2, b = 0, f = 1, line = "Sumburgh in winter. Warm me up, but keep it plain and quiet." },
  { w = 1, b = 2, f = 1, line = "Benbecula for the ceilidh. Bright and cheerful, but nothing too grand." },
  { w = 0, b = 2, f = 1, line = "Islay at first light. Light as air, a splash of colour, nothing heavy." },
  { w = 3, b = 0, f = 2, line = "Barra, and the wind cuts right through you. Warm and proper, please." },
  { w = 1, b = 1, f = 2, line = "Tiree, then a smart dinner. Neat and formal, but not fussy." },
  { w = 3, b = 0, f = 2, line = "Campbeltown in the cold. Warm through and through, and looking respectable." },
  { w = 0, b = 2, f = 0, line = "Wick for the festival. Bright, light, easy. Nothing formal at all." },
  { w = 0, b = 3, f = 0, line = "Oban, and I want to shine. As bright as you can make me, nothing heavy." },
  { w = 1, b = 0, f = 3, line = "Inverness, a proper occasion. Formal, dark and quiet, if you please." },
  { w = 1, b = 0, f = 3, line = "Edinburgh, the big night. Formal to the last stitch, nothing bright." },
}

M.RULES = {
  "NO BRIGHT", "FORMAL ONLY", "WARM ONLY", "NO FORMAL",
  "LIGHT ONLY", "NO BRIGHT", "FORMAL ONLY", "WARM ONLY",
  "NO FORMAL", "LIGHT ONLY", "NO BRIGHT", "FORMAL ONLY",
}

M.MOODS = {
  "BRIGHT", "WARM", "FORMAL", "LIGHT",
  "BRIGHT", "WARM", "FORMAL", "WARM",
  "BRIGHT", "WARM", "FORMAL", "FORMAL",
}

M.MOOD_TEXT = {
  BRIGHT = "Morag fancies BRIGHT today",
  WARM = "Morag fancies WARM today",
  FORMAL = "Morag fancies FORMAL today",
  LIGHT = "Morag fancies LIGHT today",
}

-- Deliver thresholds: 14 at L1 rising to 17 at L12.
M.THRESHOLDS = { 14, 14, 15, 15, 15, 16, 16, 16, 17, 17, 17, 17 }

-- Missions rotate: (a) score target, (b) win using 0 swaps,
-- (c) balanced look (every slot >= 3). Score targets are the
-- simulated bot total minus 2 (L1 16, L4 16, L7 16, L10 18).
M.MISSIONS = {
  { type = "score", target = 16, text = "Score 16 or more" },
  { type = "zeroswap", target = 0, text = "Win using 0 swaps: trust Morag" },
  { type = "balanced", target = 3, text = "Balanced look: every slot 3 or more" },
  { type = "score", target = 16, text = "Score 16 or more" },
  { type = "zeroswap", target = 0, text = "Win using 0 swaps: trust Morag" },
  { type = "balanced", target = 3, text = "Balanced look: every slot 3 or more" },
  { type = "score", target = 16, text = "Score 16 or more" },
  { type = "zeroswap", target = 0, text = "Win using 0 swaps: trust Morag" },
  { type = "balanced", target = 3, text = "Balanced look: every slot 3 or more" },
  { type = "score", target = 18, text = "Score 18 or more" },
  { type = "zeroswap", target = 0, text = "Win using 0 swaps: trust Morag" },
  { type = "balanced", target = 3, text = "Balanced look: every slot 3 or more" },
}

-- Star thresholds by outfit total (0-25, before the swap bonus).
-- Set from the autoplay sweep scores at roughly 55% / 75% / 92%
-- of the bot score for each level (see verify/sweep_results.json).
-- Placeholder values here are replaced after the first sweep run.
-- Simulated bot totals: 18, 16, 19, 18, 16, 20, 18, 20, 21, 20, 22, 22.
M.STARS = {
  { 10, 14, 17 }, { 9, 12, 15 }, { 10, 14, 17 },
  { 10, 14, 17 }, { 9, 12, 15 }, { 11, 15, 18 },
  { 10, 14, 17 }, { 11, 15, 18 }, { 12, 16, 19 },
  { 11, 15, 18 }, { 12, 17, 20 }, { 12, 17, 20 },
}

function M.swaps_for(n)
  if n <= 6 then return 2 else return 1 end
end

-- Does garment g break flight rule r?
function M.rule_breaks(g, r)
  if r == "NO BRIGHT" then return g.bright >= 2 end
  if r == "FORMAL ONLY" then return g.formal < 2 end
  if r == "WARM ONLY" then return g.warm < 2 end
  if r == "NO FORMAL" then return g.formal >= 2 end
  if r == "LIGHT ONLY" then return g.warm > 1 end
  return false
end

-- Garment score 0-5 against brief (w,b,f) under rule r.
function M.garment_score(g, brief, r)
  if M.rule_breaks(g, r) then return 0 end
  local s = 5 - math.abs(g.warm - brief.w) - math.abs(g.bright - brief.b)
    - math.abs(g.formal - brief.f)
  if s < 0 then s = 0 end
  if s > 5 then s = 5 end
  return s
end

-- Morag's pick index (1-4) for a slot under mood: the brightest /
-- warmest / most formal / least warm garment. Ties go to the first.
function M.morag_pick(slot, mood)
  local gs = M.GARMENTS[slot]
  local best, best_v = 1, nil
  for i, g in ipairs(gs) do
    local v
    if mood == "BRIGHT" then v = g.bright
    elseif mood == "WARM" then v = g.warm
    elseif mood == "FORMAL" then v = g.formal
    else v = -g.warm end -- LIGHT: least warm wins
    if best_v == nil or v > best_v then best, best_v = i, v end
  end
  return best
end

function M.level_def(n)
  local brief = M.BRIEFS[n]
  return {
    number = n,
    name = M.PLACES[n],
    client = M.CLIENTS[n],
    brief = { w = brief.w, b = brief.b, f = brief.f },
    brief_line = brief.line,
    rule = M.RULES[n],
    mood = M.MOODS[n],
    threshold = M.THRESHOLDS[n],
    swaps = M.swaps_for(n),
    mission = M.MISSIONS[n],
    stars = M.STARS[n],
  }
end

M.LEVELS = {}
for i = 1, 12 do M.LEVELS[i] = M.level_def(i) end

-- Endless: clients keep coming. Wave k reuses the level template
-- ((k-1) % 12) + 1, so every wave is a proven-feasible outfit
-- (brief, rule, mood and threshold all come from a tuned level).
-- The threshold stays 14 in endless; 3 failed deliveries end
-- the run.
function M.endless_def(wave)
  local t = M.level_def(((wave - 1) % 12) + 1)
  t.number = wave
  t.threshold = 14
  t.swaps = 2
  t.endless = true
  return t
end

return M
