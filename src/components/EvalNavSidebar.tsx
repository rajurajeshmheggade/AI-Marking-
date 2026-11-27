import { useState } from "react"
import {
  BookOpen,
  CalendarCheck2,
  CalendarRange,
  ChevronLeft,
  FolderOpen,
  LayoutGrid,
  type LucideIcon,
} from "lucide-react"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { cn } from "@/lib/utils"

// Persisted in sessionStorage (not just component state) so collapsing the
// sidebar on one page - e.g. the Cycle page - keeps it collapsed after
// navigating to the next one - e.g. the Workspaces page - instead of each
// page resetting back to expanded on its own mount.
const EVAL_NAV_SIDEBAR_STORAGE_KEY = 'evalNavSidebarExpanded'

function readStoredExpanded(): boolean {
  try {
    const raw = sessionStorage.getItem(EVAL_NAV_SIDEBAR_STORAGE_KEY)
    return raw === null ? true : raw === '1'
  } catch {
    // sessionStorage can throw in restricted contexts (private mode, etc.);
    // fall back to the default rather than letting the page crash.
    return true
  }
}

/**
 * Shared expand/collapse state for EvalNavSidebar. Use this instead of local
 * `useState` in each page so the collapsed/expanded choice carries over when
 * navigating between pages that render this sidebar.
 */
export function useEvalNavSidebarExpanded(): [boolean, () => void] {
  const [expanded, setExpanded] = useState<boolean>(readStoredExpanded)

  const toggle = () => {
    setExpanded((prev) => {
      const next = !prev
      try {
        sessionStorage.setItem(EVAL_NAV_SIDEBAR_STORAGE_KEY, next ? '1' : '0')
      } catch {
        // Not persisted, but the toggle still works for this page.
      }
      return next
    })
  }

  return [expanded, toggle]
}

/**
 * Shared left sidebar for the Cycle -> Subjects -> Workspaces flow, so every
 * page in that chain renders the exact same items, order and styling instead
 * of each page building its own copy. Currently used by:
 *   - SubjectDashboard.tsx, once a cycle is picked (active="cycle")
 *   - OCREvaluation.tsx, the workspaces screen (active="workspaces")
 *
 * Each level's handler is optional on purpose: a page that has nowhere for an
 * item to go (e.g. "Workspaces" before any subject is picked, or "Subjects"
 * in Standalone Mode) simply omits that item rather than showing it grayed
 * out - only items that are either active or have somewhere to go render.
 */

export type EvalNavActiveKey = 'cycle' | 'subjects' | 'workspaces'

export interface EvalNavCycleTab {
  /** e.g. "2026-27 – Cycle 1" - selected year and cycle name together. */
  label: string
  onClick: () => void
}

export interface EvalNavSidebarProps {
  expanded: boolean
  onToggleExpanded: () => void
  /** Which item represents the page this sidebar is rendered on. */
  active: EvalNavActiveKey
  /**
   * Plain "Cycle" link, above `cycleTab`, going to the Year/Cycle picker
   * (a different cycle can be chosen there) - mirrors the breadcrumb's own
   * "Cycle" crumb. A separate destination from `cycleTab.onClick`, which
   * stays within the currently selected cycle. Omitted wherever there's
   * nowhere for it to go (e.g. Standalone Mode).
   */
  onCycleListClick?: () => void
  /** Shown once a cycle has been selected; omitted before that (nothing to show yet). */
  cycleTab?: EvalNavCycleTab
  /** Omitted in contexts with nowhere for "Subjects" to go (e.g. Standalone Mode). */
  onSubjectsClick?: () => void
  /**
   * The specific subject OCREvaluation is currently scoped to, shown below
   * "Subjects" - mirrors `cycleTab` one level down. Only one item is
   * highlighted "selected" at a time: this one while on the workspace list
   * (`workspaceOpened` false), handing the highlight off to the opened
   * workspace once `workspaceOpened` is true - at which point this becomes a
   * plain clickable link back to the workspace list via `onClick` (omit
   * `onClick` to leave it non-interactive instead). Omitted wherever there's
   * no subject context (e.g. Standalone Mode, generic-subject mode).
   */
  subjectTab?: { label: string; onClick?: () => void }
  /** Omitted until a subject/workspace context exists to jump to. */
  onWorkspacesClick?: () => void
  /**
   * Only meaningful when active === 'workspaces'. Landing on the Workspaces
   * screen shows the workspace *list* first, before any specific workspace is
   * opened - the item stays hidden (same as any other item with nowhere to
   * go) until a workspace is actually opened, instead of appearing greyed
   * out or looking "selected" immediately on arrival. Defaults to false.
   */
  workspaceOpened?: boolean
  /**
   * Name of the opened workspace, shown instead of the literal word
   * "Workspaces" once `workspaceOpened` is true - mirrors `cycleTab` /
   * `subjectTab` showing the specific selection rather than a generic label.
   * Falls back to "Workspaces" if omitted.
   */
  workspaceLabel?: string
}

/**
 * Where an item sits relative to the page being viewed:
 *   passed   - a level above the current page (a breadcrumb parent)
 *   current  - the page being viewed ("you are here")
 *   upcoming - a level below the current page
 */
type NavItemState = 'passed' | 'current' | 'upcoming'

interface NavItem {
  key: string
  label: string
  /** Short second line saying what the item is (e.g. "Selected cycle"). */
  caption: string
  icon: LucideIcon
  current: boolean
  /** Omitted for the current page and for non-interactive items. */
  onClick?: () => void
}

// Every visual decision per state lives here, so the three looks stay in sync.
const STATE_STYLES: Record<NavItemState, { tile: string; label: string; caption: string }> = {
  current: {
    tile: 'bg-gradient-to-br from-teal-500 to-teal-600 text-white shadow-md shadow-teal-600/25',
    label: 'font-semibold text-teal-900',
    caption: 'text-teal-700/80',
  },
  passed: {
    tile: 'bg-white text-teal-600 ring-1 ring-inset ring-teal-200 group-hover:bg-teal-50 group-hover:ring-teal-300',
    label: 'font-medium text-gray-700 group-hover:text-gray-900',
    caption: 'text-gray-400',
  },
  upcoming: {
    tile: 'bg-gray-50 text-gray-400 ring-1 ring-inset ring-gray-200 group-hover:text-teal-600 group-hover:ring-teal-200',
    label: 'font-medium text-gray-500 group-hover:text-gray-800',
    caption: 'text-gray-400',
  },
}

export function EvalNavSidebar({
  expanded,
  onToggleExpanded,
  active,
  onCycleListClick,
  cycleTab,
  onSubjectsClick,
  subjectTab,
  onWorkspacesClick,
  workspaceOpened = false,
  workspaceLabel,
}: EvalNavSidebarProps) {
  const isCycleActive = active === 'cycle'
  const isSubjectsActive = active === 'subjects'
  const isWorkspacesPage = active === 'workspaces'
  // Highlighted only once a specific workspace is opened, not just from
  // landing on the workspace list.
  const isWorkspacesHighlighted = isWorkspacesPage && workspaceOpened
  // The subject tab is highlighted while on its workspace list; once a
  // specific workspace is opened, the highlight moves to that workspace
  // item instead, so only one item is ever shown "selected" at a time.
  const isSubjectTabHighlighted = !!subjectTab && !isWorkspacesHighlighted

  // Top-down drill-down path: Cycle list > selected cycle > Subjects >
  // selected subject > workspace. Items with nowhere to go are left out
  // entirely, same rule as before.
  const items: NavItem[] = []
  if (onCycleListClick) {
    items.push({ key: 'cycle-list', label: 'Cycle', caption: 'Change year or cycle', icon: CalendarRange, current: false, onClick: onCycleListClick })
  }
  if (cycleTab) {
    items.push({ key: 'cycle', label: cycleTab.label, caption: 'Selected cycle', icon: CalendarCheck2, current: isCycleActive, onClick: isCycleActive ? undefined : cycleTab.onClick })
  }
  if (isSubjectsActive || onSubjectsClick) {
    items.push({ key: 'subjects', label: 'Subjects', caption: 'All subjects', icon: LayoutGrid, current: isSubjectsActive, onClick: isSubjectsActive ? undefined : onSubjectsClick })
  }
  if (subjectTab) {
    items.push({ key: 'subject', label: subjectTab.label, caption: 'Selected subject', icon: BookOpen, current: isSubjectTabHighlighted, onClick: isSubjectTabHighlighted ? undefined : subjectTab.onClick })
  }
  if (isWorkspacesHighlighted || onWorkspacesClick) {
    items.push({
      key: 'workspace',
      label: isWorkspacesHighlighted ? (workspaceLabel || 'Workspaces') : 'Workspaces',
      caption: isWorkspacesHighlighted ? 'Current workspace' : 'Workspace list',
      icon: FolderOpen,
      current: isWorkspacesHighlighted,
      onClick: isWorkspacesHighlighted ? undefined : onWorkspacesClick,
    })
  }

  // Nothing to show (e.g. a bare /ocr-evaluation Standalone Mode mount, with
  // no cycle context, no "Subjects" to go back to, and no workspace opened
  // yet) - render nothing rather than an empty shell with just the toggle.
  if (items.length === 0) return null

  // With no item marked current (e.g. a workspace list with no subject tab),
  // every item shown is still a parent of the page being viewed.
  const currentIndex = items.findIndex((item) => item.current)
  const stateAt = (index: number): NavItemState => {
    if (currentIndex === -1 || index < currentIndex) return 'passed'
    return index === currentIndex ? 'current' : 'upcoming'
  }

  return (
    <aside
      aria-label="Evaluation navigation"
      className={cn(
        // No overflow-hidden here: the toggle hangs half outside the right
        // border. The <nav> below does the clipping during the width animation.
        'relative flex shrink-0 flex-col border-r border-gray-200/80',
        'bg-gradient-to-b from-white via-white to-teal-50/40',
        'transition-[width] duration-300 ease-in-out motion-reduce:transition-none',
        expanded ? 'w-60' : 'w-16',
      )}
    >
      {/* Collapse/expand toggle: a round chevron pinned on the right border,
          half inside and half outside the sidebar. z-30 keeps it above the
          page content beside the sidebar, which it overlaps by half its width.
          top-[22px] centres it (28px tall) on the first item's row (nav pt-3
          + half the 48px row = 36px), level with the page breadcrumb. */}
      <Tooltip>
        <TooltipTrigger asChild>
          <button
            type="button"
            onClick={onToggleExpanded}
            aria-label={expanded ? 'Collapse sidebar' : 'Expand sidebar'}
            aria-expanded={expanded}
            aria-controls="eval-nav-sidebar-levels"
            className={cn(
              'absolute -right-3.5 top-[22px] z-30 flex h-7 w-7 items-center justify-center rounded-full',
              'border border-teal-200 bg-white text-teal-600 shadow-md shadow-teal-900/10 outline-none',
              'transition-colors duration-200 hover:border-teal-600 hover:bg-teal-600 hover:text-white',
              'focus-visible:ring-2 focus-visible:ring-teal-500 focus-visible:ring-offset-2',
            )}
          >
            <ChevronLeft
              className={cn(
                'h-4 w-4 transition-transform duration-300 motion-reduce:transition-none',
                !expanded && 'rotate-180',
              )}
            />
          </button>
        </TooltipTrigger>
        <TooltipContent
          side="right"
          sideOffset={8}
          className="border-gray-800 bg-gray-900 px-2.5 py-1.5 text-xs font-medium text-white shadow-lg"
        >
          {expanded ? 'Collapse sidebar' : 'Expand sidebar'}
        </TooltipContent>
      </Tooltip>

      <nav
        id="eval-nav-sidebar-levels"
        aria-label="Evaluation levels"
        className="flex-1 overflow-y-auto overflow-x-hidden px-2 pt-3 pb-3"
      >
        <ol className="space-y-1">
          {items.map((item, index) => {
            const state = stateAt(index)
            const styles = STATE_STYLES[state]
            const interactive = !!item.onClick
            const isLast = index === items.length - 1
            // The rail segment below this item is teal when it leads down
            // towards the current page, grey when it leads past it.
            const railActive = !isLast && stateAt(index + 1) !== 'upcoming'
            const Icon = item.icon

            const row = (
              <button
                type="button"
                onClick={item.onClick}
                aria-current={state === 'current' ? 'page' : undefined}
                aria-disabled={interactive ? undefined : true}
                // Text is hidden when collapsed, so the button needs its own name.
                aria-label={expanded ? undefined : `${item.label}, ${item.caption}`}
                title={expanded ? item.label : undefined}
                className={cn(
                  'group relative z-10 flex h-12 w-full items-center gap-3 rounded-xl text-left outline-none',
                  'transition-colors duration-200 focus-visible:ring-2 focus-visible:ring-teal-500',
                  expanded ? 'px-2' : 'justify-center px-0',
                  state === 'current' && 'bg-teal-50/90 shadow-[inset_0_0_0_1px_rgba(20,184,166,0.15)]',
                  state !== 'current' && interactive && 'hover:bg-gray-100/70',
                  interactive ? 'cursor-pointer' : 'cursor-default',
                )}
              >
                <span
                  className={cn(
                    'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition-all duration-200',
                    styles.tile,
                  )}
                >
                  <Icon className="h-4 w-4" />
                </span>
                {expanded && (
                  <span className="min-w-0 flex-1 animate-in fade-in-0 slide-in-from-left-1 duration-300">
                    <span className={cn('block truncate text-sm leading-5 transition-colors', styles.label)}>
                      {item.label}
                    </span>
                    <span className={cn('block truncate text-[11px] leading-4', styles.caption)}>
                      {item.caption}
                    </span>
                  </span>
                )}
                {expanded && state === 'current' && (
                  <span
                    className="mr-1 h-2 w-2 shrink-0 rounded-full bg-teal-500 ring-4 ring-teal-100"
                    aria-hidden="true"
                  />
                )}
              </button>
            )

            return (
              <li key={item.key} className="relative">
                {/* Rail joining this item's icon to the next one's: starts at
                    the bottom of this 32px tile (top-10) and runs into the next
                    row up to its tile (-bottom-3, past the 4px list gap). The
                    tile is centred at 24px in both widths, hence left-[23px]. */}
                {!isLast && (
                  <span
                    aria-hidden="true"
                    className={cn(
                      'pointer-events-none absolute left-[23px] top-10 -bottom-3 z-20 w-0.5 rounded-full transition-colors duration-300',
                      railActive ? 'bg-teal-300' : 'bg-gray-200',
                    )}
                  />
                )}
                {expanded ? (
                  row
                ) : (
                  <Tooltip>
                    <TooltipTrigger asChild>{row}</TooltipTrigger>
                    <TooltipContent
                      side="right"
                      sideOffset={10}
                      className="border-gray-800 bg-gray-900 px-3 py-2 text-white shadow-lg"
                    >
                      <p className="text-xs font-semibold">{item.label}</p>
                      <p className="text-[11px] text-gray-300">
                        {state === 'current' ? 'You are here' : item.caption}
                      </p>
                    </TooltipContent>
                  </Tooltip>
                )}
              </li>
            )
          })}
        </ol>
      </nav>
    </aside>
  )
}
