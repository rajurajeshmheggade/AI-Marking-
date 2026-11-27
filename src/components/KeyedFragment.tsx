import * as React from "react"

/**
 * A fragment that takes a `key` - use it instead of `<React.Fragment key={...}>`.
 *
 * In development, lovable-tagger (vite.config.ts) adds a `data-lov-id`
 * attribute to every named JSX element, `<React.Fragment>` included, and React
 * then warns on every render that a Fragment only accepts `key` and `children`.
 * This component ignores any extra props, so the tagger's attribute is simply
 * dropped. The shorthand `<>...</>` is never tagged and needs no change.
 */
const KeyedFragment = ({ children }: { children?: React.ReactNode }) => <>{children}</>

export default KeyedFragment
