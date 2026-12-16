"""A tiny in-process TTL cache (serverless instances are short-lived, so this only spares repeat calls)."""
import functools
import time


def ttl_cache(seconds: int, maxsize: int = 256):
    def deco(fn):
        store = {}

        @functools.wraps(fn)
        def wrapper(*args, **kwargs):
            key = (args, tuple(sorted(kwargs.items())))
            now = time.monotonic()
            hit = store.get(key)
            if hit and now - hit[0] < seconds:
                return hit[1]
            value = fn(*args, **kwargs)
            if len(store) >= maxsize:
                store.pop(next(iter(store)))
            store[key] = (now, value)
            return value
        wrapper.cache_clear = store.clear
        return wrapper
    return deco
