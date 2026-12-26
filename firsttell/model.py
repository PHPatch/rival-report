"""A small softmax regression: every probability is a sum of visible parts."""

from __future__ import annotations

import numpy as np


def softmax(z: np.ndarray) -> np.ndarray:
    z = z - z.max(-1, keepdims=True)
    e = np.exp(z)
    return e / e.sum(-1, keepdims=True)


class SiteModel:
    def __init__(self, n_sites: int, l2: float = 6.0, min_count: int = 12):
        self.k, self.l2, self.min_count = n_sites, l2, min_count
        self.vocab: dict[tuple[str, int], int] = {}

    def _matrix(self, seen: list) -> np.ndarray:
        x = np.zeros((len(seen), len(self.vocab)))
        for i, fs in enumerate(seen):
            for f in fs:
                if f in self.vocab:
                    x[i, self.vocab[f]] = 1
        return x

    def fit(self, seen: list, prior: np.ndarray, y, steps: int = 400) -> "SiteModel":
        """``prior``: each row is the attacking team's usual site split."""
        counts: dict = {}
        for fs in seen:
            for f in fs:
                counts[f] = counts.get(f, 0) + 1
        self.vocab = {f: i for i, f in enumerate(sorted(f for f, c in counts.items()
                                                        if c >= self.min_count))}
        x, y, off = self._matrix(seen), np.eye(self.k)[np.asarray(y)], np.log(prior)
        n = len(x)
        self.w, self.b = np.zeros((x.shape[1], self.k)), np.zeros(self.k)
        vw, vb = np.zeros_like(self.w), np.zeros(self.k)
        # Lipschitz step from the largest eigenvalue, so no tuning per map
        top = np.linalg.eigvalsh(x.T @ x)[-1] if len(self.vocab) else 1.0
        lr = 1.0 / (0.5 * (top + n) + self.l2)
        for i in range(steps):  # Nesterov
            m = i / (i + 3)
            ww, bb = self.w + m * vw, self.b + m * vb
            err = softmax(off + x @ ww + bb) - y
            new_w = ww - lr * (x.T @ err + self.l2 * ww)
            new_b = bb - lr * err.sum(0)
            vw, vb = new_w - self.w, new_b - self.b
            self.w, self.b = new_w, new_b
        return self

    def predict(self, seen: list, prior: np.ndarray) -> np.ndarray:
        return softmax(np.log(prior) + self._matrix(seen) @ self.w + self.b)

    def export(self) -> dict:
        return {"bias": [round(float(v), 4) for v in self.b],
                "weights": {f"{a}@{z}": [round(float(v), 4) for v in self.w[i]]
                            for (a, z), i in self.vocab.items()}}


def team_prior(counts, league) -> np.ndarray:
    """A team's site split, pulled toward the league split when we have few rounds."""
    league = np.asarray(league, float) + 1
    c = np.asarray(counts, float)
    return (c + 10 * league / league.sum()) / (c.sum() + 10)
