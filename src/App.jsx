// FILE: src/App.jsx
import { useState, useEffect, useMemo, useCallback } from 'react';
import * as XLSX from 'xlsx';
import WarehouseScene from './components/WarehouseScene';
import { InfoPanel } from './components/InfoPanel';
import { buildFlatLocations } from './utils/layout';
import { buildFlatLocationsPR01 } from './utils/layout_pr01';

// ─── Loading Spinner ──────────────────────────────────────────────
function LoadingSpinner() {
  return (
    <div style={S.loadingRoot}>
      <style>{`@keyframes wms-spin{to{transform:rotate(360deg)}}`}</style>
      <div style={S.spinnerWrap}>
        <div style={S.spinner} />
      </div>
      <p style={S.loadingText}>Loading warehouse data...</p>
    </div>
  );
}

// ─── Demo Controls ────────────────────────────────────────────────
const SPEEDS = [
  { label: 'Slow',   ms: 1200 },
  { label: 'Normal', ms: 500  },
  { label: 'Fast',   ms: 120  },
  { label: 'Turbo',  ms: 30   },
];

function DemoControls({ pickCode, step, maxStep, playing, speed, onReset, onPrev, onNext, onTogglePlay, onStop, onSpeedChange }) {
  const pct      = maxStep > 0 ? Math.min((step / maxStep) * 100, 100) : 0;
  const finished = step >= maxStep;

  return (
    <div style={SD.root}>
      {/* Controls row */}
      <div style={SD.row}>
        <button style={SD.iconBtn} onClick={onReset} title="Reset to start">⏮</button>
        <button
          style={{ ...SD.iconBtn, ...(step <= 1 ? SD.btnDisabled : {}) }}
          onClick={onPrev}
          disabled={step <= 1}
        >◀</button>
        <button
          style={{ ...SD.iconBtn, ...SD.playBtn, ...(finished ? SD.btnDisabled : {}) }}
          onClick={onTogglePlay}
          disabled={finished}
        >
          {playing ? '⏸' : '▶'}
        </button>
        <button
          style={{ ...SD.iconBtn, ...(finished ? SD.btnDisabled : {}) }}
          onClick={onNext}
          disabled={finished}
        >▶</button>

        <div style={SD.counter}>
          <span style={SD.counterLabel}>Seq</span>
          <span style={SD.counterVal}>{pickCode ?? '—'}</span>
          <span style={SD.counterStep}>({step} / {maxStep})</span>
          {finished && <span style={SD.doneBadge}>✓ Done</span>}
        </div>

        <button style={{ ...SD.iconBtn, ...SD.exitBtn }} onClick={onStop}>✕ Exit</button>
      </div>

      {/* Progress bar */}
      <div style={SD.barWrap}>
        <div style={{
          ...SD.barFill,
          width: `${pct}%`,
          background: finished ? '#22c55e' : 'linear-gradient(90deg, #1d4ed8, #7c3aed)',
        }} />
      </div>

      {/* Speed row */}
      <div style={SD.speedRow}>
        <span style={SD.speedLabel}>Speed</span>
        {SPEEDS.map((s) => (
          <button
            key={s.ms}
            style={{ ...SD.speedBtn, ...(speed === s.ms ? SD.speedActive : {}) }}
            onClick={() => onSpeedChange(s.ms)}
          >
            {s.label}
          </button>
        ))}
      </div>
    </div>
  );
}

// ─── App ─────────────────────────────────────────────────────────
export default function App() {
  const [warehouseData, setWarehouseData]     = useState(null);
  const [loading, setLoading]                 = useState(true);
  const [activeZoneId, setActiveZoneId]       = useState(null);
  const [selectedLocation, setSelectedLocation] = useState(null);

  // Demo state
  const [demoActive,  setDemoActive]  = useState(false);
  const [demoPlaying, setDemoPlaying] = useState(false);
  const [demoPickSeq, setDemoPickSeq] = useState(1);
  const [demoSpeed,   setDemoSpeed]   = useState(500);

  useEffect(() => {
    Promise.all([
      fetch('/warehouseData.json').then((r) => r.json()),
      fetch('/pr01Data.json').then((r) => r.json()),
    ])
      .then(([sh01, pr01]) => {
        const combined = [...sh01, ...pr01];
        setWarehouseData(combined);
        if (combined.length > 0) setActiveZoneId(combined[0].id);
        setLoading(false);
      })
      .catch((err) => {
        console.error('Failed to load warehouse data:', err);
        setLoading(false);
      });
  }, []);

  const activeZone = useMemo(() => {
    if (!warehouseData || !activeZoneId) return null;
    return warehouseData.find((z) => z.id === activeZoneId) || null;
  }, [warehouseData, activeZoneId]);

  // Flat locations — use zone-specific build function so SH01 logic is never touched
  const flatLocs = useMemo(() => {
    if (!activeZone) return [];
    if (activeZone.id === 'PR01') return buildFlatLocationsPR01(activeZone);
    return buildFlatLocations(activeZone);
  }, [activeZone]);

  // Sorted unique pickSeq integers — one entry per rack+level group
  const demoSeqList = useMemo(() => {
    if (!flatLocs.length) return [];
    return [...new Set(flatLocs.filter((l) => l.pickSeq != null).map((l) => l.pickSeq))].sort((a, b) => a - b);
  }, [flatLocs]);

  // pickSeq → display code string
  // PR01/PP01/DP01 → use pickCode (e.g. "7110101")
  // SH01 → fall back to String(pickSeq) (e.g. "10011")
  const demoCodeMap = useMemo(() => {
    const map = new Map();
    for (const loc of flatLocs) {
      if (loc.pickSeq != null && !map.has(loc.pickSeq)) {
        map.set(loc.pickSeq, loc.pickCode ?? String(loc.pickSeq));
      }
    }
    return map;
  }, [flatLocs]);

  const totalLocations = useMemo(() => {
    if (!warehouseData) return 0;
    let count = 0;
    for (const zone of warehouseData) {
      for (const aisle of zone.aisles || []) {
        for (const rack of aisle.racks || []) {
          for (const level of rack.levels || []) {
            count += (level.locs || []).length;
          }
        }
      }
    }
    return count;
  }, [warehouseData]);

  // Demo: auto-select first loc at current pick code so InfoPanel tracks it
  useEffect(() => {
    if (!demoActive || !flatLocs.length) return;
    const code = demoSeqList[demoPickSeq - 1];
    const loc  = flatLocs.find((l) => l.pickSeq === code);
    if (loc) setSelectedLocation(loc);
  }, [demoPickSeq, demoActive, flatLocs, demoSeqList]);

  // Demo: auto-advance through unique pick codes
  useEffect(() => {
    if (!demoPlaying) return;
    const id = setInterval(() => {
      setDemoPickSeq((prev) => {
        if (prev >= demoSeqList.length) { setDemoPlaying(false); return prev; }
        return prev + 1;
      });
    }, demoSpeed);
    return () => clearInterval(id);
  }, [demoPlaying, demoSpeed, demoSeqList.length]);

  const exportXLSX = useCallback(() => {
    if (!warehouseData) return;

    // Collect all flat locs grouped by zoneId
    const byZone = {};
    for (const zone of warehouseData) {
      let locs;
      if (zone.id === 'PR01') locs = buildFlatLocationsPR01(zone);
      else locs = buildFlatLocations(zone);

      for (const loc of locs) {
        if (loc.isFiller || loc.pickSeq == null) continue;
        const zid = loc.zoneId ?? zone.id;
        if (!byZone[zid]) byZone[zid] = [];
        byZone[zid].push(loc);
      }
    }

    const wb = XLSX.utils.book_new();
    const ZONE_ORDER = ['DP01', 'PP01', 'PR01'];
    const zoneIds = ZONE_ORDER.filter((z) => byZone[z]);

    for (const zid of zoneIds) {
      const rows = byZone[zid]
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

    XLSX.writeFile(wb, 'warehouse_sequence.xlsx');
  }, [warehouseData]);

  const startDemo = useCallback(() => {
    setDemoPickSeq(1);
    setDemoActive(true);
    setDemoPlaying(true);
  }, []);

  const stopDemo = useCallback(() => {
    setDemoActive(false);
    setDemoPlaying(false);
    setDemoPickSeq(1);
    setSelectedLocation(null);
  }, []);

  const handleSelectLocation = useCallback((loc) => {
    if (demoActive) {
      const idx = demoSeqList.indexOf(loc.pickSeq);
      if (idx >= 0) setDemoPickSeq(idx + 1);
      setDemoPlaying(false);
    } else {
      setSelectedLocation((prev) => (prev?.id === loc.id ? null : loc));
    }
  }, [demoActive, demoSeqList]);

  if (loading) return <LoadingSpinner />;

  return (
    <div style={S.root}>
      {/* ── Top bar ── */}
      <div style={S.topBar}>
        {/* Logo */}
        <div style={S.brand}>
          <div style={S.logoBox}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
              <polyline points="9 22 9 12 15 12 15 22" />
            </svg>
          </div>
          <span style={S.logoText}>WMS 3D</span>
        </div>

        {/* Zone label */}
        <div style={S.tabBar}>
          <div style={S.zoneLabel}>
            <button
              style={{ ...S.zonePillBtn, ...(activeZoneId === 'SH01' ? S.zonePillActive : S.zonePillDim) }}
              onClick={() => { stopDemo(); setSelectedLocation(null); setActiveZoneId('SH01'); }}
            >SH01</button>
            <span style={S.zoneSep}>|</span>
            <button
              style={{ ...S.zonePillBtn, ...(activeZoneId === 'PR01' ? S.zonePillPr01Active : S.zonePillPr01Dim) }}
              onClick={() => { stopDemo(); setSelectedLocation(null); setActiveZoneId('PR01'); }}
            >PR01</button>
          </div>
          <div style={S.aisleChip}>
            <span style={S.aisleVal}>{activeZone?.aisles?.length ?? 0}</span>
            <span style={S.aisleLabel}>aisles</span>
          </div>
        </div>

        {/* Stats */}
        <div style={S.statsChip}>
          <span style={S.statsValue}>{totalLocations.toLocaleString()}</span>
          <span style={S.statsLabel}>locations</span>
        </div>

        {/* Export CSV */}
        <button style={S.exportBtn} onClick={exportXLSX} disabled={!warehouseData}>
          ↓ Export
        </button>

        {/* Demo toggle */}
        {!demoActive ? (
          <button style={S.demoBtn} onClick={startDemo} disabled={!activeZone}>
            ▶ Demo
          </button>
        ) : (
          <div style={S.demoBtnLive}>
            <span style={S.liveDot} />
            Live
          </div>
        )}
      </div>

      {/* ── Main body ── */}
      <div style={S.body}>
        <div style={S.canvasWrap}>
          {activeZone && (
            <WarehouseScene
              key={activeZone.id}
              zoneData={activeZone}
              flatLocs={flatLocs}
              onSelectLocation={handleSelectLocation}
              selectedId={selectedLocation?.id}
              demoPickSeq={demoActive ? (demoSeqList[demoPickSeq - 1] ?? null) : null}
            />
          )}
          {!activeZone && (
            <div style={S.noZone}>
              <span style={S.noZoneText}>Select a zone above to view</span>
            </div>
          )}
        </div>

        {/* Info panel */}
        <div style={S.infoOverlay}>
          <InfoPanel selected={selectedLocation} />
        </div>

        {/* Demo controls overlay */}
        {demoActive && (
          <DemoControls
            pickCode={demoCodeMap.get(demoSeqList[demoPickSeq - 1]) ?? '—'}
            step={demoPickSeq}
            maxStep={demoSeqList.length}
            playing={demoPlaying}
            speed={demoSpeed}
            onReset={() => { setDemoPickSeq(1); setDemoPlaying(false); }}
            onPrev={() => setDemoPickSeq((p) => Math.max(1, p - 1))}
            onNext={() => setDemoPickSeq((p) => Math.min(demoSeqList.length, p + 1))}
            onTogglePlay={() => setDemoPlaying((p) => !p)}
            onStop={stopDemo}
            onSpeedChange={setDemoSpeed}
          />
        )}
      </div>

      <style>{`@keyframes wms-spin{to{transform:rotate(360deg)}} @keyframes wms-pulse{0%,100%{opacity:1}50%{opacity:0.4}}`}</style>
    </div>
  );
}

// ─── Styles ───────────────────────────────────────────────────────
const S = {
  root: {
    width: '100vw', height: '100vh',
    display: 'flex', flexDirection: 'column',
    background: '#060d1a',
    fontFamily: 'system-ui, -apple-system, sans-serif',
    overflow: 'hidden',
  },
  loadingRoot: {
    width: '100vw', height: '100vh', background: '#060d1a',
    display: 'flex', flexDirection: 'column', alignItems: 'center',
    justifyContent: 'center', gap: 20,
    fontFamily: 'system-ui, -apple-system, sans-serif',
  },
  spinnerWrap: { width: 48, height: 48, display: 'flex', alignItems: 'center', justifyContent: 'center' },
  spinner: {
    width: 40, height: 40, borderRadius: '50%',
    border: '3px solid #1a2540', borderTopColor: '#3b82f6',
    animation: 'wms-spin 0.9s linear infinite',
  },
  loadingText: { color: '#334155', fontSize: 13, margin: 0 },

  topBar: {
    display: 'flex', alignItems: 'center', gap: 20, padding: '0 20px',
    height: 52, background: '#080f1e', borderBottom: '1px solid #1a2540',
    flexShrink: 0, zIndex: 20,
  },
  brand:   { display: 'flex', alignItems: 'center', gap: 9, flexShrink: 0 },
  logoBox: {
    width: 30, height: 30, borderRadius: 7,
    background: 'linear-gradient(135deg, #1d4ed8, #6d28d9)',
    display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0,
  },
  logoText: { color: '#e2e8f0', fontSize: 14, fontWeight: 700, letterSpacing: '0.06em' },

  tabBar:     { display: 'flex', alignItems: 'center', gap: 12, flex: 1 },
  zoneLabel:  { display: 'flex', alignItems: 'center', gap: 8 },
  zonePillBtn: {
    borderRadius: 20, fontSize: 12, fontWeight: 700, letterSpacing: '0.06em',
    padding: '3px 14px', cursor: 'pointer', lineHeight: 1.4,
    fontFamily: 'system-ui, -apple-system, sans-serif',
    WebkitAppearance: 'none', appearance: 'none', outline: 'none',
    userSelect: 'none', transition: 'all 0.15s ease',
  },
  zonePillActive:    { background: 'rgba(59,130,246,0.15)', border: '1px solid #1d4ed8', color: '#60a5fa' },
  zonePillDim:       { background: 'rgba(255,255,255,0.04)', border: '1px solid #1a2540', color: '#334155' },
  zonePillPr01Active:{ background: 'rgba(6,95,70,0.18)', border: '1px solid #065f46', color: '#34d399' },
  zonePillPr01Dim:   { background: 'rgba(255,255,255,0.04)', border: '1px solid #1a2540', color: '#334155' },
  zoneSep: { color: '#334155', fontSize: 14, userSelect: 'none' },
  aisleChip: {
    display: 'flex', alignItems: 'baseline', gap: 4,
    background: '#0d1526', border: '1px solid #1a2540',
    borderRadius: 20, padding: '3px 12px',
  },
  aisleVal:   { color: '#94a3b8', fontSize: 13, fontWeight: 700, fontFamily: 'monospace' },
  aisleLabel: { color: '#334155', fontSize: 11, letterSpacing: '0.04em' },

  statsChip: {
    display: 'flex', alignItems: 'baseline', gap: 5, flexShrink: 0,
    background: '#0d1526', border: '1px solid #1a2540',
    borderRadius: 20, padding: '4px 14px',
  },
  statsValue: { color: '#94a3b8', fontSize: 13, fontWeight: 700, fontFamily: 'monospace' },
  statsLabel: { color: '#334155', fontSize: 11, letterSpacing: '0.04em' },

  exportBtn: {
    background: 'rgba(15,23,42,0.7)', border: '1px solid #1e3a5f',
    borderRadius: 20, color: '#64748b',
    fontSize: 12, fontWeight: 700, letterSpacing: '0.06em',
    padding: '5px 16px', cursor: 'pointer',
    fontFamily: 'system-ui, -apple-system, sans-serif', flexShrink: 0,
    WebkitAppearance: 'none', appearance: 'none',
  },
  demoBtn: {
    background: 'linear-gradient(135deg, rgba(29,78,216,0.25), rgba(109,40,217,0.25))',
    border: '1px solid #1d4ed8', borderRadius: 20, color: '#60a5fa',
    fontSize: 12, fontWeight: 700, letterSpacing: '0.06em',
    padding: '5px 18px', cursor: 'pointer',
    fontFamily: 'system-ui, -apple-system, sans-serif', flexShrink: 0,
  },
  demoBtnLive: {
    display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0,
    background: 'rgba(34,197,94,0.1)', border: '1px solid #16a34a',
    borderRadius: 20, color: '#4ade80',
    fontSize: 12, fontWeight: 700, letterSpacing: '0.06em',
    padding: '5px 18px',
  },
  liveDot: {
    width: 7, height: 7, borderRadius: '50%',
    background: '#22c55e', animation: 'wms-pulse 1.2s ease-in-out infinite',
    display: 'inline-block',
  },

  body:      { flex: 1, position: 'relative', overflow: 'hidden' },
  canvasWrap: { width: '100%', height: '100%' },
  noZone:    { width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center' },
  noZoneText: { color: '#1e3a5f', fontSize: 14 },
  infoOverlay: { position: 'absolute', top: 14, right: 14, zIndex: 10, pointerEvents: 'auto' },
};

// ─── Demo controls styles ─────────────────────────────────────────
const SD = {
  root: {
    position: 'absolute', bottom: 20, left: '50%', transform: 'translateX(-50%)',
    background: 'rgba(6,13,26,0.96)', border: '1px solid #1a2540',
    borderRadius: 14, backdropFilter: 'blur(20px)', WebkitBackdropFilter: 'blur(20px)',
    padding: '14px 20px', display: 'flex', flexDirection: 'column', gap: 10,
    minWidth: 480, boxShadow: '0 8px 40px rgba(0,0,0,0.7)', zIndex: 20, pointerEvents: 'auto',
  },
  row: { display: 'flex', alignItems: 'center', gap: 8 },
  iconBtn: {
    background: '#0d1526', border: '1px solid #1a2540', borderRadius: 8,
    color: '#94a3b8', fontSize: 15, padding: '6px 14px', cursor: 'pointer',
    fontFamily: 'system-ui, -apple-system, sans-serif', lineHeight: 1.4,
    userSelect: 'none',
  },
  playBtn: {
    background: 'linear-gradient(135deg, #1d4ed8, #6d28d9)',
    borderColor: '#3b82f6', color: '#fff',
    fontWeight: 700, padding: '6px 24px', fontSize: 18, minWidth: 60,
  },
  exitBtn: {
    marginLeft: 'auto',
    background: 'rgba(127,29,29,0.3)', borderColor: '#991b1b', color: '#fca5a5',
    fontSize: 12, fontWeight: 600, letterSpacing: '0.04em',
  },
  btnDisabled: { opacity: 0.3, cursor: 'not-allowed' },

  counter: {
    flex: 1, display: 'flex', alignItems: 'baseline',
    justifyContent: 'center', gap: 5, fontFamily: 'monospace',
  },
  counterLabel: { color: '#475569', fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.06em' },
  counterVal:   { color: '#fbbf24', fontSize: 20, fontWeight: 700, fontFamily: 'monospace' },
  counterStep:  { color: '#475569', fontSize: 12, fontFamily: 'monospace' },
  counterSep:   { color: '#334155', fontSize: 14 },
  counterMax:   { color: '#475569', fontSize: 14 },
  doneBadge: {
    background: 'rgba(34,197,94,0.15)', border: '1px solid #16a34a',
    borderRadius: 20, color: '#4ade80', fontSize: 10, fontWeight: 700,
    padding: '1px 8px', letterSpacing: '0.06em', marginLeft: 4,
  },

  barWrap: { height: 4, background: '#0d1526', borderRadius: 2, overflow: 'hidden' },
  barFill: { height: '100%', borderRadius: 2, transition: 'width 0.08s ease' },

  speedRow:  { display: 'flex', alignItems: 'center', gap: 6 },
  speedLabel: {
    color: '#334155', fontSize: 10, textTransform: 'uppercase',
    letterSpacing: '0.06em', marginRight: 2,
  },
  speedBtn: {
    background: '#0d1526', border: '1px solid #1a2540', borderRadius: 20,
    color: '#475569', fontSize: 11, padding: '3px 12px', cursor: 'pointer',
    fontFamily: 'system-ui, -apple-system, sans-serif', fontWeight: 600, letterSpacing: '0.04em',
    userSelect: 'none',
  },
  speedActive: {
    background: 'rgba(59,130,246,0.12)', borderColor: '#1d4ed8', color: '#60a5fa',
  },
};
