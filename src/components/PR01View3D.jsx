// FILE: src/components/PR01View3D.jsx
// PR01-specific 3D view. Kept fully separate from ZoneView3D (SH01) so
// changes here cannot affect the SH01 layout.
//
// Key differences vs ZoneView3D:
//  • PALETTE includes P10R loc type.
//  • rackRows geometry is derived from actual flatLocs world positions so the
//    rack frame ends exactly where the last bin ends — no phantom empty space.
//  • maxLevels per row uses levelNumForY (actual level number) so the frame is
//    tall enough to cover the gap at level-01 when PR01 starts at level-02.

import { useMemo, useState, useCallback, memo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { Text } from '@react-three/drei';
import {
  BAY_W, BIN_W, POS_H, POS_D, LEVEL_H, SHELF_T,
  RACK_D, AISLE_W, CORRIDOR_SPACING,
} from '../utils/layout';
import { TRUCK_GAP, SECTION_BREAK, BLUE_BREAK } from '../utils/layout_pr01';

// bayIdx of red-zone start per aisle side (finite only)
const LEFT_BREAK  = Object.fromEntries(Object.entries(SECTION_BREAK).map(([k, v]) => [k, isFinite(v.left)  ? v.left  : undefined]).filter(([, v]) => v !== undefined));
const RIGHT_BREAK = Object.fromEntries(Object.entries(SECTION_BREAK).map(([k, v]) => [k, isFinite(v.right) ? v.right : undefined]).filter(([, v]) => v !== undefined));

// bayIdx of blue-zone start per aisle side (finite only)
const LEFT_BLUE  = Object.fromEntries(Object.entries(BLUE_BREAK).map(([k, v]) => [k, isFinite(v.left)  ? v.left  : undefined]).filter(([, v]) => v !== undefined));
const RIGHT_BLUE = Object.fromEntries(Object.entries(BLUE_BREAK).map(([k, v]) => [k, isFinite(v.right) ? v.right : undefined]).filter(([, v]) => v !== undefined));


// ─── Pinned racks (aisleId|rackId) ───────────────────────────────
const PINNED_RACKS = new Set([
  '001|047',
  '002|048',
  '002|047',
  '003|048',
  '003|047',
  '004|050',
  '004|051',
  '005|052',
  '005|051',
  '006|050',
  '006|051',
]);

// ─── Box dimensions ───────────────────────────────────────────────
const BW = BIN_W * 0.86;
const BH = POS_H * 0.86;
const BD = POS_D * 0.82;

// ─── Color palettes ───────────────────────────────────────────────────────────
const ZONE_PALETTE = {
  PP01: { box: '#92400e', emissive: '#f59e0b', edge: '#fde68a' },
  DP01: { box: '#164e63', emissive: '#22d3ee', edge: '#a5f3fc' },
};

const LOC_PALETTE = {
  S90S: { box: '#1d4ed8', emissive: '#3b82f6', edge: '#93c5fd' },
  S60S: { box: '#0e7490', emissive: '#06b6d4', edge: '#67e8f9' },
  B10S: { box: '#c2410c', emissive: '#f97316', edge: '#fdba74' },
  P10R: { box: '#065f46', emissive: '#10b981', edge: '#6ee7b7' },
};

const STATE_PALETTE = {
  _sel:     { box: '#b45309', emissive: '#fbbf24', edge: '#fef08a' },
  _hov:     { box: '#1e40af', emissive: '#60a5fa', edge: '#bfdbfe' },
  _def:     { box: '#5b21b6', emissive: '#8b5cf6', edge: '#c4b5fd' },
  _picked:  { box: '#052e16', emissive: '#22c55e', edge: '#4ade80' },
  _current: { box: '#78350f', emissive: '#fde047', edge: '#fef9c3' },
  _pinned:  { box: '#7f1d1d', emissive: '#ef4444', edge: '#fca5a5' },
  _blue:    { box: '#1e3a8a', emissive: '#3b82f6', edge: '#93c5fd' },
  _filler:  { box: '#0a0f1a', emissive: '#1e293b', edge: '#1e293b' },
};

function getPalette(locId, aisleId, rackId, isSmallZone, isBlueZone, zoneId, locType, sel, hov, isPicked, isCurrent) {
  if (isCurrent)                                                      return STATE_PALETTE._current;
  if (isPicked)                                                       return STATE_PALETTE._picked;
  if (sel)                                                            return STATE_PALETTE._sel;
  if (hov)                                                            return STATE_PALETTE._hov;
  if (isBlueZone)                                                      return STATE_PALETTE._blue;
  if (isSmallZone)                                                    return STATE_PALETTE._pinned;
  if (PINNED_RACKS.has(`${aisleId}|${rackId}`))                      return STATE_PALETTE._pinned;
  if (ZONE_PALETTE[zoneId])                                           return ZONE_PALETTE[zoneId];
  return LOC_PALETTE[locType]                                         || STATE_PALETTE._def;
}

// ─── Shared geometries ───────────────────────────────────────────
const _boxGeo  = new THREE.BoxGeometry(BW, BH, BD);
const _edgeGeo = new THREE.EdgesGeometry(_boxGeo);

// ─── Single location box ──────────────────────────────────────────
const LocationBox = memo(function LocationBox({ loc, isSelected, onSelect, isCurrentPick, isPicked }) {
  const [hov, setHov] = useState(false);
  const matRef = useRef();

  useFrame((state) => {
    if (isCurrentPick && matRef.current) {
      matRef.current.emissiveIntensity = 0.75 + Math.sin(state.clock.elapsedTime * 5) * 0.25;
    }
  });

  if (loc.isFiller) {
    return (
      <group position={loc.worldPos}>
        <mesh geometry={_boxGeo}>
          <meshStandardMaterial color={STATE_PALETTE._filler.box} emissive={STATE_PALETTE._filler.emissive} emissiveIntensity={0.05} roughness={0.9} metalness={0.0} transparent opacity={0.18} />
        </mesh>
        <lineSegments geometry={_edgeGeo}>
          <lineBasicMaterial color={STATE_PALETTE._filler.edge} transparent opacity={0.12} />
        </lineSegments>
      </group>
    );
  }

  const p = getPalette(loc.id, loc.aisleId, loc.rackId, loc.isSmallZone, loc.isBlueZone, loc.zoneId, loc.locType, isSelected, hov, isPicked, isCurrentPick);

  const onClick = useCallback((e) => { e.stopPropagation(); onSelect(loc); }, [loc, onSelect]);
  const onOver  = useCallback((e) => { e.stopPropagation(); setHov(true);  document.body.style.cursor = 'pointer'; }, []);
  const onOut   = useCallback(() => { setHov(false); document.body.style.cursor = 'auto'; }, []);

  const ei = isCurrentPick ? 1.0 : isPicked ? 0.12 : isSelected ? 0.80 : hov ? 0.55 : 0.40;
  const eo = isCurrentPick ? 1.0 : isPicked ? 0.20 : isSelected ? 1.00 : hov ? 1.00 : 0.75;

  return (
    <group position={loc.worldPos}>
      <mesh geometry={_boxGeo} onClick={onClick} onPointerOver={onOver} onPointerOut={onOut} castShadow>
        <meshStandardMaterial ref={matRef} color={p.box} emissive={p.emissive} emissiveIntensity={ei} roughness={0.25} metalness={0.15} />
      </mesh>
      <lineSegments geometry={_edgeGeo}>
        <lineBasicMaterial color={p.edge} transparent opacity={eo} />
      </lineSegments>
    </group>
  );
});

function LocationBoxes({ locations, selectedId, onSelect, demoPickSeq }) {
  return (
    <>
      {locations.map((loc) => (
        <LocationBox
          key={loc.id}
          loc={loc}
          isSelected={selectedId === loc.id}
          isCurrentPick={demoPickSeq !== null && loc.pickSeq === demoPickSeq}
          isPicked={demoPickSeq !== null && loc.pickSeq < demoPickSeq}
          onSelect={onSelect}
        />
      ))}
    </>
  );
}

// ─── Single physical rack row section ────────────────────────────
function RackRow({ rowZ, startX, width, maxLevels }) {
  if (!width || !maxLevels) return null;

  const totalH = maxLevels * LEVEL_H;
  const UW  = 0.055;
  const BHH = 0.05;
  const BDH = 0.07;

  const numBays   = Math.round(width / BAY_W);
  const uprightXs = useMemo(() => {
    const xs = [];
    for (let i = 0; i <= numBays; i++) xs.push(i * BAY_W);
    return xs;
  }, [numBays]);

  return (
    <group position={[startX, 0, 0]}>
      {uprightXs.map((x) => (
        <mesh key={`uf-${x}`} position={[x, totalH / 2, rowZ]}>
          <boxGeometry args={[UW, totalH, UW]} />
          <meshStandardMaterial color="#0f2244" roughness={0.5} metalness={0.65} />
        </mesh>
      ))}
      {uprightXs.map((x) => (
        <mesh key={`ub-${x}`} position={[x, totalH / 2, rowZ + RACK_D]}>
          <boxGeometry args={[UW, totalH, UW]} />
          <meshStandardMaterial color="#0f2244" roughness={0.5} metalness={0.65} />
        </mesh>
      ))}
      {Array.from({ length: maxLevels }, (_, li) => {
        const y = li * LEVEL_H + SHELF_T;
        return (
          <group key={`lv-${li}`}>
            <mesh position={[width / 2, y, rowZ]}>
              <boxGeometry args={[width, BHH, BDH]} />
              <meshStandardMaterial color="#1d4ed8" roughness={0.4} metalness={0.55} />
            </mesh>
            <mesh position={[width / 2, y, rowZ + RACK_D]}>
              <boxGeometry args={[width, BHH, BDH]} />
              <meshStandardMaterial color="#1d4ed8" roughness={0.4} metalness={0.55} />
            </mesh>
            <mesh position={[width / 2, y + 0.02, rowZ + RACK_D / 2]}>
              <boxGeometry args={[width, 0.025, RACK_D]} />
              <meshStandardMaterial color="#1e3a8a" roughness={0.7} metalness={0.2} transparent opacity={0.40} />
            </mesh>
          </group>
        );
      })}
      <mesh position={[width / 2, totalH / 2, rowZ + RACK_D / 2]}>
        <boxGeometry args={[width, totalH, 0.018]} />
        <meshStandardMaterial color="#080e1a" roughness={0.9} transparent opacity={0.75} />
      </mesh>
      <mesh position={[width / 2, totalH + UW / 2, rowZ + RACK_D / 2]}>
        <boxGeometry args={[width + UW, UW, RACK_D + UW]} />
        <meshStandardMaterial color="#0f2244" roughness={0.5} metalness={0.65} />
      </mesh>
    </group>
  );
}

// ─── Truck aisle markers ─────────────────────────────────────────
function GapStripe({ x, centZ, spanZ }) {
  return (
    <group>
      <mesh position={[x, 0.004, centZ]}>
        <boxGeometry args={[TRUCK_GAP * 0.92, 0.008, spanZ]} />
        <meshStandardMaterial color="#ca8a04" roughness={1} transparent opacity={0.22} />
      </mesh>
      <mesh position={[x - TRUCK_GAP / 2 + 0.08, 0.005, centZ]}>
        <boxGeometry args={[0.08, 0.01, spanZ]} />
        <meshStandardMaterial color="#fbbf24" roughness={1} />
      </mesh>
      <mesh position={[x + TRUCK_GAP / 2 - 0.08, 0.005, centZ]}>
        <boxGeometry args={[0.08, 0.01, spanZ]} />
        <meshStandardMaterial color="#fbbf24" roughness={1} />
      </mesh>
    </group>
  );
}

function TruckAisleMarkers({ flatLocs }) {
  const { blueGapX, redGapX, centZ, spanZ } = useMemo(() => {
    const blueLocs = flatLocs.filter((l) => !l.isFiller && l.isBlueZone);
    const redLocs  = flatLocs.filter((l) => !l.isFiller && l.isSmallZone);
    const allZ     = flatLocs.map((l) => l.worldPos[2]);

    if (!allZ.length) return { blueGapX: null, redGapX: null, centZ: 0, spanZ: 1 };

    const minZ = Math.min(...allZ);
    const maxZ = Math.max(...allZ) + RACK_D;
    const cZ   = (minZ + maxZ) / 2;
    const sZ   = maxZ - minZ + 1.5;

    const blueGapX = blueLocs.length
      ? Math.min(...blueLocs.map((l) => l.worldPos[0])) - BIN_W / 2 - TRUCK_GAP / 2
      : null;
    const redGapX = redLocs.length
      ? Math.min(...redLocs.map((l) => l.worldPos[0])) - BIN_W / 2 - TRUCK_GAP / 2
      : null;

    return { blueGapX, redGapX, centZ: cZ, spanZ: sZ };
  }, [flatLocs]);

  return (
    <group>
      {blueGapX !== null && <GapStripe x={blueGapX} centZ={centZ} spanZ={spanZ} />}
      {redGapX  !== null && <GapStripe x={redGapX}  centZ={centZ} spanZ={spanZ} />}
    </group>
  );
}

// ─── Floor markings + aisle labels ───────────────────────────────
function FloorMarkings({ aisles, maxX }) {
  return (
    <group>
      {aisles.map((aisle, ai) => {
        const corrStart = ai * CORRIDOR_SPACING + RACK_D;
        const corrEnd   = (ai + 1) * CORRIDOR_SPACING;
        const corrCentZ = (corrStart + corrEnd) / 2;

        return (
          <group key={`fm-${ai}`}>
            <mesh position={[maxX / 2, 0.003, corrStart + 0.05]}>
              <boxGeometry args={[maxX, 0.006, 0.10]} />
              <meshStandardMaterial color="#ca8a04" roughness={1} metalness={0} />
            </mesh>
            <mesh position={[maxX / 2, 0.003, corrEnd - 0.05]}>
              <boxGeometry args={[maxX, 0.006, 0.10]} />
              <meshStandardMaterial color="#ca8a04" roughness={1} metalness={0} />
            </mesh>
            <Text
              position={[maxX / 2, 0.01, corrCentZ]}
              rotation={[-Math.PI / 2, 0, 0]}
              fontSize={0.45}
              color="#1a3050"
              anchorX="center"
              anchorY="middle"
              letterSpacing={0.04}
            >
              {aisle.id}
            </Text>
          </group>
        );
      })}
    </group>
  );
}

// ─── PR01View3D root ──────────────────────────────────────────────
export default function PR01View3D({ zoneData, flatLocs, onSelectLocation, selectedId, demoPickSeq }) {
  const aisles = zoneData?.aisles || [];

  // Three separate rack-frame sections per row: green / blue / red.
  // Each section type shares the same global startX and endX across all rows
  // so they "start in a line, end in a line". Rows with no locations in a
  // section still get a frame drawn (keeping the physical space).
  const rackSections = useMemo(() => {
    const PARTS = ['green', 'blue', 'red'];

    // Per-row, per-part accumulator
    const rowMap = new Map();
    for (const loc of flatLocs) {
      const rowIdx = loc.isLeft ? loc.aisleIdx : loc.aisleIdx + 1;
      const rowZ   = rowIdx * CORRIDOR_SPACING;
      const [x]    = loc.worldPos;
      const lvl    = loc.levelNumForY || (loc.levelIdx + 1);
      const part   = loc.isSmallZone ? 'red' : loc.isBlueZone ? 'blue' : 'green';

      if (!rowMap.has(rowIdx)) {
        rowMap.set(rowIdx, {
          rowZ,
          green: { minX: Infinity, maxX: -Infinity, maxLvl: 0 },
          blue:  { minX: Infinity, maxX: -Infinity, maxLvl: 0 },
          red:   { minX: Infinity, maxX: -Infinity, maxLvl: 0 },
        });
      }
      const s = rowMap.get(rowIdx)[part];
      s.minX   = Math.min(s.minX, x - BIN_W / 2);
      s.maxX   = Math.max(s.maxX, x + BIN_W / 2);
      s.maxLvl = Math.max(s.maxLvl, lvl);
    }

    // Global per-part bounds for alignment
    const g = {};
    for (const p of PARTS) {
      g[p] = { startX: Infinity, endX: -Infinity, maxLvl: 0 };
    }
    for (const [, row] of rowMap) {
      for (const p of PARTS) {
        const s = row[p];
        if (s.maxX > s.minX) {
          g[p].startX = Math.min(g[p].startX, s.minX);
          g[p].endX   = Math.max(g[p].endX,   s.maxX);
          g[p].maxLvl = Math.max(g[p].maxLvl, s.maxLvl);
        }
      }
    }

    // Emit one entry per row per part (using global bounds for alignment)
    const sections = [];
    for (const [rowIdx, row] of rowMap) {
      for (const p of PARTS) {
        if (g[p].endX <= g[p].startX) continue; // part has no locations anywhere
        sections.push({
          key:       `${rowIdx}-${p}`,
          rowZ:      row.rowZ,
          startX:    g[p].startX,
          width:     g[p].endX - g[p].startX,
          maxLevels: g[p].maxLvl,
        });
      }
    }

    return sections.sort((a, b) => a.rowZ - b.rowZ);
  }, [flatLocs]);

  const maxX = useMemo(() => {
    if (!flatLocs.length) return 10;
    return Math.max(...flatLocs.map((l) => l.worldPos[0])) + BIN_W / 2;
  }, [flatLocs]);

  return (
    <group>
      {rackSections.map((sec) => (
        <RackRow key={sec.key} rowZ={sec.rowZ} startX={sec.startX} width={sec.width} maxLevels={sec.maxLevels} />
      ))}
      <FloorMarkings aisles={aisles} maxX={maxX} />
      <TruckAisleMarkers flatLocs={flatLocs} />
      <LocationBoxes
        locations={flatLocs}
        selectedId={selectedId}
        onSelect={onSelectLocation}
        demoPickSeq={demoPickSeq}
      />

    </group>
  );
}
