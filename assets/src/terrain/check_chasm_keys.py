"""Key table check for the chasm pieces (art bible 1b.5): enumerates every reachable key and matches the row counts.

python3 assets/src/terrain/check_chasm_keys.py
"""

import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import chasm_keys

EXPECTED_ROWS = {
    "C1": 16,
    "C2": 112,
    "C3": 98,
    "C4": 72,
    "C5": 36,
    "C6": 1,
    "V1": 1,
    "V2": 4,
    "V3": 4,
    "V4": 2,
    "V5": 4,
    "V6": 16,
    "V7a": 16,
    "V7b": 32,
    "V9": 32,
}
EXPECTED_ROW_MASKS = {
    "C1": 16,
    "C2": 64,
    "C3": 32,
    "C4": 32,
    "C5": 16,
    "C6": 1,
    "V1": 1,
    "V2": 4,
    "V3": 4,
    "V4": 2,
    "V5": 4,
    "V6": 16,
    "V7a": 16,
    "V7b": 32,
    "V9": 32,
}
EXPECTED_MASKS = {"crack": 161, "valley": 95}
EXPECTED_KEYS = {"crack": 335, "valley": 111}
EXPECTED_TOTAL = 446


def row_counts(keys):
    rows = {}
    for key in keys:
        row = chasm_keys.classify(key).row
        rows[row] = rows.get(row, 0) + 1
    return rows


def row_mask_failures(keys):
    masks = {}
    for key in keys:
        masks.setdefault(chasm_keys.classify(key).row, set()).add(key.mask)
    failures = [f"row {row}: {len(masks.get(row, ()))} masks, expected {count}" for row, count in EXPECTED_ROW_MASKS.items() if len(masks.get(row, ())) != count]
    if not masks.get("V7a", set()) <= masks.get("V7b", set()):
        failures.append("V7a has a mask that is not in V7b (1b.5: its 16 masks are in V7b)")
    return failures


def variant_counts(keys):
    keys_per = {"crack": 0, "valley": 0}
    masks_per = {"crack": set(), "valley": set()}
    for key in keys:
        name = chasm_keys.variant_name(key)
        keys_per[name] += 1
        masks_per[name].add(key.mask)
    return keys_per, masks_per


def check():
    keys = chasm_keys.reachable_keys()
    rows = row_counts(keys)
    keys_per, masks_per = variant_counts(keys)
    failures = row_mask_failures(keys)
    failures += [f"row {row}: {rows.get(row, 0)} keys, expected {count}" for row, count in EXPECTED_ROWS.items() if rows.get(row, 0) != count]
    failures += [f"unexpected row {extra}" for extra in sorted(set(rows) - set(EXPECTED_ROWS))]
    if keys_per != EXPECTED_KEYS:
        failures.append(f"keys per variant {keys_per}, expected {EXPECTED_KEYS}")
    if {name: len(masks) for name, masks in masks_per.items()} != EXPECTED_MASKS:
        failures.append(f"masks per variant {({name: len(masks) for name, masks in masks_per.items()})}, expected {EXPECTED_MASKS}")
    if masks_per["crack"] & masks_per["valley"]:
        failures.append("a mask is both crack and valley")
    if len(keys) != EXPECTED_TOTAL:
        failures.append(f"{len(keys)} keys, expected {EXPECTED_TOTAL}")
    print(f"KEYS {len(keys)} rows {dict(sorted(rows.items()))}")
    return failures


if __name__ == "__main__":
    problems = check()
    print("KEYS " + ("FAIL: " + "; ".join(problems) if problems else "OK"))
    raise SystemExit(1 if problems else 0)
