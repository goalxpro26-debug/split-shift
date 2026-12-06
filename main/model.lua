-- Split Shift: pure game model. No GUI, no Defold APIs - the GUI
-- and the autoplay bot both drive through this module.
--
-- Night shift at a small Highland airport. You are the dresser;
-- your co-worker Morag dresses the BOTTOM half of every outfit
-- (bottoms, shoes) by her own mood, and you dress the top half
-- (hat, top, bag) from the rail. Her picks are marked MORAG.
--
-- State: picks[slot] = garment index 1-4. Own slots start empty
-- (index 0 = nothing worn yet, scores 0); Morag's slots start with
-- her mood pick. Tap a rail garment in an own slot to wear it.
-- Tap one of Morag's garments to arm a swap, then tap a rail
-- garment in the same slot to replace it; consumes 1 swap. With
-- 0 swaps her picks are locked.
--
-- DELIVER ends the level: total (max 25) >= threshold wins,
-- below loses. Unused swaps add +25 STYLE points each to the
-- delivered score (shown on the win panel). Stars are computed
-- from the outfit total (0-25), before the swap bonus.
-- Missions: score target / win using 0 swaps / balanced look
-- (every slot >= 3).
local levels = require("main.levels")

local M = {}

M.SLOTS = levels.SLOTS
M.OWN_SLOTS = levels.OWN_SLOTS
M.MORAG_SLOTS = levels.MORAG_SLOTS

function M.new(def)
  local s = {
    def = def,
    endless = def.endless or false,
    picks = {},
    is_morag = {}, -- picks[slot] came from Morag (true) or you
    swaps = def.swaps or 2,
    swaps_used = 0,
    armed_slot = nil, -- Morag slot armed for a swap
    over = false,
    won = false,
    reason = nil,
    mission_ok = false,
    stars = 0,
    total = 0,       -- outfit total 0-25
    style = 0,       -- delivered STYLE points (total + swap bonus)
    events = {},
    time = 0,
  }
  for _, slot in ipairs(levels.SLOTS) do
    s.picks[slot] = 0
    s.is_morag[slot] = false
  end
  -- Morag auto-picks her slots at level start.
  for _, slot in ipairs(levels.MORAG_SLOTS) do
    s.picks[slot] = levels.morag_pick(slot, def.mood)
    s.is_morag[slot] = true
  end
  -- Your slots start with a plain default so the model is never
  -- bare: the first garment of each own slot. It scores whatever
  -- it scores; the player (or bot) improves it from the rail.
  for _, slot in ipairs(levels.OWN_SLOTS) do
    s.picks[slot] = 1
    s.is_morag[slot] = false
  end
  M.recompute(s)
  return s
end

-- Score of one slot's current garment (0 if nothing worn).
function M.slot_score(s, slot)
  local idx = s.picks[slot] or 0
  if idx < 1 then return 0 end
  local g = levels.GARMENTS[slot][idx]
  return levels.garment_score(g, s.def.brief, s.def.rule)
end

function M.recompute(s)
  local t = 0
  for _, slot in ipairs(levels.SLOTS) do
    t = t + M.slot_score(s, slot)
  end
  s.total = t
  s.style = t + (s.swaps - s.swaps_used) * levels.SWAP_BONUS
end

-- Is this slot one of yours (free to pick from the rail)?
function M.is_own_slot(slot)
  for _, o in ipairs(levels.OWN_SLOTS) do
    if o == slot then return true end
  end
  return false
end

function M.is_morag_slot(slot)
  for _, o in ipairs(levels.MORAG_SLOTS) do
    if o == slot then return true end
  end
  return false
end

-- Wear rail garment idx in an own slot. Returns true if changed.
function M.pick_own(s, slot, idx)
  if s.over then return false end
  if not M.is_own_slot(slot) then return false end
  if idx < 1 or idx > 4 then return false end
  if s.picks[slot] == idx then return false end
  s.picks[slot] = idx
  s.is_morag[slot] = false
  s.armed_slot = nil
  M.recompute(s)
  s.events[#s.events + 1] = "pick"
  return true
end

-- Arm a swap on one of Morag's garments. Returns "armed",
-- "locked" (0 swaps left) or nil (not a Morag garment).
function M.arm_swap(s, slot)
  if s.over then return nil end
  if not M.is_morag_slot(slot) then return nil end
  if not s.is_morag[slot] then return nil end
  if s.swaps - s.swaps_used <= 0 then
    s.events[#s.events + 1] = "locked"
    return "locked"
  end
  if s.armed_slot == slot then
    s.armed_slot = nil
    return "disarmed"
  end
  s.armed_slot = slot
  s.events[#s.events + 1] = "arm"
  return "armed"
end

-- Replace Morag's garment in the armed slot with rail garment idx.
-- Consumes 1 swap. Returns true if swapped.
function M.swap_pick(s, slot, idx)
  if s.over then return false end
  if s.armed_slot ~= slot then return false end
  if not M.is_morag_slot(slot) then return false end
  if not s.is_morag[slot] then return false end
  if s.swaps - s.swaps_used <= 0 then
    s.events[#s.events + 1] = "locked"
    return false
  end
  if idx < 1 or idx > 4 then return false end
  if s.picks[slot] == idx then return false end
  s.picks[slot] = idx
  s.is_morag[slot] = false
  s.swaps_used = s.swaps_used + 1
  s.armed_slot = nil
  M.recompute(s)
  s.events[#s.events + 1] = "swap"
  return true
end

-- Best rail garment index for a slot under the current brief/rule.
-- Ties go to the first (lowest index).
function M.best_for_slot(s, slot)
  local best, best_sc = 1, -1
  for i, g in ipairs(levels.GARMENTS[slot]) do
    local sc = levels.garment_score(g, s.def.brief, s.def.rule)
    if sc > best_sc then best, best_sc = i, sc end
  end
  return best, best_sc
end

local function mission_met(s)
  local m = s.def.mission
  if not m then return true end
  if m.type == "score" then return s.total >= (m.target or 0) end
  if m.type == "zeroswap" then return s.swaps_used == 0 end
  if m.type == "balanced" then
    for _, slot in ipairs(levels.SLOTS) do
      if M.slot_score(s, slot) < 3 then return false end
    end
    return true
  end
  return true
end

function M.stars_for(s)
  local th = s.def.stars or { 0, 0, 0 }
  if (th[3] or 0) > 0 and s.total >= th[3] then return 3 end
  if (th[2] or 0) > 0 and s.total >= th[2] then return 2 end
  return 1
end

-- DELIVER: end the level. Win = total >= threshold.
function M.deliver(s)
  if s.over then return false end
  s.over = true
  if s.total >= s.def.threshold then
    s.won = true
    s.mission_ok = mission_met(s)
    s.stars = M.stars_for(s)
    s.events[#s.events + 1] = "deliver_win"
  else
    s.won = false
    s.reason = "Only " .. s.total .. " of " .. s.def.threshold
      .. " style. The client boards unhappy."
    s.events[#s.events + 1] = "deliver_lose"
  end
  return true
end

function M.update(s, dt)
  if s.over then return end
  s.time = (s.time or 0) + dt
end

-- Autoplay bot (verification aid): one action per call.
-- Greedy: best-scoring garment per own slot; swap Morag's worst
-- pick when a better rail garment exists and swaps remain (never
-- on a zeroswap mission); DELIVER when total >= threshold.
-- Returns "pick", "swap", "deliver" or nil.
function M.bot_act(s)
  if s.over then return nil end
  -- 1. Own slots: wear the best garment in each.
  for _, slot in ipairs(levels.OWN_SLOTS) do
    local best, best_sc = M.best_for_slot(s, slot)
    if s.picks[slot] ~= best then
      -- Only switch if it actually improves the score.
      if best_sc > M.slot_score(s, slot) then
        M.pick_own(s, slot, best)
        return "pick"
      end
    end
  end
  -- 2. Morag's slots: swap her worst pick for a better one,
  -- unless the mission is "trust Morag" (0 swaps).
  local mission = s.def.mission
  if not (mission and mission.type == "zeroswap") then
    local worst_slot, worst_gain, worst_best = nil, 0, nil
    for _, slot in ipairs(levels.MORAG_SLOTS) do
      if s.is_morag[slot] then
        local best, best_sc = M.best_for_slot(s, slot)
        local gain = best_sc - M.slot_score(s, slot)
        if gain > worst_gain then
          worst_slot, worst_gain, worst_best = slot, gain, best
        end
      end
    end
    if worst_slot and s.swaps - s.swaps_used > 0 then
      s.armed_slot = worst_slot
      M.swap_pick(s, worst_slot, worst_best)
      return "swap"
    end
  end
  -- 3. Deliver when the outfit clears the threshold.
  if s.total >= s.def.threshold then
    M.deliver(s)
    return "deliver"
  end
  -- Stuck below threshold with nothing left to improve: deliver
  -- anyway so the run ends (a loss) instead of hanging.
  M.deliver(s)
  return "deliver"
end

return M
