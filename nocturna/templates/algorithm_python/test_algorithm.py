"""Tests unitaires du module algorithm — lancés automatiquement par Nocturna."""
from algorithm import solve, fibonacci, binary_search


def test_solve():
    assert solve([3, 1, 2]) == [1, 2, 3]
    assert solve([]) == []
    assert solve([5]) == [5]


def test_fibonacci():
    assert [fibonacci(n) for n in range(7)] == [0, 1, 1, 2, 3, 5, 8]
    assert fibonacci(50) == 12586269025


def test_binary_search():
    arr = [1, 3, 5, 7, 9]
    assert binary_search(arr, 7) == 3
    assert binary_search(arr, 4) == -1


if __name__ == "__main__":
    test_solve(); test_fibonacci(); test_binary_search()
    print("✅ Tous les tests passent")
