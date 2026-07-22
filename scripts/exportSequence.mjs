// Run: node scripts/exportSequence.mjs
// Outputs: /Users/shipsy/Downloads/warehouse_sequence.xlsx

import { readFileSync } from 'fs';
import { createRequire } from 'module';
import { fileURLToPath } from 'url';
import path from 'path';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);

const XLSX = require('xlsx');

// ── Load pr01Data.json ────────────────────────────────────────────
const pr01Raw = JSON.parse(
  readFileSync(path.join(__dirname, '../public/pr01Data.json'), 'utf8')
);
// pr01Data is an array; find the PR01 zone object
const pr01Zone = Array.isArray(pr01Raw) ? pr01Raw.find((z) => z.id === 'PR01') : pr01Raw;
if (!pr01Zone) throw new Error('PR01 zone not found in pr01Data.json');

// ── Inline layout constants (from layout.js) ──────────────────────
const BAY_W            = 1.35;
const BIN_W            = 0.45;
const POS_H            = 0.82;
const POS_D            = 0.55;
const LEVEL_H          = 1.28;
const SHELF_T          = 0.04;
const RACK_D           = 1.50;
const AISLE_W          = 2.80;
const CORRIDOR_SPACING = 4.30;
const TRUCK_GAP        = 3.5;

const SECTION_BREAK = {
  '001': { left: Infinity, right: 23 },
  '002': { left: 23,       right: 23 },
  '003': { left: 23,       right: 23 },
  '004': { left: 24,       right: 25 },
  '005': { left: 25,       right: 25 },
  '006': { left: 24,       right: 25 },
};

const BLUE_BREAK = {
  '001': { left: Infinity, right: 10 },
  '002': { left: 10,       right: 10 },
  '003': { left: 10,       right: 10 },
  '004': { left: 11,       right: 12 },
  '005': { left: 12,       right: 12 },
  '006': { left: 11,       right: 12 },
};

const GREEN_ZP = { DP01: 71, PP01: 75, PR01: 79 };
const BLUE_ZP  = { DP01: 81, PP01: 85, PR01: 89 };
const ZONE_OFFSET = { PP01: 1, PR01: 5, DP01: 2 };

function rackBayIdx(rackId) {
  return Math.floor((parseInt(rackId, 10) - 1) / 2);
}

// ── Two-sweep traversal helper ────────────────────────────────────
function assignSeq(partLocs, goForward, seq, aisleNum, zpMap, zpFn) {
  const realLocs = partLocs.filter((l) => !l.isFiller);
  const AA = String(aisleNum);

  const allBays = [...new Set(partLocs.map((l) => l.bayIdx))].sort((a, b) => a - b);
  const orderedBays = goForward ? allBays : [...allBays].reverse();

  let rackOrder = 0;
  const slotRR = new Map();
  for (const bay of allBays) {
    if (partLocs.some((l) =>  l.isLeft && l.bayIdx === bay)) slotRR.set(`L${bay}`, ++rackOrder);
    if (partLocs.some((l) => !l.isLeft && l.bayIdx === bay)) slotRR.set(`R${bay}`, ++rackOrder);
  }

  const allLevels = [...new Set(realLocs.map((l) => l.levelId))].sort((a, b) => parseInt(a) - parseInt(b));
  const level1 = allLevels[0];
  const levels2plus = allLevels.slice(1);

  // Sweep 1: level 1, opp-opp
  for (const bay of orderedBays) {
    for (const side of ['L', 'R']) {
      const isLeft = side === 'L';
      const locs1 = realLocs.filter((l) => l.bayIdx === bay && l.isLeft === isLeft && l.levelId === level1);
      for (const loc of locs1) {
        const rr = slotRR.get(`${side}${bay}`);
        if (rr == null) continue;
        const rrStr = String(rr).padStart(2, '0');
        const LL    = String(parseInt(loc.levelId)).padStart(2, '0');
        const zp    = zpFn ? zpFn(loc.zoneId) : (zpMap[loc.zoneId] ?? 79);
        loc.pickSeq  = seq;
        loc.pickCode = `${zp}${AA}${rrStr}${LL}`;
        seq++;
      }
    }
  }

  // Sweep 2: levels 2+, rack-complete opp-opp
  for (const bay of orderedBays) {
    for (const side of ['L', 'R']) {
      const isLeft = side === 'L';
      for (const lvl of levels2plus) {
        const locs = realLocs.filter((l) => l.bayIdx === bay && l.isLeft === isLeft && l.levelId === lvl);
        for (const loc of locs) {
          const rr = slotRR.get(`${side}${bay}`);
          if (rr == null) continue;
          const rrStr = String(rr).padStart(2, '0');
          const LL    = String(parseInt(loc.levelId)).padStart(2, '0');
          const zp    = zpFn ? zpFn(loc.zoneId) : (zpMap[loc.zoneId] ?? 79);
          loc.pickSeq  = seq;
          loc.pickCode = `${zp}${AA}${rrStr}${LL}`;
          seq++;
        }
      }
    }
  }

  return seq;
}

// ── Build flat locations ──────────────────────────────────────────
function buildLocs(zoneData) {
  const result = [];
  const aisles = (zoneData.aisles || []).sort((a, b) => a.id.localeCompare(b.id));

  let globalGreenBays = 0, globalBlueBays = 0, globalRedBays = 0;
  for (const aisle of aisles) {
    const aid = aisle.id;
    const breakAt     = SECTION_BREAK[aid] || { left: Infinity, right: Infinity };
    const blueBreakAt = BLUE_BREAK[aid]    || { left: Infinity, right: Infinity };

    const sortedRacks = (aisle.racks || []).sort((a, b) => parseInt(a.id) - parseInt(b.id));
    for (const rack of sortedRacks) {
      const rackId  = parseInt(rack.id, 10);
      const isLeft  = rackId % 2 === 0;
      const bayIdx  = rackBayIdx(rack.id);
      const side    = isLeft ? 'left' : 'right';
      const breakV  = isFinite(breakAt[side])     ? breakAt[side]     : Infinity;
      const blueV   = isFinite(blueBreakAt[side]) ? blueBreakAt[side] : Infinity;

      const sortedLevels = (rack.levels || []).sort((a, b) => parseInt(a.id) - parseInt(b.id));
      for (const level of sortedLevels) {
        const levelNum = parseInt(level.id, 10);
        for (const loc of (level.locs || [])) {
          result.push({
            id:          loc.id,
            zoneId:      loc.zone || loc.zoneId || zoneData.id,
            aisleId:     aisle.id,
            aisleIdx:    aisles.indexOf(aisle),
            rackId:      rack.id,
            isLeft,
            bayIdx,
            levelId:     level.id,
            levelNum,
            isBlueZone:  isBlue,
            isSmallZone: isRed,
            isFiller:    false,
            pickSeq:     null,
            pickCode:    null,
          });
        }
      }
    }
  }

  // Compute global bay counts
  for (const aisle of aisles) {
    const aid = aisle.id;
    for (const side of ['left', 'right']) {
      const breakV = isFinite(SECTION_BREAK[aid]?.[side]) ? SECTION_BREAK[aid][side] : Infinity;
      const blueV  = isFinite(BLUE_BREAK[aid]?.[side])    ? BLUE_BREAK[aid][side]    : Infinity;
      const locsHere = result.filter((l) => l.aisleId === aid && (l.isLeft === (side === 'left')));
      const greenBays = locsHere.filter((l) => !l.isSmallZone && !l.isBlueZone).map((l) => l.bayIdx);
      const blueBays  = locsHere.filter((l) =>  l.isBlueZone).map((l) => l.bayIdx);
      const redBays   = locsHere.filter((l) =>  l.isSmallZone).map((l) => l.bayIdx);
      if (greenBays.length) globalGreenBays = Math.max(globalGreenBays, Math.max(...greenBays) - Math.min(...greenBays) + 1);
      if (blueBays.length)  globalBlueBays  = Math.max(globalBlueBays,  Math.max(...blueBays)  - blueV + 1);
      if (redBays.length)   globalRedBays   = Math.max(globalRedBays,   Math.max(...redBays)   - breakV + 1);
    }
  }

  return { locs: result, globalGreenBays, globalBlueBays, globalRedBays };
}

// ── Assign sequences ──────────────────────────────────────────────
const { locs, globalGreenBays, globalBlueBays, globalRedBays } = buildLocs(pr01Zone);
const aisles = (pr01Zone.aisles || []).sort((a, b) => a.id.localeCompare(b.id));
const aisleIdxs = aisles.map((_, i) => i);

let seq = 1;

for (const ai of aisleIdxs) {
  const aisle = aisles[ai];
  const aisleLocs = locs.filter((l) => l.aisleIdx === ai);
  seq = assignSeq(
    aisleLocs.filter((l) => !l.isSmallZone && !l.isBlueZone),
    ai % 2 === 0, seq, ai + 1,
    GREEN_ZP, null
  );
}
for (const ai of aisleIdxs) {
  const aisle = aisles[ai];
  const aisleLocs = locs.filter((l) => l.aisleIdx === ai);
  seq = assignSeq(
    aisleLocs.filter((l) => l.isBlueZone),
    ai % 2 === 0, seq, ai + 1,
    BLUE_ZP, null
  );
}
for (const ai of aisleIdxs) {
  const aisle = aisles[ai];
  const aisleLocs = locs.filter((l) => l.aisleIdx === ai);
  seq = assignSeq(
    aisleLocs.filter((l) => l.isSmallZone),
    ai % 2 === 0, seq, ai + 1,
    null, (zoneId) => 90 + (ZONE_OFFSET[zoneId] ?? 1)
  );
}

// ── Group by zone and write xlsx ───────────────────────────────────
const byZone = {};
for (const loc of locs) {
  if (loc.isFiller || loc.pickSeq == null) continue;
  const zid = loc.zoneId;
  if (!byZone[zid]) byZone[zid] = [];
  byZone[zid].push(loc);
}

const wb = XLSX.utils.book_new();
for (const zid of ['DP01', 'PP01', 'PR01']) {
  const rows = (byZone[zid] || [])
    .sort((a, b) => a.pickSeq - b.pickSeq)
    .map((loc) => ({
      Zone:     zid,
      Location: loc.id,
      Sequence: loc.pickCode ?? loc.pickSeq,
    }));
  const ws = XLSX.utils.json_to_sheet(rows);
  ws['!cols'] = [{ wch: 8 }, { wch: 28 }, { wch: 16 }];
  XLSX.utils.book_append_sheet(wb, ws, zid);
}

const outPath = '/Users/shipsy/Downloads/warehouse_sequence.xlsx';
XLSX.writeFile(wb, outPath);
console.log(`Written: ${outPath}`);
console.log(`DP01: ${(byZone['DP01']||[]).length} locs | PP01: ${(byZone['PP01']||[]).length} locs | PR01: ${(byZone['PR01']||[]).length} locs`);
