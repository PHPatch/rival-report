"""Map geometry learned from play itself. No map art or callout data is used."""

from __future__ import annotations

import numpy as np

THREE_SITES = {"haven", "lotus"}
SITE_WORDS = {2: ["Left site", "Right site"], 3: ["Left site", "Middle site", "Right site"]}


def kmeans(points, k: int, steps: int = 40) -> np.ndarray:
    """Deterministic k-means with farthest-point starts (97th percentile, so one
    stray position cannot become a centre)."""
    x = np.asarray(points, float)
    first = ((x - x.mean(0)) ** 2).sum(1)
    centres = [x[int(first.argmax() if k <= 3 else first.argmin())]]
    while len(centres) < k:
        d = np.min([((x - c) ** 2).sum(1) for c in centres], axis=0)
        centres.append(x[np.argsort(d)[int((len(d) - 1) * 0.97)]])
    c = np.array(centres)
    for _ in range(steps):
        near = nearest(x, c)
        c = np.array([x[near == i].mean(0) if (near == i).any() else c[i] for i in range(k)])
    return c


def nearest(points, centres) -> np.ndarray:
    p = np.asarray(points, float).reshape(-1, 2)
    return ((p[:, None] - centres) ** 2).sum(2).argmin(1)


class MapFrame:
    """Turns game units into the attackers' view: they start at the bottom, look up.

    The engine is left-handed (x forward, y right, seen from above), so rotating
    keeps left and right true. Output is scaled to a 0..1 box, y growing downward.
    """

    def __init__(self, attack_start, defend_start, cloud):
        a, d = np.asarray(attack_start, float), np.asarray(defend_start, float)
        up = (d - a) / np.linalg.norm(d - a)
        self.up, self.right = up, np.array([-up[1], up[0]])
        raw = self._turn(cloud)
        lo, hi = np.quantile(raw, 0.002, axis=0), np.quantile(raw, 0.998, axis=0)
        self.scale = float((hi - lo).max() * 1.06)
        self.mid = (lo + hi) / 2

    def _turn(self, pts) -> np.ndarray:
        p = np.asarray(pts, float).reshape(-1, 2)
        return np.stack([p @ self.right, -(p @ self.up)], axis=1)

    def to_view(self, pts, clip: bool = True) -> np.ndarray:
        v = (self._turn(pts) - self.mid) / self.scale + 0.5
        return np.clip(v, 0, 1) if clip else v


def name_zones(zones: np.ndarray, sites: np.ndarray, start: np.ndarray) -> list[str]:
    """Plain names in the attackers' view, e.g. 'left lane, near the site'."""
    lo, hi = sites[:, 0].min(), sites[:, 0].max()
    out: list[str] = []
    for x, y in zones:
        lane = "left" if x < lo + (hi - lo) / 3 else "right" if x > hi - (hi - lo) / 3 else "middle"
        site_y = sites[np.abs(sites[:, 0] - x).argmin(), 1]
        progress = (start[1] - y) / max(start[1] - site_y, 1e-6)
        depth = "by spawn" if progress < 0.3 else "halfway" if progress < 0.7 else "near the site"
        out.append(f"{lane} lane, {depth}")
    seen: dict[str, int] = {}
    for i, n in enumerate(out):
        if out.count(n) > 1 or n in seen:
            seen[n] = seen.get(n, 0) + 1
            out[i] = f"{n} ({seen[n]})"
    return out
