// <Board/>: the board shell: header (icon + title, mono subtitle, toolbar), tab bar, body of the
// active tab (blocks + links overlay), the detail panel (bottom | side | inline-aware), footer.
// Also exports <BoardSkeleton/>, the shimmering placeholder shown while arguments still stream.
import { useEffect, useId, useMemo, useRef } from 'react'
import { BoardProvider, translate, usePrefersReducedMotion } from './provider.jsx'
import { useBoard } from './context.js'
import { RenderBlocks } from './registry.js'
import { LinksOverlay } from './links.jsx'
import { Icon } from './icons.jsx'
import { DetailView } from './blocks/card.jsx'

function ResetGlyph() {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d="M4.5 12a7.5 7.5 0 1 0 2.4-5.5" />
      <path d="M4 3.5v4.5h4.5" />
    </svg>
  )
}

function CloseGlyph() {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d="M6 6l12 12M18 6L6 18" />
    </svg>
  )
}

const isTextField = (el) =>
  el instanceof Element && (el.matches('input, textarea, select') || el.isContentEditable)

/** Tab bar: roving tabindex, Arrow/Home/End navigation with automatic activation. */
function TabBar({ uid }) {
  const b = useBoard()
  const { tabs, tabId } = b
  const refs = useRef([])
  const activeIndex = Math.max(
    0,
    tabs.findIndex((tab) => tab.id === tabId),
  )

  useEffect(() => {
    // Keep the active tab visible when the bar scrolls horizontally. Only the bar itself is
    // scrolled (scrollIntoView would also scroll the whole chat page to the board).
    const tab = refs.current[activeIndex]
    const bar = tab?.parentElement
    if (!tab || !bar || bar.scrollWidth <= bar.clientWidth) return
    const left = tab.offsetLeft
    const right = left + tab.offsetWidth
    if (left < bar.scrollLeft) bar.scrollLeft = Math.max(0, left - 8)
    else if (right > bar.scrollLeft + bar.clientWidth) bar.scrollLeft = right - bar.clientWidth + 8
  }, [activeIndex])

  const onKeyDown = (event, index) => {
    const count = tabs.length
    let next
    if (event.key === 'ArrowRight') next = (index + 1) % count
    else if (event.key === 'ArrowLeft') next = (index - 1 + count) % count
    else if (event.key === 'Home') next = 0
    else if (event.key === 'End') next = count - 1
    else return
    event.preventDefault()
    b.setTab(tabs[next].id)
    refs.current[next]?.focus()
  }

  return (
    <div className="dbd-tabs" role="tablist" aria-label={b.t('board.tabs')}>
      {tabs.map((tab, index) => {
        const active = index === activeIndex
        const label = b.text(tab.label)
        return (
          <button
            key={tab.id}
            ref={(el) => {
              refs.current[index] = el
            }}
            type="button"
            role="tab"
            id={`${uid}-tab-${index}`}
            className="dbd-tab"
            aria-selected={active}
            aria-controls={`${uid}-panel`}
            tabIndex={active ? 0 : -1}
            data-active={active ? 'true' : 'false'}
            data-tab-id={tab.id}
            onClick={() => b.setTab(tab.id)}
            onKeyDown={(event) => onKeyDown(event, index)}
          >
            {tab.icon ? <Icon name={tab.icon} size={14} /> : null}
            <span>{label}</span>
          </button>
        )
      })}
    </div>
  )
}

function BoardView({ toolbar, children }) {
  const b = useBoard()
  const { board, tab, tabs } = b
  const uid = useId()
  const innerRef = useRef(null)
  const activeTabId = tab ? tab.id : ''
  const hasSelectables = useMemo(() => {
    for (const item of b.selectables.values()) if (item.tabId === activeTabId) return true
    return false
  }, [b.selectables, activeTabId])

  if (!tab) {
    return (
      <div
        className="dbd-root"
        data-empty="true"
        data-motion="off"
        data-scheme={b.scheme}
        ref={b.rootRef}
      >
        <div className="dbd-block-error" role="note">
          <span className="dbd-block-error-icon" aria-hidden="true">
            !
          </span>
          <span>{b.t('board.invalid')}</span>
        </div>
      </div>
    )
  }

  const showTabs = tabs.some((item) => !item.hidden)
  const activeIndex = Math.max(0, tabs.indexOf(tab))
  const title = b.text(board.title)
  const subtitle = b.text(board.subtitle)
  const footer = b.text(board.footer)
  const hasHeader = Boolean(title || subtitle || board.icon || toolbar || b.dirty)

  // detail panel -------------------------------------------------------------------------------
  const mode = board.detail === 'side' || board.detail === 'inline' ? board.detail : 'bottom'
  const selectedItem = b.selected ? b.selectables.get(b.selected) : undefined
  // inline mode: cards expand in place; other kinds fall back to the panel below the body.
  const cardInline = mode === 'inline' && selectedItem?.kind === 'card'
  const showPanel =
    mode === 'inline'
      ? Boolean(selectedItem) && !cardInline
      : hasSelectables || Boolean(selectedItem)

  const height =
    typeof board.height === 'number' && Number.isFinite(board.height) ? board.height : undefined

  return (
    <div
      className="dbd-root"
      ref={b.rootRef}
      role={title ? 'group' : undefined}
      aria-label={title || undefined}
      data-motion={b.motion ? 'on' : 'off'}
      data-variant={b.variant}
      data-scheme={b.scheme}
      data-accent={board.accent && board.accent !== 'brand' ? board.accent : undefined}
      data-detail={mode}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && b.selected && !isTextField(event.target)) b.select(null)
      }}
    >
      {hasHeader ? (
        <div className="dbd-head">
          <div className="dbd-head-main">
            {board.icon ? (
              <span className="dbd-head-icon">
                <Icon name={board.icon} size={18} />
              </span>
            ) : null}
            {title ? (
              <div className="dbd-title" role="heading" aria-level={3}>
                {title}
              </div>
            ) : null}
          </div>
          <div className="dbd-head-side">
            {subtitle ? <div className="dbd-subtitle">{subtitle}</div> : null}
            {b.dirty || toolbar ? (
              <div className="dbd-toolbar">
                {b.dirty ? (
                  <button
                    type="button"
                    className="dbd-iconbtn"
                    data-action="reset"
                    onClick={b.reset}
                    title={b.t('board.reset.hint')}
                    aria-label={b.t('board.reset')}
                  >
                    <ResetGlyph />
                  </button>
                ) : null}
                {toolbar}
              </div>
            ) : null}
          </div>
        </div>
      ) : null}

      {showTabs ? <TabBar uid={uid} /> : null}

      <div className="dbd-main" key={b.epoch} data-detail={mode === 'side' ? 'side' : 'bottom'}>
        <div
          className="dbd-body"
          id={`${uid}-panel`}
          role={showTabs ? 'tabpanel' : undefined}
          aria-labelledby={showTabs ? `${uid}-tab-${activeIndex}` : undefined}
          data-scroll={height ? 'true' : undefined}
          style={height ? { maxHeight: `${height}px` } : undefined}
        >
          <div className="dbd-body-inner" ref={innerRef} key={tab.id}>
            <RenderBlocks blocks={tab.blocks} />
            <LinksOverlay links={tab.links} containerRef={innerRef} />
          </div>
        </div>

        {showPanel ? (
          <aside
            className="dbd-detail"
            role="region"
            aria-label={b.t('detail.region')}
            aria-live="polite"
            data-empty={selectedItem ? undefined : 'true'}
          >
            {selectedItem ? (
              <>
                <button
                  type="button"
                  className="dbd-iconbtn dbd-detail-close"
                  onClick={() => b.select(null)}
                  title={b.t('detail.close')}
                  aria-label={b.t('detail.close')}
                >
                  <CloseGlyph />
                </button>
                <DetailView key={selectedItem.id} item={selectedItem} />
              </>
            ) : (
              <div className="dbd-detail-hint">{b.t('detail.hint')}</div>
            )}
          </aside>
        ) : null}
      </div>

      {footer ? <div className="dbd-foot">{footer}</div> : null}
      {children}
    </div>
  )
}

/**
 * The interactive board.
 * @param {object} props
 * @param {any} props.board                normalized board (never mutated)
 * @param {any} [props.host]               { sendPrompt, draftPrompt, t, scheme, canSend, allowHtml, persist }
 * @param {'live'|'pinned'|'inline'} [props.variant]
 * @param {import('react').ReactNode} [props.toolbar]  rendered at the right end of the header toolbar
 * @param {import('react').ReactNode} [props.children] rendered at the end of the board root
 */
export function Board({ board, host, variant, toolbar, children }) {
  return (
    <BoardProvider board={board} host={host} variant={variant}>
      <BoardView toolbar={toolbar}>{children}</BoardView>
    </BoardProvider>
  )
}

/**
 * Shimmering placeholder shown while the model is still streaming the board arguments.
 * Works without a provider; pass `host` to localize its label.
 * @param {{ host?: { t?: Function }, label?: string }} props
 */
export function BoardSkeleton({ host, label }) {
  const reduced = usePrefersReducedMotion()
  const text = label ?? translate(host?.t, 'board.loading')
  return (
    <div
      className="dbd-root dbd-sk"
      role="status"
      aria-busy="true"
      aria-label={text}
      data-motion={reduced ? 'off' : 'on'}
    >
      <div className="dbd-sk-head">
        <span className="dbd-sk-bar" style={{ width: '34%' }} />
        <span className="dbd-sk-bar" style={{ width: '14%' }} />
      </div>
      <div className="dbd-sk-body">
        <span className="dbd-sk-bar" style={{ width: '82%' }} />
        <span className="dbd-sk-bar" style={{ width: '58%' }} />
        <div className="dbd-sk-cards">
          <span className="dbd-sk-card" />
          <span className="dbd-sk-card" />
          <span className="dbd-sk-card" />
        </div>
      </div>
    </div>
  )
}

export default Board
