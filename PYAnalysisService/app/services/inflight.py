"""One analysis per session at a time.

After an API restart the backend requeues sessions it found in PROCESSING, but this service may still
be analysing them for the request the old API sent. A second run of the same file would compete for
CPU and memory and write the same annotated output. Instead, a request for a session already in
flight waits for that run and gets its outcome (result or exception).
"""
import threading
from concurrent.futures import Future
from typing import Callable, Dict, Hashable, TypeVar

T = TypeVar("T")


class InFlight:
    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._running: Dict[Hashable, Future] = {}
        self._waiters: Dict[Hashable, int] = {}
        self._changed = threading.Condition(self._lock)

    def run(self, key: Hashable, work: Callable[[], T]) -> T:
        """Runs work for key, or waits for the run already in flight for key and shares its outcome."""
        with self._lock:
            future = self._running.get(key)
            owner = future is None
            if owner:
                future = Future()
                self._running[key] = future
            else:
                self._waiters[key] = self._waiters.get(key, 0) + 1
                self._changed.notify_all()

        if not owner:
            try:
                return future.result()
            finally:
                with self._lock:
                    self._waiters[key] -= 1
                    if self._waiters[key] == 0:
                        del self._waiters[key]

        try:
            result = work()
        except BaseException as e:
            future.set_exception(e)
            raise
        else:
            future.set_result(result)
            return result
        finally:
            with self._lock:
                del self._running[key]

    def waiting(self, key: Hashable, timeout: float) -> bool:
        """True once at least one caller is waiting on key's run (for tests and diagnostics)."""
        with self._changed:
            return self._changed.wait_for(lambda: self._waiters.get(key, 0) > 0, timeout)
