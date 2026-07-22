// scripts/picklist-pr01.mjs
// Filters SP9K picklist CSV to DP01/PP01/PR01, picking unit=piece,
// sorts by warehouse pick sequence, and writes a coloured Excel.
// Run: node scripts/picklist-pr01.mjs "<path-to-csv>"

import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import ExcelJS from 'exceljs';

const __dirname = dirname(fileURLToPath(import.meta.url));

// ── Layout constants ─────────────────────────────────────────────
const BAY_W            = 1.35;
const BIN_W            = BAY_W / 3;
const LEVEL_H          = 1.28;
const SHELF_T          = 0.04;
const RACK_D           = 1.50;
const CORRIDOR_SPACING = RACK_D + 2.80;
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

const rackBayIdx = (id) => Math.floor((parseInt(id, 10) - 1) / 2);

// ── Build location → pickSeq map ─────────────────────────────────────────────
function buildPickSeqMap(zoneData) {
  const result = [];
  const aisles = zoneData.aisles || [];

  let globalGreenBays = 0, globalBlueBays = 0, globalRedBays = 0;
  aisles.forEach((aisle) => {
    const all   = [...(aisle.racks || [])].sort((a, b) => a.id.localeCompare(b.id, undefined, { numeric: true }));
    const left  = all.filter((r) => parseInt(r.id, 10) % 2 === 0);
    const right = all.filter((r) => parseInt(r.id, 10) % 2 !== 0);
    const brk = SECTION_BREAK[aisle.id] || {}, bbrk = BLUE_BREAK[aisle.id] || {};
    [[left, brk.left, bbrk.left], [right, brk.right, bbrk.right]].forEach(([racks, breakAt, blueBreakAt]) => {
      if (!racks.length) return;
      const maxBI = Math.max(...racks.map((r) => rackBayIdx(r.id)));
      const bAt = isFinite(breakAt) ? breakAt : maxBI + 1;
      const bbAt = isFinite(blueBreakAt) ? blueBreakAt : bAt;
      if (bbAt < bAt) { globalGreenBays = Math.max(globalGreenBays, bbAt); globalBlueBays = Math.max(globalBlueBays, bAt - bbAt); }
      if (isFinite(breakAt)) globalRedBays = Math.max(globalRedBays, Math.max(0, maxBI + 1 - breakAt));
    });
  });

  aisles.forEach((aisle, aisleIdx) => {
    const all = [...(aisle.racks || [])].sort((a, b) => a.id.localeCompare(b.id, undefined, { numeric: true }));
    const leftRacks  = all.filter((r) => parseInt(r.id, 10) % 2 === 0);
    const rightRacks = all.filter((r) => parseInt(r.id, 10) % 2 !== 0);

    const processRacks = (racks, isLeft) => {
      const brk = SECTION_BREAK[aisle.id] || {}, bbrk = BLUE_BREAK[aisle.id] || {};
      const breakAt     = isLeft ? (brk.left  ?? Infinity) : (brk.right  ?? Infinity);
      const blueBreakAt = isLeft ? (bbrk.left ?? Infinity) : (bbrk.right ?? Infinity);
      racks.forEach((rack) => {
        const bayIdx = rackBayIdx(rack.id);
        const isBlue = bayIdx >= blueBreakAt && bayIdx < breakAt;
        const isRed  = bayIdx >= breakAt;
        const sortedLevels = [...(rack.levels || [])].sort((a, b) => a.id.localeCompare(b.id, undefined, { numeric: true }));
        sortedLevels.forEach((level, levelIdx) => {
          const levelNumForY = parseInt(level.id, 10) || (levelIdx + 1);
          (level.locs || []).forEach((loc) => {
            result.push({ id: loc.id, zoneId: loc.zone || zoneData.id, aisleId: aisle.id, aisleIdx, isLeft, bayIdx, levelIdx, levelNumForY, isSmallZone: isRed, isBlueZone: isBlue, isFiller: false });
          });
        });
      });
    };
    processRacks(leftRacks, true);
    processRacks(rightRacks, false);
  });

  // Filler pass (needed for stable RR)
  aisles.forEach((aisle, aisleIdx) => {
    const addFillers = (isLeft) => {
      const brk = SECTION_BREAK[aisle.id] || {}, bbrk = BLUE_BREAK[aisle.id] || {};
      const breakAt     = isLeft ? (brk.left  ?? Infinity) : (brk.right  ?? Infinity);
      const blueBreakAt = isLeft ? (bbrk.left ?? Infinity) : (bbrk.right ?? Infinity);
      const sideLocs = result.filter((l) => l.aisleIdx === aisleIdx && l.isLeft === isLeft && !l.isFiller);
      const maxLvl = sideLocs.length ? Math.max(...sideLocs.map((l) => l.levelNumForY)) : 0;
      if (maxLvl === 0) return;
      const levels = Array.from({ length: maxLvl }, (_, i) => i + 1);
      const actualBays = new Set(sideLocs.map((l) => l.bayIdx));
      const hasBlueSec = isFinite(blueBreakAt) && isFinite(breakAt) && blueBreakAt < breakAt;
      const pushFiller = (bayIdx, isBlue, isRed) => {
        if (actualBays.has(bayIdx)) return;
        levels.forEach((lvNum) => result.push({ id: `filler-${aisle.id}-${isLeft?'L':'R'}-${bayIdx}-${lvNum}`, zoneId: zoneData.id, aisleId: aisle.id, aisleIdx, isLeft, bayIdx, levelNumForY: lvNum, levelIdx: lvNum - 1, isSmallZone: isRed, isBlueZone: isBlue, isFiller: true }));
      };
      if (hasBlueSec) {
        for (let i = 0; i < globalGreenBays; i++) pushFiller(i, false, false);
        for (let i = blueBreakAt; i < blueBreakAt + globalBlueBays; i++) pushFiller(i, true, false);
      }
      if (isFinite(breakAt) && globalRedBays > 0)
        for (let i = breakAt; i < breakAt + globalRedBays; i++) pushFiller(i, false, true);
    };
    addFillers(true); addFillers(false);
  });

  // Pick sequence assignment
  const aisleIdxs = [...new Set(result.map((l) => l.aisleIdx))].sort((a, b) => a - b);
  const ZONE_OFFSET = { PP01: 1, PR01: 5, DP01: 2 };
  const GREEN_ZP    = { DP01: 91, PP01: 91, PR01: 95 };
  const BLUE_ZP     = { DP01: 81, PP01: 81, PR01: 85 };

  const makeAssign = (zpFn) => (partLocs, goForward, seq, aisleNum) => {
    const realLocs = partLocs.filter((l) => !l.isFiller);
    if (!realLocs.length) return seq;
    const AA = String(aisleNum);
    const allBays = [...new Set(partLocs.map((l) => l.bayIdx))].sort((a, b) => a - b);
    const bayOrder = goForward ? allBays : [...allBays].reverse();
    let rackOrder = 0;
    const slotRR = new Map();
    for (const bay of bayOrder) {
      if (partLocs.some((l) =>  l.isLeft && l.bayIdx === bay)) slotRR.set(`L${bay}`, ++rackOrder);
      if (partLocs.some((l) => !l.isLeft && l.bayIdx === bay)) slotRR.set(`R${bay}`, ++rackOrder);
    }
    const allLvls = [...new Set(realLocs.map((l) => l.levelIdx))].sort((a, b) => a - b);
    const lvl1 = allLvls[0], lvlRest = allLvls.slice(1);
    const assign = (locs, RR) => {
      if (!locs.length || RR == null) return;
      seq++;
      const rrStr = String(RR).padStart(2, '0');
      locs.forEach((l) => { l.pickSeq = seq; l.pickCode = `${zpFn(l)}${AA}${rrStr}${String(l.levelNumForY).padStart(2,'0')}`; });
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

  const assignRed   = makeAssign((l) => 70 + (ZONE_OFFSET[l.zoneId] ?? 1));
  const assignBlue  = makeAssign((l) => BLUE_ZP[l.zoneId]  ?? 81);
  const assignGreen = makeAssign((l) => GREEN_ZP[l.zoneId] ?? 91);

  let seq = 0;
  for (const ai of aisleIdxs) { const al = result.filter((l) => l.aisleIdx === ai); seq = assignRed(al.filter((l) => l.isSmallZone),              ai % 2 === 0, seq, ai + 1); }
  for (const ai of aisleIdxs) { const al = result.filter((l) => l.aisleIdx === ai); seq = assignBlue(al.filter((l) => l.isBlueZone),               ai % 2 === 0, seq, ai + 1); }
  for (const ai of aisleIdxs) { const al = result.filter((l) => l.aisleIdx === ai); seq = assignGreen(al.filter((l) => !l.isSmallZone && !l.isBlueZone), ai % 2 === 0, seq, ai + 1); }

  // Build id → { pickSeq, pickCode, section }
  const map = new Map();
  result.filter((l) => !l.isFiller).forEach((l) => {
    const section = l.isSmallZone ? 'Red' : l.isBlueZone ? 'Blue' : 'Green';
    map.set(l.id, { pickSeq: l.pickSeq, pickCode: l.pickCode, section });
  });
  return map;
}

// ── Parse CSV manually (no extra deps) ───────────────────────────────────────
function parseCSV(content) {
  const lines = content.split('\n').filter((l) => l.trim());
  const headers = lines[0].replace(/\r/g, '').split(',').map((h) => h.replace(/^"|"$/g, ''));
  return lines.slice(1).map((line) => {
    const vals = [];
    let cur = '', inQ = false;
    for (const ch of line.replace(/\r/g, '')) {
      if (ch === '"') { inQ = !inQ; continue; }
      if (ch === ',' && !inQ) { vals.push(cur); cur = ''; continue; }
      cur += ch;
    }
    vals.push(cur);
    const row = {};
    headers.forEach((h, i) => { row[h] = (vals[i] ?? '').trim(); });
    return row;
  });
}

// ── Main ─────────────────────────────────────────────────────────────────────
const csvPath = process.argv[2];
if (!csvPath) { console.error('Usage: node scripts/picklist-pr01.mjs "<path-to-csv>"'); process.exit(1); }

const raw      = readFileSync(join(__dirname, '../public/pr01Data.json'), 'utf8');
const zoneData = JSON.parse(raw).find((z) => z.id === 'PR01');
const seqMap   = buildPickSeqMap(zoneData);

console.log(`Pick seq map built — ${seqMap.size} locations indexed`);

const csvContent = readFileSync(csvPath, 'utf8');
const rows = parseCSV(csvContent);

const TARGET_ZONES = new Set(['DP01', 'PP01', 'PR01']);

const filtered = rows
  .filter((r) => TARGET_ZONES.has(r['Zone']) && r['Picking Unit']?.toLowerCase() === 'piece')
  .map((r) => {
    const locId  = r['Location'];
    const info   = seqMap.get(locId);
    return {
      _pickSeq:     info?.pickSeq  ?? Infinity,
      _pickCode:    info?.pickCode ?? '',
      _section:     info?.section  ?? 'Green',
      _picklistNum: r['Picklist Number'] ?? '',
      zone:         r['Zone'],
      subZone:      r['Sub Zone'],
      location:     locId,
      sku:          r['SKU Code'],
      pickingUnit:  r['Picking Unit'],
      pickMethod:   r['Pick Method'],
      customerRef:  r['Customer Reference'],
      grpId:        r['Group ID'],
      picklistNum:  r['Picklist Number'],
      orderQty:     r['Picklist Quantity'],
      picklistQty:  r['Picklist Quantity'],
    };
  })
  .sort((a, b) => {
    // Primary: Picklist Number (numeric)
    const pDiff = parseInt(a._picklistNum, 10) - parseInt(b._picklistNum, 10);
    if (pDiff !== 0) return pDiff;
    // Secondary: pick sequence within the picklist
    return a._pickSeq - b._pickSeq;
  });

// ── Keep only picklists that have 2 or more distinct series (7x / 8x / 9x) ──
const seriesByPicklist = new Map();
for (const r of filtered) {
  const series = r._pickCode ? r._pickCode[0] : null; // first digit: '7', '8', or '9'
  if (!series) continue;
  if (!seriesByPicklist.has(r._picklistNum)) seriesByPicklist.set(r._picklistNum, new Set());
  seriesByPicklist.get(r._picklistNum).add(series);
}
const qualifiedPicklists = new Set(
  [...seriesByPicklist.entries()]
    .filter(([, s]) => s.size >= 2)
    .map(([pl]) => pl)
);

const finalRows = filtered.filter((r) => qualifiedPicklists.has(r._picklistNum));

console.log(`Filtered rows: ${filtered.length}`);
console.log(`Picklists with 2+ series: ${qualifiedPicklists.size}  →  rows: ${finalRows.length}`);

// ── Write Excel ───────────────────────────────────────────────────────────────
const wb    = new ExcelJS.Workbook();
const sheet = wb.addWorksheet('PR01 Picklist');

sheet.columns = [
  { header: 'Picklist No',  key: 'picklistNum',  width: 14 },
  { header: 'Customer Ref', key: 'customerRef',  width: 16 },
  { header: 'Pick Seq',     key: 'pickSeq',      width: 12 },
  { header: 'Pick Code',    key: 'pickCode',      width: 14 },
  { header: 'Zone',         key: 'zone',          width: 8  },
  { header: 'Pick Subzone', key: 'subZone',       width: 12 },
  { header: 'Location',     key: 'location',      width: 20 },
  { header: 'SKU',          key: 'sku',           width: 16 },
  { header: 'Pick Method',  key: 'pickMethod',    width: 16 },
  { header: 'Grp ID',       key: 'grpId',         width: 12 },
  { header: 'Order Qty',    key: 'orderQty',      width: 11 },
];

// Header styling
sheet.getRow(1).eachCell((cell) => {
  cell.fill      = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1F3864' } };
  cell.font      = { bold: true, color: { argb: 'FFFFFFFF' }, size: 11 };
  cell.alignment = { horizontal: 'center', vertical: 'middle' };
});
sheet.getRow(1).height = 22;

// Alternating palette — one distinct colour per picklist number
const PALETTE = [
  'FFFCE4D6', // soft orange
  'FFD9E1F2', // soft blue
  'FFE2EFDA', // soft green
  'FFFFF2CC', // soft yellow
  'FFFCE4F4', // soft pink
  'FFE2F0D9', // soft lime
  'FFD6DCE4', // soft slate
  'FFFFE699', // soft amber
];
const FONT_COLOR = 'FF1F1F1F';

// Map each unique picklist number to a palette index
const picklistOrder = [];
const picklistIdx   = new Map();
for (const r of finalRows) {
  if (!picklistIdx.has(r._picklistNum)) {
    picklistIdx.set(r._picklistNum, picklistOrder.length);
    picklistOrder.push(r._picklistNum);
  }
}

for (const r of finalRows) {
  const palIdx = picklistIdx.get(r._picklistNum) % PALETTE.length;
  const fill   = PALETTE[palIdx];
  const row = sheet.addRow({
    picklistNum: r.picklistNum,
    pickSeq:     r._pickSeq === Infinity ? '' : r._pickSeq,
    pickCode:    r._pickCode,
    zone:        r.zone,
    subZone:     r.subZone,
    location:    r.location,
    sku:         r.sku,
    pickingUnit: r.pickingUnit,
    pickMethod:  r.pickMethod,
    customerRef: r.customerRef,
    grpId:       r.grpId,
    orderQty:    r.orderQty,
    picklistQty: r.picklistQty,
  });
  row.eachCell((cell) => {
    cell.fill      = { type: 'pattern', pattern: 'solid', fgColor: { argb: fill } };
    cell.font      = { color: { argb: FONT_COLOR }, size: 10 };
    cell.alignment = { horizontal: 'left', vertical: 'middle' };
  });
}

sheet.views      = [{ state: 'frozen', ySplit: 1 }];
sheet.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: 13 } };

const outPath = join(process.env.HOME, 'Desktop', 'SP9K_PR01_Picklist.xlsx');
await wb.xlsx.writeFile(outPath);

console.log(`Written → ${outPath}`);
