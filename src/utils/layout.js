// FILE: src/utils/layout.js
//
// PHYSICAL LAYOUT (top-down, Z-axis is depth into warehouse):
//
//  [Row 0: outer wall]
//  ════════ AISLE 101 corridor (2.80 m) ════════
//  [Row 1: shared — 101 RIGHT face | 102 LEFT face]
//  ════════ AISLE 102 corridor ════════
//  [Row 2: shared — 102 RIGHT face | 103 LEFT face]
//  ...
//  [Row 8: outer wall right]
//
// Each aisle corridor has 8 racks on LEFT wall + 8 racks on RIGHT wall (U-turn).
// RIGHT racks are numbered after LEFT and placed in REVERSED X order
// so rack 8 and rack 9 share the same X bay at the U-turn end.

export const BAY_W  = 1.35;          // total width of one rack bay (3 bin positions)
export const BIN_W  = BAY_W / 3;     // width of one bin  ≈ 0.45 m
export const POS_H  = 0.82;          // bin height
export const POS_D  = 0.55;          // bin depth (front-to-back inside rack)
export const LEVEL_H = 1.28;
export const SHELF_T = 0.04;
export const RACK_D  = 1.50;         // rack row depth (front face to back face)
export const AISLE_W = 2.80;         // corridor width
export const CORRIDOR_SPACING = RACK_D + AISLE_W;  // 4.30 m  rack-row-to-rack-row pitch

/**
 * Build a flat array of locations with correct 3-D world positions.
 *
 * For each aisle:
 *   – first  ceil(N/2) racks → LEFT wall  (Z = inner face of left rack row)
 *   – remaining             → RIGHT wall (Z = inner face of right rack row)
 *     RIGHT racks are placed in REVERSED X order (U-turn effect).
 */
export function buildFlatLocations(zoneData) {
  const result = [];
  const aisles = zoneData.aisles || [];

  aisles.forEach((aisle, aisleIdx) => {
    const sortedRacks = [...(aisle.racks || [])].sort((a, b) =>
      a.id.localeCompare(b.id, undefined, { numeric: true })
    );
    const numRacks = sortedRacks.length;

    // Z for bins on each wall face (just inside the rack face so they're visible)
    const leftZ  = aisleIdx * CORRIDOR_SPACING + RACK_D - POS_D / 2;
    const rightZ = (aisleIdx + 1) * CORRIDOR_SPACING + POS_D / 2;

    sortedRacks.forEach((rack, rackIdx) => {
      // Odd racks (001, 003, 005 …) → LEFT wall  (even rackIdx 0, 2, 4 …)
      // Even racks (002, 004, 006 …) → RIGHT wall (odd rackIdx 1, 3, 5 …)
      // Each pair shares the same bay so they face each other directly across the aisle.
      const isLeft = rackIdx % 2 === 0;
      const bayIdx = Math.floor(rackIdx / 2);

      const sortedLevels = [...(rack.levels || [])].sort((a, b) =>
        a.id.localeCompare(b.id, undefined, { numeric: true })
      );

      sortedLevels.forEach((level, levelIdx) => {
        (level.locs || []).forEach((loc) => {
          const posNum = parseInt(loc.pos, 10) || 1;

          const worldX = bayIdx  * BAY_W + (posNum - 1) * BIN_W + BIN_W / 2;
          const worldY = levelIdx * LEVEL_H + SHELF_T + POS_H / 2;
          const worldZ = isLeft ? leftZ : rightZ;

          result.push({
            id:      loc.id,
            zoneId:  zoneData.id,
            aisleId: aisle.id,
            rackId:  rack.id,
            levelId: level.id,
            pos:     loc.pos,
            locType:    loc.locType,
            alias:      loc.alias,
            putSubzone: loc.putSubzone,
            putSeq:     loc.putSeq,
            getSeq:     loc.getSeq,
            aisleIdx,
            rackIdx,
            levelIdx,
            isLeft,
            bayIdx,
            worldPos: [worldX, worldY, worldZ],
          });
        });
      });
    });
  });

  // ── Second pass: assign pick sequence codes ───────────────────
  // Format: AABBLL
  //   AA = 1-based aisle index (101→1, 102→2 …)
  //   BB = 1-based rack pick order within the aisle (resets per aisle, follows serpentine)
  //   LL = level number (1–4)
  // All positions at the same rack+level share one code.
  // Serpentine: even aisleIdx → bays 0→max, odd aisleIdx → bays max→0.
  const aisleIdxs = [...new Set(result.map((l) => l.aisleIdx))].sort((a, b) => a - b);

  for (const ai of aisleIdxs) {
    const aisleLocs    = result.filter((l) => l.aisleIdx === ai);
    const maxBay       = Math.max(...aisleLocs.map((l) => l.bayIdx));
    const maxLevel     = Math.max(...aisleLocs.map((l) => l.levelIdx));
    const aislePickIdx = ai + 1;

    const goForward = ai % 2 === 0;
    const bayOrder  = Array.from({ length: maxBay + 1 }, (_, i) =>
      goForward ? i : maxBay - i
    );

    let rackOrder = 0;

    for (const bay of bayOrder) {
      const leftOrder  = ++rackOrder;
      const rightOrder = ++rackOrder;

      for (let lvl = 0; lvl <= maxLevel; lvl++) {
        const levelNum = lvl + 1;
        aisleLocs
          .filter((l) => l.isLeft && l.bayIdx === bay && l.levelIdx === lvl)
          .forEach((loc) => { loc.pickSeq = aislePickIdx * 10000 + leftOrder * 10 + levelNum; });
        aisleLocs
          .filter((l) => !l.isLeft && l.bayIdx === bay && l.levelIdx === lvl)
          .forEach((loc) => { loc.pickSeq = aislePickIdx * 10000 + rightOrder * 10 + levelNum; });
      }
    }
  }

  return result;
}

/** Bounding box + centre. */
export function getZoneDimensions(flatLocs) {
  if (!flatLocs.length)
    return { maxX: 10, maxY: 5, maxZ: 10, centerX: 5, centerZ: 5 };

  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  let minX =  Infinity, minZ =  Infinity;

  for (const loc of flatLocs) {
    const [x, y, z] = loc.worldPos;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
    if (z > maxZ) maxZ = z;
    if (x < minX) minX = x;
    if (z < minZ) minZ = z;
  }

  return { maxX, maxY, maxZ, centerX: (minX + maxX) / 2, centerZ: (minZ + maxZ) / 2 };
}
