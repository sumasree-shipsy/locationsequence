// FILE: src/components/InfoPanel.jsx

const LOC_TYPE_META = {
  S90S: { label: 'S90S', color: '#3b82f6', bg: 'rgba(59,130,246,0.12)', border: '#1d4ed8' },
  S60S: { label: 'S60S', color: '#0ea5e9', bg: 'rgba(14,165,233,0.12)', border: '#0369a1' },
  B10S: { label: 'B10S', color: '#f97316', bg: 'rgba(249,115,22,0.12)', border: '#c2410c' },
};

function getLocTypeMeta(locType) {
  return (
    LOC_TYPE_META[locType] || {
      label: locType || 'Unknown',
      color: '#6366f1',
      bg: 'rgba(99,102,241,0.12)',
      border: '#4338ca',
    }
  );
}

function BreadcrumbCard({ label, value }) {
  return (
    <div style={S.bcard}>
      <span style={S.bcardLabel}>{label}</span>
      <span style={S.bcardValue}>{value}</span>
    </div>
  );
}

function EmptyState() {
  return (
    <div style={S.emptyState}>
      <div style={S.warehouseIcon}>
        <svg
          width="32"
          height="32"
          viewBox="0 0 24 24"
          fill="none"
          stroke="#1e3a5f"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
          <polyline points="9 22 9 12 15 12 15 22" />
        </svg>
      </div>
      <p style={S.emptyTitle}>No bin selected</p>
      <p style={S.emptyHint}>Click any bin to inspect its details</p>
    </div>
  );
}

export function InfoPanel({ selected }) {
  const meta = selected ? getLocTypeMeta(selected.locType) : null;

  return (
    <div style={S.panel}>
      {!selected ? (
        <EmptyState />
      ) : (
        <div style={S.content}>
          {/* Header */}
          <div style={S.header}>
            <div style={S.aliasBadge}>{selected.alias}</div>
            <div
              style={{
                ...S.typeBadge,
                color: meta.color,
                background: meta.bg,
                borderColor: meta.border,
              }}
            >
              {meta.label}
            </div>
          </div>

          <div style={S.divider} />

          {/* Breadcrumb grid */}
          <div style={S.bcGrid}>
            <BreadcrumbCard label="Zone" value={selected.zoneId} />
            <BreadcrumbCard label="Subzone" value={selected.putSubzone || '—'} />
            <BreadcrumbCard label="Aisle" value={selected.aisleId} />
            <BreadcrumbCard label="Rack" value={selected.rackId} />
            <BreadcrumbCard label="Level" value={selected.levelId} />
            <BreadcrumbCard label="Position" value={selected.pos} />
          </div>

          {/* Pick sequence */}
          <div style={S.pickRow}>
            <span style={S.pickLabel}>Pick #</span>
            <span style={S.pickValue}>{selected.pickSeq ?? '—'}</span>
            <span style={S.pickSide}>{selected.isLeft ? 'Left wall' : 'Right wall'}</span>
          </div>

          <div style={S.divider} />

          {/* Raw ID */}
          <div style={S.rawIdWrap}>
            <span style={S.rawIdLabel}>Location ID</span>
            <span style={S.rawId}>{selected.id}</span>
          </div>
        </div>
      )}
    </div>
  );
}

const S = {
  panel: {
    width: 280,
    background: 'rgba(6,13,26,0.92)',
    border: '1px solid #1a2540',
    borderRadius: 12,
    backdropFilter: 'blur(16px)',
    WebkitBackdropFilter: 'blur(16px)',
    overflow: 'hidden',
    boxShadow: '0 8px 32px rgba(0,0,0,0.5)',
  },
  emptyState: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    padding: '32px 20px',
    gap: 10,
  },
  warehouseIcon: {
    width: 60,
    height: 60,
    borderRadius: 12,
    background: '#0d1526',
    border: '1px solid #1a2540',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  emptyTitle: {
    color: '#475569',
    fontSize: 13,
    fontWeight: 600,
    margin: 0,
  },
  emptyHint: {
    color: '#334155',
    fontSize: 11,
    textAlign: 'center',
    lineHeight: 1.5,
    margin: 0,
  },

  content: {
    padding: '16px',
    display: 'flex',
    flexDirection: 'column',
    gap: 12,
  },
  header: {
    display: 'flex',
    flexDirection: 'column',
    gap: 8,
  },
  aliasBadge: {
    color: '#f1f5f9',
    fontSize: 15,
    fontWeight: 700,
    lineHeight: 1.3,
    letterSpacing: '0.01em',
  },
  typeBadge: {
    display: 'inline-flex',
    alignItems: 'center',
    alignSelf: 'flex-start',
    padding: '3px 10px',
    borderRadius: 20,
    border: '1px solid',
    fontSize: 11,
    fontWeight: 700,
    letterSpacing: '0.08em',
    textTransform: 'uppercase',
  },
  divider: {
    height: 1,
    background: '#1a2540',
  },

  bcGrid: {
    display: 'grid',
    gridTemplateColumns: '1fr 1fr 1fr',
    gap: 6,
  },
  bcard: {
    background: '#0d1526',
    border: '1px solid #1a2540',
    borderRadius: 8,
    padding: '8px 10px',
    display: 'flex',
    flexDirection: 'column',
    gap: 3,
  },
  bcardLabel: {
    color: '#475569',
    fontSize: 10,
    textTransform: 'uppercase',
    letterSpacing: '0.08em',
  },
  bcardValue: {
    color: '#94a3b8',
    fontSize: 13,
    fontWeight: 600,
    fontFamily: 'monospace',
  },

  seqRow: {
    display: 'flex',
    gap: 6,
  },
  seqCard: {
    flex: 1,
    background: '#0d1526',
    border: '1px solid #1a2540',
    borderRadius: 8,
    padding: '8px 10px',
    display: 'flex',
    flexDirection: 'column',
    gap: 3,
  },
  seqLabel: {
    color: '#475569',
    fontSize: 10,
    textTransform: 'uppercase',
    letterSpacing: '0.08em',
  },
  seqValue: {
    color: '#e2e8f0',
    fontSize: 14,
    fontWeight: 700,
    fontFamily: 'monospace',
  },

  pickRow: {
    display: 'flex',
    alignItems: 'baseline',
    gap: 8,
    background: 'rgba(245,158,11,0.06)',
    border: '1px solid rgba(245,158,11,0.2)',
    borderRadius: 8,
    padding: '8px 12px',
  },
  pickLabel: {
    color: '#78716c',
    fontSize: 10,
    textTransform: 'uppercase',
    letterSpacing: '0.08em',
    flexShrink: 0,
  },
  pickValue: {
    color: '#fbbf24',
    fontSize: 18,
    fontWeight: 700,
    fontFamily: 'monospace',
    flex: 1,
  },
  pickSide: {
    color: '#78716c',
    fontSize: 10,
    fontFamily: 'monospace',
    flexShrink: 0,
  },

  rawIdWrap: {
    display: 'flex',
    flexDirection: 'column',
    gap: 4,
  },
  rawIdLabel: {
    color: '#334155',
    fontSize: 10,
    textTransform: 'uppercase',
    letterSpacing: '0.08em',
  },
  rawId: {
    color: '#334155',
    fontSize: 10,
    fontFamily: 'monospace',
    wordBreak: 'break-all',
  },
};
