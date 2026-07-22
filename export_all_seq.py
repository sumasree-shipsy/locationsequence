#!/usr/bin/env python3
"""
Export ALL zone pick sequences to Excel — matching UI demo player exactly.

Sheets produced:
  SH01       — Pick Seq (e.g. 10011)  + Location
  SH11       — Pick Seq (e.g. 110011) + Location
  SH21       — Pick Seq (e.g. 210011) + Location
  SH31       — Pick Seq (e.g. 310011) + Location
  PR01_ZONE  — ALL DP01+PP01+PR01 combined in demo order,
               Pick Seq # (step 1,2,3…) + Seq Code (71xx/75xx/79xx…) + Location

Output: /Users/shipsy/Downloads/warehouse_sequence_all.xlsx
"""

import json, math
from pathlib import Path
import openpyxl
from openpyxl.styles import Font, PatternFill, Alignment, Border, Side
from openpyxl.utils import get_column_letter

BASE = Path('/Users/shipsy/Desktop/warehouse-3d/public')
OUT  = Path('/Users/shipsy/Downloads/warehouse_sequence_all.xlsx')

# ── Physical constants (must match layout.js) ────────────────────────
BAY_W = 1.35;  BIN_W = 0.45;  LEVEL_H = 1.28
SHELF_T = 0.04; POS_H = 0.82;  POS_D = 0.55
RACK_D = 1.50;  AISLE_W = 2.80; CORRIDOR_SPACING = 4.30
TRUCK_GAP = 3.5

# ── PR01 section boundaries ───────────────────────────────────────────
SECTION_BREAK = {
    '001': {'left': math.inf, 'right': 23},
    '002': {'left': 23,       'right': 23},
    '003': {'left': 23,       'right': 23},
    '004': {'left': 24,       'right': 25},
    '005': {'left': 25,       'right': 25},
    '006': {'left': 24,       'right': 25},
}
BLUE_BREAK = {
    '001': {'left': math.inf, 'right': 10},
    '002': {'left': 10,       'right': 10},
    '003': {'left': 10,       'right': 10},
    '004': {'left': 11,       'right': 12},
    '005': {'left': 12,       'right': 12},
    '006': {'left': 11,       'right': 12},
}
GREEN_ZP    = {'DP01': 71, 'PP01': 71, 'PR01': 79}
BLUE_ZP     = {'DP01': 81, 'PP01': 81, 'PR01': 89}
ZONE_OFFSET = {'PP01': 1,  'PR01': 5,  'DP01': 2}

def rack_bay_idx(rack_id):
    return (int(rack_id) - 1) // 2


# ═══════════════════════════════════════════════════════════════════════
#  PR01 / PP01 / DP01  (mirrors buildFlatLocationsPR01 exactly)
# ═══════════════════════════════════════════════════════════════════════
def build_pr01_locs(zone_data):
    result = []
    aisles = sorted(zone_data.get('aisles', []), key=lambda a: a['id'])

    # Pre-compute global section widths
    g_green = g_blue = g_red = 0
    for aisle in aisles:
        aid  = aisle['id']
        brk  = SECTION_BREAK.get(aid, {});  bbrk = BLUE_BREAK.get(aid, {})
        all_r   = sorted(aisle.get('racks', []), key=lambda r: int(r['id']))
        left_r  = [r for r in all_r if int(r['id']) % 2 == 0]
        right_r = [r for r in all_r if int(r['id']) % 2 != 0]
        for side_racks, ba, bba in [
            (left_r,  brk.get('left',  math.inf), bbrk.get('left',  math.inf)),
            (right_r, brk.get('right', math.inf), bbrk.get('right', math.inf)),
        ]:
            if not side_racks: continue
            max_bi = max(rack_bay_idx(r['id']) for r in side_racks)
            b_at   = ba  if math.isfinite(ba)  else max_bi + 1
            bb_at  = bba if math.isfinite(bba) else b_at
            if bb_at < b_at:
                g_green = max(g_green, bb_at);  g_blue = max(g_blue, b_at - bb_at)
            if math.isfinite(ba):
                g_red = max(g_red, max(0, max_bi + 1 - int(ba)))

    # First pass: real locations
    for ai, aisle in enumerate(aisles):
        aid   = aisle['id']
        all_r = sorted(aisle.get('racks', []), key=lambda r: int(r['id']))
        left_r  = [r for r in all_r if int(r['id']) % 2 == 0]
        right_r = [r for r in all_r if int(r['id']) % 2 != 0]

        def add_racks(racks, is_left):
            side  = 'left' if is_left else 'right'
            ba    = SECTION_BREAK.get(aid, {}).get(side, math.inf)
            bba   = BLUE_BREAK.get(aid, {}).get(side, math.inf)
            for rack in racks:
                bi      = rack_bay_idx(rack['id'])
                is_red  = bi >= ba
                is_blue = (not is_red) and (bi >= bba)
                slevels = sorted(rack.get('levels', []), key=lambda l: int(l['id']))
                for li, level in enumerate(slevels):
                    lnfy = int(level['id'])
                    for loc in level.get('locs', []):
                        result.append({
                            'id':           loc['id'],
                            'zoneId':       loc.get('zone', zone_data['id']),
                            'aisleId':      aid,
                            'aisleIdx':     ai,
                            'rackId':       rack['id'],
                            'isLeft':       is_left,
                            'bayIdx':       bi,
                            'levelId':      level['id'],
                            'levelIdx':     li,
                            'levelNumForY': lnfy,
                            'isBlueZone':   is_blue,
                            'isSmallZone':  is_red,
                            'isFiller':     False,
                            'pickSeq':      None,
                            'pickCode':     None,
                        })
        add_racks(left_r, True);  add_racks(right_r, False)

    # Second pass: fillers (for position-stable slotRR)
    for ai, aisle in enumerate(aisles):
        aid = aisle['id']
        def add_fillers(is_left):
            side = 'left' if is_left else 'right'
            ba   = SECTION_BREAK.get(aid, {}).get(side, math.inf)
            bba  = BLUE_BREAK.get(aid, {}).get(side, math.inf)
            side_locs   = [l for l in result if l['aisleIdx'] == ai and l['isLeft'] == is_left and not l['isFiller']]
            if not side_locs: return
            actual_bays = set(l['bayIdx'] for l in side_locs)
            has_blue    = math.isfinite(bba) and math.isfinite(ba) and bba < ba
            def push(bi, is_blue, is_red):
                if bi in actual_bays: return
                result.append({'id': f'filler-{aid}-{"L" if is_left else "R"}-{bi}',
                    'zoneId': zone_data['id'], 'aisleId': aid, 'aisleIdx': ai,
                    'isLeft': is_left, 'bayIdx': bi, 'levelIdx': 0, 'levelNumForY': 1,
                    'isBlueZone': is_blue, 'isSmallZone': is_red,
                    'isFiller': True, 'pickSeq': None, 'pickCode': None})
            if has_blue:
                for i in range(g_green): push(i, False, False)
                for i in range(int(bba), int(bba) + g_blue): push(i, True, False)
            if math.isfinite(ba) and g_red > 0:
                for i in range(int(ba), int(ba) + g_red): push(i, False, True)
        add_fillers(True);  add_fillers(False)

    # Third pass: assign pick sequences
    aisle_idxs = sorted(set(l['aisleIdx'] for l in result))

    def make_assign(zp_fn):
        def assign_seq(part_locs, go_forward, seq, aisle_num):
            real_locs = [l for l in part_locs if not l['isFiller']]
            if not real_locs: return seq
            AA = str(aisle_num)
            all_bays  = sorted(set(l['bayIdx'] for l in part_locs))
            bay_order = all_bays if go_forward else list(reversed(all_bays))
            rack_order = 0;  slot_rr = {}
            for bay in bay_order:
                if any(l['isLeft']     and l['bayIdx'] == bay for l in part_locs): rack_order += 1; slot_rr[f'L{bay}'] = rack_order
                if any(not l['isLeft'] and l['bayIdx'] == bay for l in part_locs): rack_order += 1; slot_rr[f'R{bay}'] = rack_order
            all_lvls = sorted(set(l['levelIdx'] for l in real_locs))
            lvl1 = all_lvls[0];  lvl_rest = all_lvls[1:]
            def assign(locs, rr):
                nonlocal seq
                if not locs or rr is None: return
                seq += 1;  rr_str = str(rr).zfill(2)
                for l in locs:
                    l['pickSeq']  = seq;  zp = zp_fn(l['zoneId'])
                    ll = str(l['levelNumForY']).zfill(2)
                    l['pickCode'] = f'{zp}{AA}{rr_str}{ll}'
            for bay in bay_order:
                assign([l for l in real_locs if     l['isLeft'] and l['bayIdx'] == bay and l['levelIdx'] == lvl1], slot_rr.get(f'L{bay}'))
                assign([l for l in real_locs if not l['isLeft'] and l['bayIdx'] == bay and l['levelIdx'] == lvl1], slot_rr.get(f'R{bay}'))
            for bay in bay_order:
                for lvl in lvl_rest:
                    assign([l for l in real_locs if     l['isLeft'] and l['bayIdx'] == bay and l['levelIdx'] == lvl], slot_rr.get(f'L{bay}'))
                for lvl in lvl_rest:
                    assign([l for l in real_locs if not l['isLeft'] and l['bayIdx'] == bay and l['levelIdx'] == lvl], slot_rr.get(f'R{bay}'))
            return seq
        return assign_seq

    green_seq = make_assign(lambda z: GREEN_ZP.get(z, 79))
    blue_seq  = make_assign(lambda z: BLUE_ZP.get(z, 81))
    red_seq   = make_assign(lambda z: 90 + ZONE_OFFSET.get(z, 1))

    seq = 0
    for ai in aisle_idxs:
        al = [l for l in result if l['aisleIdx'] == ai]
        seq = green_seq([l for l in al if not l['isSmallZone'] and not l['isBlueZone']], ai % 2 == 0, seq, ai + 1)
    for ai in aisle_idxs:
        al = [l for l in result if l['aisleIdx'] == ai]
        seq = blue_seq([l for l in al if l['isBlueZone']], ai % 2 == 0, seq, ai + 1)
    for ai in aisle_idxs:
        al = [l for l in result if l['aisleIdx'] == ai]
        seq = red_seq([l for l in al if l['isSmallZone']], ai % 2 == 0, seq, ai + 1)

    return [l for l in result if not l['isFiller'] and l['pickSeq'] is not None]


# ═══════════════════════════════════════════════════════════════════════
#  SH01 (AABBLL)
# ═══════════════════════════════════════════════════════════════════════
def build_sh01_locs(zone_data):
    result = []
    for ai, aisle in enumerate(zone_data.get('aisles', [])):
        for ri, rack in enumerate(sorted(aisle.get('racks', []), key=lambda r: r['id'])):
            is_left = ri % 2 == 0;  bay_idx = ri // 2
            for li, level in enumerate(sorted(rack.get('levels', []), key=lambda l: l['id'])):
                for loc in level.get('locs', []):
                    result.append({'id': loc['id'], 'zoneId': 'SH01',
                        'aisleId': aisle['id'], 'rackId': rack['id'], 'levelId': level['id'],
                        'isLeft': is_left, 'bayIdx': bay_idx, 'levelIdx': li,
                        'aisleIdx': ai, 'pickSeq': None})
    for ai in sorted(set(l['aisleIdx'] for l in result)):
        al = [l for l in result if l['aisleIdx'] == ai]
        max_bay = max(l['bayIdx'] for l in al);  max_lvl = max(l['levelIdx'] for l in al)
        api = ai + 1;  go_fwd = ai % 2 == 0
        bay_order = list(range(max_bay+1)) if go_fwd else list(range(max_bay,-1,-1))
        ro = 0
        for bay in bay_order:
            lo = ro+1;  rro = ro+2;  ro += 2
            for lvl in range(max_lvl+1):
                ln = lvl+1
                for loc in al:
                    if loc['isLeft'] and loc['bayIdx']==bay and loc['levelIdx']==lvl:
                        loc['pickSeq'] = api*10000 + lo*10 + ln
                    elif not loc['isLeft'] and loc['bayIdx']==bay and loc['levelIdx']==lvl:
                        loc['pickSeq'] = api*10000 + rro*10 + ln
    return result


# ═════════════════════════════════════════════════════════════════════
#  SH11 / SH21 / SH31 (zone-prefix + AABBLL)
# ══════════════════════════════════════════════════════════════════════
def build_shXX_locs(zone_data, zone_id, prefix):
    result = []
    for ai, aisle in enumerate(zone_data.get('aisles', [])):
        for ri, rack in enumerate(sorted(aisle.get('racks', []), key=lambda r: r['id'])):
            is_left = ri % 2 == 0;  bay_idx = ri // 2
            for li, level in enumerate(sorted(rack.get('levels', []), key=lambda l: l['id'])):
                for loc in level.get('locs', []):
                    result.append({'id': loc['id'], 'zoneId': zone_id,
                        'aisleId': aisle['id'], 'rackId': rack['id'], 'levelId': level['id'],
                        'isLeft': is_left, 'bayIdx': bay_idx, 'levelIdx': li,
                        'aisleIdx': ai, 'pickSeq': None})
    for ai in sorted(set(l['aisleIdx'] for l in result)):
        al = [l for l in result if l['aisleIdx'] == ai]
        max_bay = max(l['bayIdx'] for l in al);  max_lvl = max(l['levelIdx'] for l in al)
        api = ai + 1;  go_fwd = ai % 2 == 0
        bay_order = list(range(max_bay+1)) if go_fwd else list(range(max_bay,-1,-1))
        ro = 0
        for bay in bay_order:
            lo = ro+1;  rro = ro+2;  ro += 2
            for lvl in range(max_lvl+1):
                ln = lvl+1
                sl = str(lo*10+ln).zfill(4);  sr = str(rro*10+ln).zfill(4)
                for loc in al:
                    if loc['isLeft'] and loc['bayIdx']==bay and loc['levelIdx']==lvl:
                        loc['pickSeq'] = int(f'{prefix}{api}{sl}')
                    elif not loc['isLeft'] and loc['bayIdx']==bay and loc['levelIdx']==lvl:
                        loc['pickSeq'] = int(f'{prefix}{api}{sr}')
    return result


# ═══════════════════════════════════════════════════════════════════════
#  Excel helpers
# ═══════════════════════════════════════════════════════════════════════
ZONE_COLORS = {
    'SH01':'DBEAFE', 'SH11':'EDE9FE', 'SH21':'FEF3C7', 'SH31':'E0F2FE',
    'PR01_ZONE':'FCE7F3',
}
HDR_COLORS = {
    'SH01':'1D4ED8', 'SH11':'6D28D9', 'SH21':'B45309', 'SH31':'0284C7',
    'PR01_ZONE':'065F46',
}
SERIES_COLORS = {
    71:'D1FAE5', 75:'FEF9C3', 79:'FCE7F3',   # green
    81:'BFDBFE', 85:'DDD6FE', 89:'FBCFE8',   # blue
    91:'FDE68A', 95:'FCA5A5',                 # red
}

def write_sh_sheet(wb, sheet_name, rows, zone_id):
    """Columns: Pick Seq | Location | Zone | Aisle | Rack | Level | Wall Side"""
    ws = wb.create_sheet(title=sheet_name)
    hdr_fill = PatternFill('solid', fgColor=HDR_COLORS.get(zone_id,'374151'))
    hdr_font = Font(bold=True, color='FFFFFF', size=11)
    thin     = Side(style='thin', color='D1D5DB')
    border   = Border(left=thin, right=thin, top=thin, bottom=thin)
    headers  = ['Pick Seq', 'Location', 'Zone', 'Aisle', 'Rack', 'Level', 'Wall Side']
    for ci, h in enumerate(headers, 1):
        c = ws.cell(1, ci, h);  c.fill = hdr_fill;  c.font = hdr_font
        c.border = border;  c.alignment = Alignment(horizontal='center', vertical='center')
    ws.row_dimensions[1].height = 20
    row_fill = PatternFill('solid', fgColor=ZONE_COLORS.get(zone_id,'F9FAFB'))
    for ri, row in enumerate(rows, 2):
        fill = row_fill if ri % 2 == 0 else PatternFill('solid', fgColor='FFFFFF')
        for ci, val in enumerate(row, 1):
            c = ws.cell(ri, ci, val);  c.fill = fill
            c.font = Font(bold=(ci==1), size=10)
            c.border = border;  c.alignment = Alignment(horizontal='center', vertical='center')
    widths = [14, 30, 8, 8, 8, 8, 10]
    for ci, w in enumerate(widths, 1):
        ws.column_dimensions[get_column_letter(ci)].width = w
    ws.freeze_panes = 'A2'
    return ws


def write_pr01_zone_sheet(wb, all_locs):
    """
    Combined PR01-zone sheet — ALL DP01+PP01+PR01 locs in demo play order.
    Columns: Pick Seq # | Seq Code | Location | Zone | Section | Aisle | Rack | Level | Wall
    Rows coloured by series (71xx green, 81xx blue, etc.)
    """
    ws = wb.create_sheet(title='PR01_ZONE')
    hdr_fill = PatternFill('solid', fgColor=HDR_COLORS['PR01_ZONE'])
    hdr_font = Font(bold=True, color='FFFFFF', size=11)
    thin     = Side(style='thin', color='D1D5DB')
    border   = Border(left=thin, right=thin, top=thin, bottom=thin)
    headers  = ['Pick Seq #', 'Seq Code', 'Location', 'Zone', 'Section',
                'Aisle', 'Rack', 'Level', 'Wall Side']
    for ci, h in enumerate(headers, 1):
        c = ws.cell(1, ci, h);  c.fill = hdr_fill;  c.font = hdr_font
        c.border = border;  c.alignment = Alignment(horizontal='center', vertical='center')
    ws.row_dimensions[1].height = 22

    # Sort by pickSeq (demo step order)
    sorted_locs = sorted(all_locs, key=lambda l: l['pickSeq'])

    for ri, loc in enumerate(sorted_locs, 2):
        section = 'Red' if loc['isSmallZone'] else ('Blue' if loc['isBlueZone'] else 'Green')
        # colour row by series prefix
        zp = int(str(loc['pickCode'])[:2])
        row_hex = SERIES_COLORS.get(zp, 'F9FAFB')
        fill = PatternFill('solid', fgColor=row_hex)
        row = [
            loc['pickSeq'],        # Pick Seq #  (1, 2, 3 …)
            loc['pickCode'],       # Seq Code    (7110101 …)
            loc['id'],             # Location
            loc['zoneId'],         # Zone        (DP01/PP01/PR01)
            section,               # Section     (Green/Blue/Red)
            loc['aisleId'],        # Aisle
            loc['rackId'],         # Rack
            loc['levelId'],        # Level
            'Left' if loc['isLeft'] else 'Right',
        ]
        for ci, val in enumerate(row, 1):
            c = ws.cell(ri, ci, val);  c.fill = fill
            c.font = Font(bold=(ci in (1,2)), size=10,
                          color='065F46' if ci==2 else '111827')
            c.border = border
            c.alignment = Alignment(horizontal='center' if ci!=3 else 'left', vertical='center')

    widths = [12, 14, 30, 8, 9, 8, 8, 8, 10]
    for ci, w in enumerate(widths, 1):
        ws.column_dimensions[get_column_letter(ci)].width = w
    ws.freeze_panes = 'A2'
    return ws


# ═══════════════════════════════════════════════════════════════════════
#  Main
# ═══════════════════════════════════════════════════════════════════════
def main():
    def load(fname):
        with open(BASE / fname) as f: return json.load(f)
    def find_zone(data, zid):
        if isinstance(data, list):
            return next((z for z in data if z.get('id')==zid), None)
        return data if data.get('id')==zid else None

    sh01_raw = load('warehouseData.json')
    sh11_raw = load('sh11Data.json')
    sh21_raw = load('sh21Data.json')
    sh31_raw = load('sh31Data.json')
    pr01_raw = load('pr01Data.json')

    wb = openpyxl.Workbook();  wb.remove(wb.active)
    total = 0

    # ── SH zones ──────────────────────────────────────────────────────
    for tag, raw, fn, prefix in [
        ('SH01', sh01_raw, build_sh01_locs, 0),
        ('SH11', sh11_raw, lambda z: build_shXX_locs(z,'SH11',1), 1),
        ('SH21', sh21_raw, lambda z: build_shXX_locs(z,'SH21',2), 2),
        ('SH31', sh31_raw, lambda z: build_shXX_locs(z,'SH31',3), 3),
    ]:
        zdata = find_zone(raw, tag) or (raw[0] if isinstance(raw,list) else raw)
        locs  = fn(zdata)
        locs.sort(key=lambda l: l['pickSeq'] or 0)
        rows  = [(l['pickSeq'], l['id'], l['zoneId'], l['aisleId'],
                  l['rackId'], l['levelId'], 'Left' if l['isLeft'] else 'Right')
                 for l in locs if l['pickSeq']]
        write_sh_sheet(wb, tag, rows, tag)
        print(f'{tag}: {len(rows):,} locs  |  seq {rows[0][0]} → {rows[-1][0]}')
        total += len(rows)

    # ── PR01 zone (DP01 + PP01 + PR01 combined) ──────────────────────
    zdata    = pr01_raw[0] if isinstance(pr01_raw, list) else pr01_raw
    pr_locs  = build_pr01_locs(zdata)            # combined, sequences assigned together
    write_pr01_zone_sheet(wb, pr_locs)

    # series summary
    from collections import Counter
    series = Counter(int(str(l['pickCode'])[:2]) for l in pr_locs)
    SERIES_NAMES = {71:'DP01-Green',75:'PP01-Green',79:'PR01-Green',
                    81:'DP01-Blue', 85:'PP01-Blue', 89:'PR01-Blue',
                    91:'PP01-Red',  95:'PR01-Red'}
    print(f'\nPR01_ZONE: {len(pr_locs):,} total locs (DP01+PP01+PR01 combined)')
    print(f'  Demo seq range: 1 → {max(l["pickSeq"] for l in pr_locs)}')
    for zp, cnt in sorted(series.items()):
        print(f'  {zp}xx ({SERIES_NAMES.get(zp,"?"):12s}) → {cnt:4d} locs')
    total += len(pr_locs)

    wb.save(OUT)
    print(f'\n✅  {total:,} total locations → {OUT}')

if __name__ == '__main__':
    main()
