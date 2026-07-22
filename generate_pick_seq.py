"""
Generates pick_sequence.csv from warehouseData.json using the same
layout + pick-sequence logic as src/utils/layout.js.

Layout  : odd racks (001,003…) → LEFT wall, even racks (002,004…) → RIGHT wall
          bayIdx = floor(rackIdx / 2)  so each pair faces each other directly.

Pick seq: serpentine per aisle (even aisle idx → bay 0→max, odd → bay max→0)
          per bay: ALL levels of LEFT rack first, then ALL levels of RIGHT rack.
          Within each level: positions sorted ascending.
"""

import json, csv, math
from pathlib import Path

# ── Constants (must match layout.js) ────────────────────────────────
BAY_W          = 1.35
BIN_W          = BAY_W / 3
POS_H          = 0.82
POS_D          = 0.55
LEVEL_H        = 1.28
SHELF_T        = 0.04
RACK_D         = 1.50
AISLE_W        = 2.80
CORRIDOR_SPACING = RACK_D + AISLE_W   # 4.30 m

# ── Build flat locations ─────────────────────────────────────────────
def build_flat_locations(zone):
    result = []
    for aisle_idx, aisle in enumerate(zone.get("aisles", [])):
        sorted_racks = sorted(aisle.get("racks", []), key=lambda r: r["id"])

        left_z  = aisle_idx * CORRIDOR_SPACING + RACK_D - POS_D / 2
        right_z = (aisle_idx + 1) * CORRIDOR_SPACING + POS_D / 2

        for rack_idx, rack in enumerate(sorted_racks):
            is_left = (rack_idx % 2 == 0)          # odd IDs → left
            bay_idx = rack_idx // 2                 # shared bay per pair

            sorted_levels = sorted(rack.get("levels", []), key=lambda l: l["id"])

            for level_idx, level in enumerate(sorted_levels):
                for loc in level.get("locs", []):
                    pos_num = int(loc.get("pos") or 1)
                    result.append({
                        "id":        loc["id"],
                        "alias":     loc.get("alias", ""),
                        "zone_id":   zone["id"],
                        "aisle_id":  aisle["id"],
                        "rack_id":   rack["id"],
                        "level_id":  level["id"],
                        "pos":       loc.get("pos", ""),
                        "loc_type":  loc.get("locType", ""),
                        "is_left":   is_left,
                        "aisle_idx": aisle_idx,
                        "bay_idx":   bay_idx,
                        "level_idx": level_idx,
                    })

    # ── Assign pick sequence codes ───────────────────────────────────
    # Format: AABBLL
    #   AA = 1-based aisle pick index
    #   BB = 1-based rack pick order within aisle (resets per aisle, serpentine)
    #   LL = level number (1–4)
    # All positions at same rack+level share one code.
    aisle_idxs = sorted({l["aisle_idx"] for l in result})

    for ai in aisle_idxs:
        aisle_locs    = [l for l in result if l["aisle_idx"] == ai]
        max_bay       = max(l["bay_idx"]   for l in aisle_locs)
        max_level     = max(l["level_idx"] for l in aisle_locs)
        aisle_pick_idx = ai + 1          # 1-based

        go_forward    = (ai % 2 == 0)
        bay_order     = range(max_bay + 1) if go_forward else range(max_bay, -1, -1)
        rack_pick_order = 0

        for bay in bay_order:
            rack_pick_order += 1
            left_order = rack_pick_order
            rack_pick_order += 1
            right_order = rack_pick_order

            for lvl in range(max_level + 1):
                level_num = lvl + 1

                for loc in aisle_locs:
                    if loc["is_left"] and loc["bay_idx"] == bay and loc["level_idx"] == lvl:
                        loc["pick_seq"] = aisle_pick_idx * 10000 + left_order * 10 + level_num
                    elif not loc["is_left"] and loc["bay_idx"] == bay and loc["level_idx"] == lvl:
                        loc["pick_seq"] = aisle_pick_idx * 10000 + right_order * 10 + level_num

    return result

# ── Main ─────────────────────────────────────────────────────────────
data_path = Path(__file__).parent / "public" / "warehouseData.json"
with open(data_path) as f:
    warehouse = json.load(f)

zone = warehouse[0]   # SH01
locs = build_flat_locations(zone)
locs.sort(key=lambda l: l["pick_seq"])

out_path = Path(__file__).parent / "public" / "pick_sequence.csv"
fields = ["pick_seq", "alias", "aisle_id", "rack_id", "level_id", "pos",
          "loc_type", "wall_side", "bay", "loc_id", "zone_id"]

with open(out_path, "w", newline="") as f:
    w = csv.DictWriter(f, fieldnames=fields)
    w.writeheader()
    for l in locs:
        w.writerow({
            "pick_seq": l["pick_seq"],
            "alias":    l["alias"],
            "aisle_id": l["aisle_id"],
            "rack_id":  l["rack_id"],
            "level_id": l["level_id"],
            "pos":      l["pos"],
            "loc_type": l["loc_type"],
            "wall_side":"Left" if l["is_left"] else "Right",
            "bay":      l["bay_idx"] + 1,   # 1-based for readability
            "loc_id":   l["id"],
            "zone_id":  l["zone_id"],
        })

print(f"✓  {len(locs)} locations written → {out_path}")
print(f"   Pick seq range: 1 – {locs[-1]['pick_seq']}")
