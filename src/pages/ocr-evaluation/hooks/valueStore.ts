// A single value that changes often (a countdown, a recording timer) but is
// displayed in one small place. Keeping it in the page component's state would
// re-render the whole page on every tick; a store lets only the component that
// shows it re-render.
import React from "react"

export interface ValueStore<T> {
  get: () => T
  /** Same contract as a React state setter: a value, or an updater of the previous value. */
  set: React.Dispatch<React.SetStateAction<T>>
  subscribe: (listener: () => void) => () => void
}

export const createValueStore = <T,>(initial: T): ValueStore<T> => {
  let value = initial
  const listeners = new Set<() => void>()
  return {
    get: () => value,
    set: (next) => {
      const resolved = typeof next === 'function' ? (next as (prev: T) => T)(value) : next
      if (Object.is(resolved, value)) return
      value = resolved
      listeners.forEach(listener => listener())
    },
    subscribe: (listener) => {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
  }
}

/** One store per component instance, created on first render (like useState's initial value). */
export const useValueStoreInstance = <T,>(initial: T): ValueStore<T> => {
  const [store] = React.useState(() => createValueStore(initial))
  return store
}

/** Subscribes the calling component to the store; it re-renders when the value changes. */
export const useStoreValue = <T,>(store: ValueStore<T>): T =>
  React.useSyncExternalStore(store.subscribe, store.get, store.get)
