// FILE: src/components/ZoneView3D.jsx
import { useMemo, useState, useCallback, memo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { Text } from '@react-three/drei';
import {
  BAY_W, BIN_W, POS_H, POS_D, LEVEL_H, SHELF_T,
  RACK_D, AISLE_W, CORRIDOR_SPACING,
} from '../utils/layout';

// ─── Box dimensions ───────────────────────────────────────────────
const BW = BIN_W * 0.86;
const BH = POS_H * 0.86;
const BD = POS_D * 0.82;

// ─── Color palettes ───────────────────────────────────────────────
const PALETTE = {
  S90S:     { box: '#1d4ed8', emissive: '#3b82f6', edge: '#93c5fd' },
  S60S:     { box: '#0e7490', emissive: '#06b6d4', edge: '#67e8f9' },
  B10S:     { box: '#c2410c', emissive: '#f97316', edge: '#fdba74' },
  _sel:     { box: '#b45309', emissive: '#fbbf24', edge: '#fef08a' },
  _hov:     { box: '#1e40af', emissive: '#60a5fa', edge: '#bfdbfe' },
  _def:     { box: '#5b21b6', emissive: '#8b5cf6', edge: '#c4b5fd' },
  _picked:  { box: '#052e16', emissive: '#22c55e', edge: '#4ade80' },
  _current: { box: '#78350f', emissive: '#fde047', edge: '#fef9c3' },
};

function getPalette(locType, sel, hov, isPicked, isCurrent) {
  if (isCurrent) return PALETTE._current;
  if (isPicked)  return PALETTE._picked;
  if (sel)       return PALETTE._sel;
  if (hov)       return PALETTE._hov;
  return PALETTE[locType] || PALETTE._def;
}

// ─── Shared geometries ────────────────────────────────────────────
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

  const p = getPalette(loc.locType, isSelected, hov, isPicked, isCurrentPick);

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

// ─── Single physical rack row (shared wall) ───────────────────────
function RackRow({ rowZ, width, maxLevels }) {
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
    <group>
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

// ─── ZoneView3D root ──────────────────────────────────────────────
export default function ZoneView3D({ zoneData, flatLocs, onSelectLocation, selectedId, demoPickSeq }) {
  const aisles = zoneData?.aisles || [];

  const rackRows = useMemo(() => {
    const rowMap = new Map();

    const updateRow = (rowIdx, halfBays, maxLevels) => {
      const rowZ  = rowIdx * CORRIDOR_SPACING;
      const width = halfBays * BAY_W;
      const prev  = rowMap.get(rowIdx) || { rowZ, width: 0, maxLevels: 0 };
      rowMap.set(rowIdx, {
        rowZ,
        width:     Math.max(prev.width, width),
        maxLevels: Math.max(prev.maxLevels, maxLevels),
      });
    };

    aisles.forEach((aisle, ai) => {
      const sortedR    = [...(aisle.racks || [])].sort((a, b) =>
        a.id.localeCompare(b.id, undefined, { numeric: true })
      );
      const n          = sortedR.length;
      const leftCount  = Math.ceil(n / 2);
      const rightCount = n - leftCount;
      const maxLvl     = Math.max(...sortedR.map((r) => r.levels?.length || 0), 1);

      updateRow(ai,     leftCount,  maxLvl);
      updateRow(ai + 1, rightCount, maxLvl);
    });

    return Array.from(rowMap.values()).sort((a, b) => a.rowZ - b.rowZ);
  }, [aisles]);

  const maxX = useMemo(() => {
    if (!flatLocs.length) return 10;
    return Math.max(...flatLocs.map((l) => l.worldPos[0])) + BIN_W / 2;
  }, [flatLocs]);

  return (
    <group>
      {rackRows.map((row, i) => (
        <RackRow key={`row-${i}`} rowZ={row.rowZ} width={row.width} maxLevels={row.maxLevels} />
      ))}
      <FloorMarkings aisles={aisles} maxX={maxX} />
      <LocationBoxes
        locations={flatLocs}
        selectedId={selectedId}
        onSelect={onSelectLocation}
        demoPickSeq={demoPickSeq}
      />
    </group>
  );
}
