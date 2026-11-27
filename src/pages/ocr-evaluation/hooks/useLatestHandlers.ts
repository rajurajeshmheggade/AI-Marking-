import React from "react"

type AnyHandler = (...args: never[]) => unknown

/**
 * Returns an object with the same keys as `handlers` whose functions never
 * change identity, but always call the handler from the latest render.
 *
 * The page's handlers are recreated on every render, so passing them straight
 * to memoised children (the candidate table rows) would defeat the memo. These
 * wrappers stay the same object for the component's lifetime, while each call
 * is forwarded to the newest handler - the same function the child would have
 * received without memoisation, so behaviour does not change.
 *
 * The keys are fixed by the first render.
 */
export const useLatestHandlers = <T extends { [K in keyof T]: AnyHandler }>(handlers: T): T => {
  const latest = React.useRef(handlers)
  // Synced after commit, before any user event can reach the children.
  React.useLayoutEffect(() => {
    latest.current = handlers
  })
  const [stable] = React.useState(() => {
    const forwarded = {} as Record<string, (...args: unknown[]) => unknown>
    for (const key of Object.keys(handlers)) {
      forwarded[key] = (...args: unknown[]) => (latest.current[key] as unknown as (...a: unknown[]) => unknown)(...args)
    }
    return forwarded as unknown as T
  })
  return stable
}
