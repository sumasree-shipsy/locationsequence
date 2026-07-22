// FILE: src/utils/layout_pr01.js
// PR01-specific layout — completely separate from SH01 (layout.js).
//
// Rack placement: even racks → LEFT, odd racks → RIGHT.
// bayIdx = Math.floor((rackId - 1) / 2)  — pair-based, not array-position.
// This ensures rack 003 (right) and rack 004 (left) always share the same
// bayIdx and align on the same X column even when racks are missing.
//
// Three visual sections per row (separated by TRUCK_GAP):
//   Green (large zone) → Blue zone → Red (small zone)
//
// All sections are globally aligned: every aisle's green/blue/red section
// starts at the same X line. Missing bays (gaps + end padding) are filled
// with isFiller=true placeholder locs so the physical space is preserved.

import {
  BAY_W, BIN_W, POS_H, POS_D, LEVEL_H, SHELF_T,
  RACK_D, CORRIDOR_SPACING,
} from './layout';

export const TRUCK_GAP = 3.5;

// SECTION_BREAK / BLUE_BREAK are in pair-based bayIdx units.
// Values were derived by finding the first red/blue rack (array position)
// then converting its ID to pair-based bayIdx = floor((id-1)/2).
export const SECTION_BREAK = {
  '001': { left: Infinity, right: 23 },
  '002': { left: 23,       right: 23 },
  '003': { left: 23,       right: 23 },
  '004': { left: 24,       right: 25 },
  '005': { left: 25,       right: 25 },
  '006': { left: 24,       right: 25 },
};

export const BLUE_BREAK = {
  '001': { left: Infinity, right: 10 },
  '002': { left: 10,       right: 10 },
  '003': { left: 10,       right: 10 },
  '004': { left: 11,       right: 12 },
  '005': { left: 12,       right: 12 },
  '006': { left: 11,       right: 12 },
};

// pair-based bayIdx: rack 001→0, 002→0, 003→1, 004→1, …
const rackBayIdx = (rackId) => Math.floor((parseInt(rackId, 10) - 1) / 2);

export function buildFlatLocationsPR01(zoneData) {
  const result = [];
  const aisles = zoneData.aisles || [];

  // ── Pre-compute global section widths for visual alignment ────────
  let globalGreenBays = 0;
  let globalBlueBays  = 0;
  let globalRedBays   = 0;

  aisles.forEach((aisle) => {
    const all   = [...(aisle.racks || [])].sort((a, b) => a.id.localeCompare(b.id, undefined, { numeric: true }));
    const left  = all.filter((r) => parseInt(r.id, 10) % 2 === 0);
    const right = all.filter((r) => parseInt(r.id, 10) % 2 !== 0);
    const brk   = SECTION_BREAK[aisle.id] || {};
    const bbrk  = BLUE_BREAK[aisle.id]   || {};

    [
      [left,  brk.left,  bbrk.left ],
      [right, brk.right, bbrk.right],
    ].forEach(([racks, breakAt, blueBreakAt]) => {
      if (!racks.length) return;
      const maxBI = Math.max(...racks.map((r) => rackBayIdx(r.id)));
      const bAt   = isFinite(breakAt)     ? breakAt     : maxBI + 1;
      const bbAt  = isFinite(blueBreakAt) ? blueBreakAt : bAt;
      if (bbAt < bAt) {
        globalGreenBays = Math.max(globalGreenBays, bbAt);
        globalBlueBays  = Math.max(globalBlueBays,  bAt - bbAt);
      }
      if (isFinite(breakAt)) {
        globalRedBays = Math.max(globalRedBays, Math.max(0, maxBI + 1 - breakAt));
      }
    });
  });

  // Helper: world X for a location given its bayIdx + section context
  const worldXOf = (bayIdx, blueBreakAt, breakAt, posNum) => {
    const pos    = (posNum - 1) * BIN_W + BIN_W / 2;
    const isBlue = bayIdx >= blueBreakAt && bayIdx < breakAt;
    const isRed  = bayIdx >= breakAt;
    if (isRed)  return (globalGreenBays + globalBlueBays + (bayIdx - breakAt)) * BAY_W + 2 * TRUCK_GAP + pos;
    if (isBlue) return (globalGreenBays + (bayIdx - blueBreakAt))              * BAY_W +     TRUCK_GAP + pos;
    return bayIdx * BAY_W + pos;
  };

  // ── First pass: actual locations ──────────────────────────────────
  aisles.forEach((aisle, aisleIdx) => {
    const all       = [...(aisle.racks || [])].sort((a, b) => a.id.localeCompare(b.id, undefined, { numeric: true }));
    const leftRacks  = all.filter((r) => parseInt(r.id, 10) % 2 === 0);
    const rightRacks = all.filter((r) => parseInt(r.id, 10) % 2 !== 0);

    const leftZ  = aisleIdx * CORRIDOR_SPACING + RACK_D - POS_D / 2;
    const rightZ = (aisleIdx + 1) * CORRIDOR_SPACING + POS_D / 2;

    const processRacks = (racks, isLeft) => {
      const brk         = SECTION_BREAK[aisle.id] || {};
      const bbrk        = BLUE_BREAK[aisle.id]   || {};
      const breakAt     = isLeft ? (brk.left  ?? Infinity) : (brk.right  ?? Infinity);
      const blueBreakAt = isLeft ? (bbrk.left ?? Infinity) : (bbrk.right ?? Infinity);
      const worldZ      = isLeft ? leftZ : rightZ;

      racks.forEach((rack) => {
        const bayIdx       = rackBayIdx(rack.id);
        const isBlue       = bayIdx >= blueBreakAt && bayIdx < breakAt;
        const isRed        = bayIdx >= breakAt;
        const sortedLevels = [...(rack.levels || [])].sort((a, b) => a.id.localeCompare(b.id, undefined, { numeric: true }));

        sortedLevels.forEach((level, levelIdx) => {
          const levelNumForY = parseInt(level.id, 10) || (levelIdx + 1);
          (level.locs || []).forEach((loc) => {
            const posNum = parseInt(loc.pos, 10) || 1;
            result.push({
              id:          loc.id,
              zoneId:      loc.zone || zoneData.id,
              aisleId:     aisle.id,
              rackId:      rack.id,
              levelId:     level.id,
              pos:         loc.pos,
              locType:     loc.locType,
              alias:       loc.alias,
              putSubzone:  loc.putSubzone,
              putSeq:      loc.putSeq,
              getSeq:      loc.getSeq,
              aisleIdx,
              rackIdx:     bayIdx,
              levelIdx,
              levelNumForY,
              isLeft,
              bayIdx,
              isSmallZone: isRed,
              isBlueZone:  isBlue,
              isFiller:    false,
              worldPos:    [worldXOf(bayIdx, blueBreakAt, breakAt, posNum), (levelNumForY - 1) * LEVEL_H + SHELF_T + POS_H / 2, worldZ],
            });
          });
        });
      });
    };

    processRacks(leftRacks,  true);
    processRacks(rightRacks, false);
  });

  // ── Second pass: filler locations ────────────────────────────────
  // Fills every bay that is absent (holes in the middle AND end padding
  // for global alignment). One filler per missing bayIdx per level.
  aisles.forEach((aisle, aisleIdx) => {
    const leftZ  = aisleIdx * CORRIDOR_SPACING + RACK_D - POS_D / 2;
    const rightZ = (aisleIdx + 1) * CORRIDOR_SPACING + POS_D / 2;

    const addFillers = (isLeft) => {
      const brk         = SECTION_BREAK[aisle.id] || {};
      const bbrk        = BLUE_BREAK[aisle.id]   || {};
      const breakAt     = isLeft ? (brk.left  ?? Infinity) : (brk.right  ?? Infinity);
      const blueBreakAt = isLeft ? (bbrk.left ?? Infinity) : (bbrk.right ?? Infinity);
      const worldZ      = isLeft ? leftZ : rightZ;

      const sideLocs  = result.filter((l) => l.aisleIdx === aisleIdx && l.isLeft === isLeft && !l.isFiller);
      const maxLvl    = sideLocs.length ? Math.max(...sideLocs.map((l) => l.levelNumForY)) : 0;
      if (maxLvl === 0) return;

      const levels     = Array.from({ length: maxLvl }, (_, i) => i + 1);
      const actualBays = new Set(sideLocs.map((l) => l.bayIdx));
      const hasBlueSec = isFinite(blueBreakAt) && isFinite(breakAt) && blueBreakAt < breakAt;

      const pushFiller = (bayIdx, isBlue, isRed) => {
        if (actualBays.has(bayIdx)) return; // real rack present — skip
        levels.forEach((lvNum) => {
          let worldX;
          if (isRed)       worldX = (globalGreenBays + globalBlueBays + (bayIdx - breakAt))  * BAY_W + 2 * TRUCK_GAP + BIN_W / 2;
          else if (isBlue) worldX = (globalGreenBays + (bayIdx - blueBreakAt))               * BAY_W +     TRUCK_GAP + BIN_W / 2;
          else             worldX =  bayIdx * BAY_W + BIN_W / 2;
          result.push({
            id:           `filler-${aisle.id}-${isLeft ? 'L' : 'R'}-${isRed ? 'R' : isBlue ? 'B' : 'G'}-${bayIdx}-${lvNum}`,
            zoneId:       zoneData.id,
            aisleId:      aisle.id,
            aisleIdx,
            isLeft,
            levelNumForY: lvNum,
            levelIdx:     lvNum - 1,
            isSmallZone:  isRed,
            isBlueZone:   isBlue,
            isFiller:     true,
            worldPos:     [worldX, (lvNum - 1) * LEVEL_H + SHELF_T + POS_H / 2, worldZ],
          });
        });
      };

      if (hasBlueSec) {
        // Green section: fill all bay positions 0 … globalGreenBays-1
        for (let i = 0; i < globalGreenBays; i++) pushFiller(i, false, false);
        // Blue section: fill all positions blueBreakAt … blueBreakAt+globalBlueBays-1
        for (let i = blueBreakAt; i < blueBreakAt + globalBlueBays; i++) pushFiller(i, true, false);
      }

      // Red section: fill all positions breakAt … breakAt+globalRedBays-1
      if (isFinite(breakAt) && globalRedBays > 0) {
        for (let i = breakAt; i < breakAt + globalRedBays; i++) pushFiller(i, false, true);
      }
    };

    addFillers(true);
    addFillers(false);
  });

  // ── Third pass: pick sequences ────────────────────────────────────
  const aisleIdxs = [...new Set(result.map((l) => l.aisleIdx))].sort((a, b) => a - b);
  const ZONE_OFFSET = { PP01: 1, PR01: 5, DP01: 2 };

  function assignPairedSeq(partLocs, allAisleLocs, goForward, seq, aisleNum, partBase) {
    const realLocs = partLocs.filter((l) => !l.isFiller);
    if (!realLocs.length) return seq;

    const AA      = String(aisleNum);
    const allLvls = [...new Set(allAisleLocs.filter((l) => !l.isFiller).map((l) => l.levelIdx))].sort((a, b) => a - b);

    // Include ALL bays (real + filler) so rackOrder advances past empty positions,
    // keeping the RR number of every location stable regardless of which neighbors
    // are absent.
    const allBays  = [...new Set(partLocs.map((l) => l.bayIdx))].sort((a, b) => a - b);
    const bayOrder = goForward ? allBays : [...allBays].reverse();
    let rackOrder  = 0;

    for (const bay of bayOrder) {
      const leftBay  = realLocs.filter((l) =>  l.isLeft && l.bayIdx === bay);
      const rightBay = realLocs.filter((l) => !l.isLeft && l.bayIdx === bay);

      // Advance rackOrder for every slot that exists (real OR filler),
      // so RR numbers are positionally stable.
      const hasLeftSlot  = partLocs.some((l) =>  l.isLeft && l.bayIdx === bay);
      const hasRightSlot = partLocs.some((l) => !l.isLeft && l.bayIdx === bay);
      const leftRR  = hasLeftSlot  ? ++rackOrder : null;
      const rightRR = hasRightSlot ? ++rackOrder : null;

      for (let pi = 0; pi < allLvls.length; pi += 2) {
        const pair = allLvls.slice(pi, pi + 2);
        for (const lvl of pair) {
          const locs = leftBay.filter((l) => l.levelIdx === lvl);
          if (locs.length && leftRR !== null) {
            seq++;
            const RR = String(leftRR).padStart(2, '0');
            locs.forEach((l) => {
              l.pickSeq  = seq;
              const zp   = partBase + (ZONE_OFFSET[l.zoneId] ?? 1);
              const LL   = String(l.levelNumForY).padStart(2, '0');
              l.pickCode = `${zp}${AA}${RR}${LL}`;
            });
          }
        }
        for (const lvl of pair) {
          const locs = rightBay.filter((l) => l.levelIdx === lvl);
          if (locs.length && rightRR !== null) {
            seq++;
            const RR = String(rightRR).padStart(2, '0');
            locs.forEach((l) => {
              l.pickSeq  = seq;
              const zp   = partBase + (ZONE_OFFSET[l.zoneId] ?? 1);
              const LL   = String(l.levelNumForY).padStart(2, '0');
              l.pickCode = `${zp}${AA}${RR}${LL}`;
            });
          }
        }
      }
    }
    return seq;
  }

  // Green zone-specific prefixes: DP01→91, PP01→91, PR01→95
  const GREEN_ZP = { DP01: 91, PP01: 91, PR01: 95 };

  function assignGreenSeq(partLocs, goForward, seq, aisleNum) {
    const realLocs = partLocs.filter((l) => !l.isFiller);
    if (!realLocs.length) return seq;

    const AA      = String(aisleNum);
    const allBays = [...new Set(partLocs.map((l) => l.bayIdx))].sort((a, b) => a - b);
    const bayOrder = goForward ? allBays : [...allBays].reverse();

    let rackOrder = 0;
    const slotRR  = new Map();
    for (const bay of bayOrder) {
      if (partLocs.some((l) =>  l.isLeft && l.bayIdx === bay)) slotRR.set(`L${bay}`, ++rackOrder);
      if (partLocs.some((l) => !l.isLeft && l.bayIdx === bay)) slotRR.set(`R${bay}`, ++rackOrder);
    }

    const allLvls = [...new Set(realLocs.map((l) => l.levelIdx))].sort((a, b) => a - b);
    const lvl1    = allLvls[0];
    const lvlRest = allLvls.slice(1);

    const assign = (locs, RR) => {
      if (!locs.length || RR == null) return;
      seq++;
      const rrStr = String(RR).padStart(2, '0');
      locs.forEach((l) => {
        l.pickSeq  = seq;
        const zp   = GREEN_ZP[l.zoneId] ?? 79;
        const LL   = String(l.levelNumForY).padStart(2, '0');
        l.pickCode = `${zp}${AA}${rrStr}${LL}`;
      });
    };

    // Sweep 1: level 1, opp-opp
    for (const bay of bayOrder) {
      assign(realLocs.filter((l) =>  l.isLeft && l.bayIdx === bay && l.levelIdx === lvl1), slotRR.get(`L${bay}`));
      assign(realLocs.filter((l) => !l.isLeft && l.bayIdx === bay && l.levelIdx === lvl1), slotRR.get(`R${bay}`));
    }

    // Sweep 2: levels 2+, rack-complete opp-opp
    for (const bay of bayOrder) {
      for (const lvl of lvlRest) {
        assign(realLocs.filter((l) =>  l.isLeft && l.bayIdx === bay && l.levelIdx === lvl), slotRR.get(`L${bay}`));
      }
      for (const lvl of lvlRest) {
        assign(realLocs.filter((l) => !l.isLeft && l.bayIdx === bay && l.levelIdx === lvl), slotRR.get(`R${bay}`));
      }
    }

    return seq;
  }

  // Blue zone-specific prefixes: DP01→81, PP01→81, PR01→85
  const BLUE_ZP = { DP01: 81, PP01: 81, PR01: 85 };

  // Blue section: two-sweep traversal (same flow as red)
  //   Sweep 1 — level 1 only, all bays, left→right opp-opp, zone-specific prefix
  //   Sweep 2 — levels 2+, rack-complete left→right opp-opp, zone-specific prefix
  function assignBlueSeq(partLocs, goForward, seq, aisleNum) {
    const realLocs = partLocs.filter((l) => !l.isFiller);
    if (!realLocs.length) return seq;

    const AA      = String(aisleNum);
    const allBays = [...new Set(partLocs.map((l) => l.bayIdx))].sort((a, b) => a - b);
    const bayOrder = goForward ? allBays : [...allBays].reverse();

    let rackOrder = 0;
    const slotRR  = new Map();
    for (const bay of bayOrder) {
      if (partLocs.some((l) =>  l.isLeft && l.bayIdx === bay)) slotRR.set(`L${bay}`, ++rackOrder);
      if (partLocs.some((l) => !l.isLeft && l.bayIdx === bay)) slotRR.set(`R${bay}`, ++rackOrder);
    }

    const allLvls = [...new Set(realLocs.map((l) => l.levelIdx))].sort((a, b) => a - b);
    const lvl1    = allLvls[0];
    const lvlRest = allLvls.slice(1);

    const assign = (locs, RR) => {
      if (!locs.length || RR == null) return;
      seq++;
      const rrStr = String(RR).padStart(2, '0');
      locs.forEach((l) => {
        l.pickSeq  = seq;
        const zp   = BLUE_ZP[l.zoneId] ?? 81;
        const LL   = String(l.levelNumForY).padStart(2, '0');
        l.pickCode = `${zp}${AA}${rrStr}${LL}`;
      });
    };

    // Sweep 1: level 1, opp-opp
    for (const bay of bayOrder) {
      assign(realLocs.filter((l) =>  l.isLeft && l.bayIdx === bay && l.levelIdx === lvl1), slotRR.get(`L${bay}`));
      assign(realLocs.filter((l) => !l.isLeft && l.bayIdx === bay && l.levelIdx === lvl1), slotRR.get(`R${bay}`));
    }

    // Sweep 2: levels 2+, rack-complete opp-opp
    for (const bay of bayOrder) {
      for (const lvl of lvlRest) {
        assign(realLocs.filter((l) =>  l.isLeft && l.bayIdx === bay && l.levelIdx === lvl), slotRR.get(`L${bay}`));
      }
      for (const lvl of lvlRest) {
        assign(realLocs.filter((l) => !l.isLeft && l.bayIdx === bay && l.levelIdx === lvl), slotRR.get(`R${bay}`));
      }
    }

    return seq;
  }

  // Red section: two-sweep traversal
  //   Sweep 1 — level 1 only, all bays, left→right pairs (opp. opp.)
  //   Sweep 2 — levels 2+, rack-complete, left→right pairs (opp. opp.)
  function assignRedSeq(partLocs, goForward, seq, aisleNum) {
    const realLocs = partLocs.filter((l) => !l.isFiller);
    if (!realLocs.length) return seq;

    const AA      = String(aisleNum);
    const allBays = [...new Set(partLocs.map((l) => l.bayIdx))].sort((a, b) => a - b);
    const bayOrder = goForward ? allBays : [...allBays].reverse();

    // Position-stable RR: advance past filler slots too
    let rackOrder = 0;
    const slotRR  = new Map();
    for (const bay of bayOrder) {
      if (partLocs.some((l) =>  l.isLeft && l.bayIdx === bay)) slotRR.set(`L${bay}`, ++rackOrder);
      if (partLocs.some((l) => !l.isLeft && l.bayIdx === bay)) slotRR.set(`R${bay}`, ++rackOrder);
    }

    const allLvls = [...new Set(realLocs.map((l) => l.levelIdx))].sort((a, b) => a - b);
    const lvl1    = allLvls[0];          // first level
    const lvlRest = allLvls.slice(1);    // levels 2-7

    const assign = (locs, RR) => {
      if (!locs.length || RR == null) return;
      seq++;
      const rrStr = String(RR).padStart(2, '0');
      locs.forEach((l) => {
        l.pickSeq  = seq;
        const zp   = 70 + (ZONE_OFFSET[l.zoneId] ?? 1);
        const LL   = String(l.levelNumForY).padStart(2, '0');
        l.pickCode = `${zp}${AA}${rrStr}${LL}`;
      });
    };

    // Sweep 1: level 1 only — left then right for every bay
    for (const bay of bayOrder) {
      assign(realLocs.filter((l) =>  l.isLeft && l.bayIdx === bay && l.levelIdx === lvl1), slotRR.get(`L${bay}`));
      assign(realLocs.filter((l) => !l.isLeft && l.bayIdx === bay && l.levelIdx === lvl1), slotRR.get(`R${bay}`));
    }

    // Sweep 2: levels 2–7, rack-complete — complete left (all levels) then right (all levels)
    for (const bay of bayOrder) {
      for (const lvl of lvlRest) {
        assign(realLocs.filter((l) =>  l.isLeft && l.bayIdx === bay && l.levelIdx === lvl), slotRR.get(`L${bay}`));
      }
      for (const lvl of lvlRest) {
        assign(realLocs.filter((l) => !l.isLeft && l.bayIdx === bay && l.levelIdx === lvl), slotRR.get(`R${bay}`));
      }
    }

    return seq;
  }

  let seq = 0;
  for (const ai of aisleIdxs) {
    const aisleLocs = result.filter((l) => l.aisleIdx === ai);
    seq = assignRedSeq(aisleLocs.filter((l) => l.isSmallZone), ai % 2 === 0, seq, ai + 1);
  }
  for (const ai of aisleIdxs) {
    const aisleLocs = result.filter((l) => l.aisleIdx === ai);
    seq = assignBlueSeq(aisleLocs.filter((l) => l.isBlueZone), ai % 2 === 0, seq, ai + 1);
  }
  for (const ai of aisleIdxs) {
    const aisleLocs = result.filter((l) => l.aisleIdx === ai);
    seq = assignGreenSeq(aisleLocs.filter((l) => !l.isSmallZone && !l.isBlueZone), ai % 2 === 0, seq, ai + 1);
  }

  return result;
}
