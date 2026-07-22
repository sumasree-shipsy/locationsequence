// scripts/generate-pr01-excel.mjs
// Generates PR01_Pick_Sequence.xlsx on the Desktop with Red/Blue/Green coloured rows.
// Run from the project root: node scripts/generate-pr01-excel.mjs

import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import ExcelJS from 'exceljs';

const __dirname = dirname(fileURLToPath(import.meta.url));

// ── Layout constants (from src/utils/layout.js) ───────────────────────────────
const BAY_W            = 1.35;
const BIN_W            = BAY_W / 3;
const LEVEL_H          = 1.28;
const SHELF_T          = 0.04;
const RACK_D           = 1.50;
const CORRIDOR_SPACING = RACK_D + 2.80;

// ── PR01 constants (from src/utils/layout_pr01.js) ───────────────────────────
const TRUCK_GAP = 3.5;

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

const rackBayIdx = (rackId) => Math.floor((parseInt(rackId, 10) - 1) / 2);

// ── Inlined buildFlatLocationsPR01 ───────────────────────────────────────────
function buildFlatLocationsPR01(zoneData) {
  const result = [];
  const aisles = zoneData.aisles || [];

  let globalGreenBays = 0;
  let globalBlueBays  = 0;
  let globalRedBays   = 0;

  aisles.forEach((aisle) => {
    const all   = [...(aisle.racks || [])].sort((a, b) => a.id.localeCompare(b.id, undefined, { numeric: true }));
    const left  = all.filter((r) => parseInt(r.id, 10) % 2 === 0);
    const right = all.filter((r) => parseInt(r.id, 10) % 2 !== 0);
    const brk   = SECTION_BREAK[aisle.id] || {};
    const bbrk  = BLUE_BREAK[aisle.id]   || {};

    [[left, brk.left, bbrk.left], [right, brk.right, bbrk.right]].forEach(([racks, breakAt, blueBreakAt]) => {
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

  const worldXOf = (bayIdx, blueBreakAt, breakAt, posNum) => {
    const pos    = (posNum - 1) * BIN_W + BIN_W / 2;
    const isBlue = bayIdx >= blueBreakAt && bayIdx < breakAt;
    const isRed  = bayIdx >= breakAt;
    if (isRed)  return (globalGreenBays + globalBlueBays + (bayIdx - breakAt)) * BAY_W + 2 * TRUCK_GAP + pos;
    if (isBlue) return (globalGreenBays + (bayIdx - blueBreakAt))              * BAY_W +     TRUCK_GAP + pos;
    return bayIdx * BAY_W + pos;
  };

  aisles.forEach((aisle, aisleIdx) => {
    const all        = [...(aisle.racks || [])].sort((a, b) => a.id.localeCompare(b.id, undefined, { numeric: true }));
    const leftRacks  = all.filter((r) => parseInt(r.id, 10) % 2 === 0);
    const rightRacks = all.filter((r) => parseInt(r.id, 10) % 2 !== 0);
    const leftZ  = aisleIdx * CORRIDOR_SPACING + RACK_D;
    const rightZ = (aisleIdx + 1) * CORRIDOR_SPACING;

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
              id: loc.id, zoneId: loc.zone || zoneData.id,
              aisleId: aisle.id, rackId: rack.id, levelId: level.id, pos: loc.pos,
              aisleIdx, rackIdx: bayIdx, levelIdx, levelNumForY,
              isLeft, bayIdx, isSmallZone: isRed, isBlueZone: isBlue, isFiller: false,
              worldPos: [worldXOf(bayIdx, blueBreakAt, breakAt, posNum), (levelNumForY - 1) * LEVEL_H + SHELF_T, worldZ],
            });
          });
        });
      });
    };

    processRacks(leftRacks,  true);
    processRacks(rightRacks, false);
  });

  // Filler pass
  aisles.forEach((aisle, aisleIdx) => {
    const leftZ  = aisleIdx * CORRIDOR_SPACING + RACK_D;
    const rightZ = (aisleIdx + 1) * CORRIDOR_SPACING;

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
        if (actualBays.has(bayIdx)) return;
        levels.forEach((lvNum) => {
          let worldX;
          if (isRed)       worldX = (globalGreenBays + globalBlueBays + (bayIdx - breakAt))  * BAY_W + 2 * TRUCK_GAP + BIN_W / 2;
          else if (isBlue) worldX = (globalGreenBays + (bayIdx - blueBreakAt))               * BAY_W +     TRUCK_GAP + BIN_W / 2;
          else             worldX =  bayIdx * BAY_W + BIN_W / 2;
          result.push({
            id: `filler-${aisle.id}-${isLeft ? 'L' : 'R'}-${isRed ? 'R' : isBlue ? 'B' : 'G'}-${bayIdx}-${lvNum}`,
            zoneId: zoneData.id, aisleId: aisle.id, aisleIdx, isLeft,
            levelNumForY: lvNum, levelIdx: lvNum - 1,
            isSmallZone: isRed, isBlueZone: isBlue, isFiller: true,
            worldPos: [worldX, (lvNum - 1) * LEVEL_H + SHELF_T, worldZ],
          });
        });
      };

      if (hasBlueSec) {
        for (let i = 0; i < globalGreenBays; i++) pushFiller(i, false, false);
        for (let i = blueBreakAt; i < blueBreakAt + globalBlueBays; i++) pushFiller(i, true, false);
      }
      if (isFinite(breakAt) && globalRedBays > 0) {
        for (let i = breakAt; i < breakAt + globalRedBays; i++) pushFiller(i, false, true);
      }
    };

    addFillers(true);
    addFillers(false);
  });

  // Pick sequence assignment
  const aisleIdxs = [...new Set(result.map((l) => l.aisleIdx))].sort((a, b) => a - b);
  const ZONE_OFFSET = { PP01: 1, PR01: 5, DP01: 2 };

  const GREEN_ZP = { DP01: 91, PP01: 91, PR01: 95 };
  const BLUE_ZP  = { DP01: 81, PP01: 81, PR01: 85 };

  function makeAssign(zpFn) {
    return function(partLocs, goForward, seq, aisleNum) {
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
          const zp   = zpFn(l);
          const LL   = String(l.levelNumForY).padStart(2, '0');
          l.pickCode = `${zp}${AA}${rrStr}${LL}`;
        });
      };

      for (const bay of bayOrder) {
        assign(realLocs.filter((l) =>  l.isLeft && l.bayIdx === bay && l.levelIdx === lvl1), slotRR.get(`L${bay}`));
        assign(realLocs.filter((l) => !l.isLeft && l.bayIdx === bay && l.levelIdx === lvl1), slotRR.get(`R${bay}`));
      }
      for (const bay of bayOrder) {
        for (const lvl of lvlRest) assign(realLocs.filter((l) =>  l.isLeft && l.bayIdx === bay && l.levelIdx === lvl), slotRR.get(`L${bay}`));
        for (const lvl of lvlRest) assign(realLocs.filter((l) => !l.isLeft && l.bayIdx === bay && l.levelIdx === lvl), slotRR.get(`R${bay}`));
      }

      return seq;
    };
  }

  const assignRedSeq   = makeAssign((l) => 70 + (ZONE_OFFSET[l.zoneId] ?? 1));
  const assignBlueSeq  = makeAssign((l) => BLUE_ZP[l.zoneId]  ?? 81);
  const assignGreenSeq = makeAssign((l) => GREEN_ZP[l.zoneId] ?? 91);

  let seq = 0;
  for (const ai of aisleIdxs) {
    const al = result.filter((l) => l.aisleIdx === ai);
    seq = assignRedSeq(al.filter((l) => l.isSmallZone), ai % 2 === 0, seq, ai + 1);
  }
  for (const ai of aisleIdxs) {
    const al = result.filter((l) => l.aisleIdx === ai);
    seq = assignBlueSeq(al.filter((l) => l.isBlueZone), ai % 2 === 0, seq, ai + 1);
  }
  for (const ai of aisleIdxs) {
    const al = result.filter((l) => l.aisleIdx === ai);
    seq = assignGreenSeq(al.filter((l) => !l.isSmallZone && !l.isBlueZone), ai % 2 === 0, seq, ai + 1);
  }

  return result;
}

// ── Load data & build locations ───────────────────────────────────────────────
const raw      = readFileSync(join(__dirname, '../public/pr01Data.json'), 'utf8');
const allZones = JSON.parse(raw);
const zoneData = allZones.find((z) => z.id === 'PR01');

if (!zoneData) { console.error('PR01 zone not found'); process.exit(1); }

const allLocs  = buildFlatLocationsPR01(zoneData);
const realLocs = allLocs.filter((l) => !l.isFiller).sort((a, b) => a.pickSeq - b.pickSeq);

// ── Build Excel ───────────────────────────────────────────────────────────────
const wb    = new ExcelJS.Workbook();
const sheet = wb.addWorksheet('PR01 Pick Sequence');

sheet.columns = [
  { header: 'Zone',      key: 'zone',     width: 10 },
  { header: 'Location',  key: 'location', width: 26 },
  { header: 'Aisle',     key: 'aisle',    width: 8  },
  { header: 'Section',   key: 'section',  width: 10 },
  { header: 'Pick Seq',  key: 'pickSeq',  width: 12 },
  { header: 'Pick Code', key: 'pickCode', width: 14 },
];

const headerRow = sheet.getRow(1);
headerRow.eachCell((cell) => {
  cell.fill      = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1F3864' } };
  cell.font      = { bold: true, color: { argb: 'FFFFFFFF' }, size: 11 };
  cell.alignment = { horizontal: 'center', vertical: 'middle' };
});
headerRow.height = 22;

const FILL = { Red: 'FFFFCCCC', Blue: 'FFD0E8FF', Green: 'FFD0F0D0' };
const FONT = { Red: 'FF8B0000', Blue: 'FF003399', Green: 'FF1A5C1A' };

for (const loc of realLocs) {
  const section = loc.isSmallZone ? 'Red' : loc.isBlueZone ? 'Blue' : 'Green';
  const row = sheet.addRow({
    zone: loc.zoneId, location: loc.id, aisle: loc.aisleId,
    section, pickSeq: loc.pickSeq, pickCode: loc.pickCode,
  });
  row.eachCell((cell) => {
    cell.fill      = { type: 'pattern', pattern: 'solid', fgColor: { argb: FILL[section] } };
    cell.font      = { color: { argb: FONT[section] }, size: 10 };
    cell.alignment = { horizontal: 'left', vertical: 'middle' };
  });
}

sheet.views      = [{ state: 'frozen', ySplit: 1 }];
sheet.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: 6 } };

const outPath = join(process.env.HOME, 'Desktop', 'PR01_Pick_Sequence.xlsx');
await wb.xlsx.writeFile(outPath);

const counts = { Red: 0, Blue: 0, Green: 0 };
realLocs.forEach((l) => {
  if (l.isSmallZone) counts.Red++;
  else if (l.isBlueZone) counts.Blue++;
  else counts.Green++;
});

console.log(`Written → ${outPath}`);
console.log(`Total: ${realLocs.length}  |  Red: ${counts.Red}  Blue: ${counts.Blue}  Green: ${counts.Green}`);
