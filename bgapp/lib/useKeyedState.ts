"use client";

import { useCallback, useState } from "react";

/**
 * State that belongs to a key: a search's results to its query, a duplicate
 * check to its bggId, an editable rule to the selected game. When the key
 * changes the state restarts from `init(key)`, adjusted during render (React's
 * documented pattern for state derived from props), not re-synced by an
 * effect: that version commits a stale render first and lint rejects it.
 *
 * Leaving a key forgets its value, as the effect did: coming back to it
 * starts again from `init`.
 *
 * The setter writes only while the state is still on the key of the render
 * that produced it: an async answer for a key that is no longer current is
 * dropped instead of overwriting the current key's value.
 */
export function useKeyedState<K, V>(key: K, init: (key: K) => V): [V, (value: V) => void] {
  const [slot, setSlot] = useState<{ key: K; value: V }>(() => ({ key, value: init(key) }));
  const set = useCallback(
    (next: V) => setSlot(prev => (Object.is(prev.key, key) ? { key, value: next } : prev)),
    [key],
  );
  if (!Object.is(slot.key, key)) {
    const fresh = { key, value: init(key) };
    setSlot(fresh);
    return [fresh.value, set];
  }
  return [slot.value, set];
}
