"""Compare optional benchmark dumps without rounding away nulls or small differences."""
import json
import math
import sys
from pathlib import Path

before, after = map(Path, sys.argv[1:])
files = sorted(p.name for p in before.glob("*.json"))
if not files or files != sorted(p.name for p in after.glob("*.json")):
    raise ValueError("Missing field dumps or different scenario sets")
for name in files:
    a, b = (json.loads((root / name).read_text()) for root in (before, after))
    left, right = a.pop("valuesDb"), b.pop("valuesDb")
    size = len(left)
    for key in ("minDb", "maxDb"):
        left.append(a.pop(key))
        right.append(b.pop(key))
    if a != b or size != a["columns"] * a["rows"]:
        raise ValueError(f"{name}: metadata mismatch")
    delta = 0
    for i, (x, y) in enumerate(zip(left, right, strict=True)):
        if x is None and y is None:
            continue
        if x is None or y is None or not math.isclose(x, y, rel_tol=0, abs_tol=1e-9):
            raise ValueError(f"{name} at {i}: {x} vs {y}")
        delta = max(delta, abs(x - y))
    print(f"{name}: {size} cells, max absolute difference {delta:.3g} dB")
