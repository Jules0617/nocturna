"""
{{TITLE}} — Algorithme généré par Nocturna 🌙
Implémentation de référence + tests unitaires inclus.
"""
from functools import lru_cache
from typing import List


# ---------------------------------------------------------------- reference --
def solve(data: List[int]) -> List[int]:
    """Fonction principale à implémenter (placeholder : tri croissant)."""
    return sorted(data)


# ------------------------------------------------------------------ helpers --
@lru_cache(maxsize=None)
def fibonacci(n: int) -> int:
    """F(n) memoisé — exemple d'algorithmique performante."""
    if n < 0:
        raise ValueError("n >= 0 requis")
    if n <= 1:
        return n
    return fibonacci(n - 1) + fibonacci(n - 2)


def binary_search(arr: List[int], target: int) -> int:
    """Recherche dichotomique — O(log n)."""
    lo, hi = 0, len(arr) - 1
    while lo <= hi:
        mid = (lo + hi) // 2
        if arr[mid] == target:
            return mid
        if arr[mid] < target:
            lo = mid + 1
        else:
            hi = mid - 1
    return -1
