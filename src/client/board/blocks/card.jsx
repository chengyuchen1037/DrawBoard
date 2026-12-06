// card: the workhorse container (SPEC §4): title/subtitle/text/icon/badge/status, nested
// children, optional detail (makes it selectable), collapsible body. Also exports <DetailView/>,
// the rendering of one selected item's detail, used by the board's detail panel and by cards
// in `detail: "inline"` mode.
import { useId, useState } from 'react'
import { ENUMS } from '../../../shared/limits.js'
import { useBoard, useSelectable } from '../context.js'
import { RenderBlocks } from '../registry.js'
import { Icon } from '../icons.jsx'
import { RichText } from '../rich-text.jsx'

/**
 * The detail of one selectable item: title (accent/tone colour), right-aligned monospace meta,
 * rich text and any blocks.
 * @param {{ item: { id: string, kind: string, title?: string, detail?: any, tone?: string, mono?: boolean } }} props
 */
export function DetailView({ item }) {
  const b = useBoard()
  const detail = item && typeof item.detail === 'object' && item.detail !== null ? item.detail : {}
  const tone = b.tone(item?.tone)
  const title = b.text(detail.title !== undefined ? detail.title : item?.title)
  const meta = b.text(detail.meta)
  const text = b.text(detail.text)
  const blocks = Array.isArray(detail.blocks) ? detail.blocks : []
  return (
    <div
      className="dbd-detail-view"
      data-kind={item?.kind}
      data-tone={tone !== 'neutral' ? tone : undefined}
    >
      {title || meta ? (
        <div className="dbd-detail-head">
          <div className="dbd-detail-title" data-mono={item?.mono ? 'true' : undefined}>
            {title}
          </div>
          {meta ? <div className="dbd-detail-meta">{meta}</div> : null}
        </div>
      ) : null}
      {text ? (
        <div className="dbd-detail-text">
          <RichText text={text} />
        </div>
      ) : null}
      {blocks.length > 0 ? (
        <div className="dbd-detail-blocks">
          <RenderBlocks blocks={blocks} />
        </div>
      ) : null}
    </div>
  )
}

function Chevron() {
  return (
    <svg
      className="dbd-chevron"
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
      <path d="M6 9l6 6 6-6" />
    </svg>
  )
}

/** @param {{ block: any }} props */
export function CardBlock({ block }) {
  const b = useBoard()
  const uid = useId()
  const id = block.id
  const { selectable, selected, props: selectProps } = useSelectable(id, true)
  const collapsible = block.collapsible === true
  const [open, setOpen] = useState(block.open !== false)

  const title = b.text(block.title)
  const subtitle = b.text(block.subtitle)
  const text = b.text(block.text)
  const badge = b.text(block.badge)
  const tone = b.tone(block.tone)
  const badgeTone = block.badgeTone ? b.tone(block.badgeTone) : tone
  const statusValue = b.value(block.status)
  const status = ENUMS.status.includes(statusValue) ? statusValue : ''
  const highlight = b.bool(block.highlight, false)
  const pulse = b.bool(block.pulse, false)

  const hasChildren = Array.isArray(block.children) && block.children.length > 0
  const childrenId = `${uid}-children`
  const showChildren = hasChildren && (!collapsible || open)
  const item = selectable ? b.selectables.get(id) : undefined
  const inlineDetail = selected && b.board.detail === 'inline' && item !== undefined

  const hasHead = Boolean(title || subtitle || block.icon || badge || status || collapsible)
  const titleId = `${uid}-title`
  const subtitleId = `${uid}-sub`
  const textId = `${uid}-text`
  const describedBy = [subtitle ? subtitleId : '', text ? textId : ''].filter(Boolean).join(' ')

  const headContent = (
    <>
      {status ? (
        <span
          className="dbd-dot"
          data-status={status}
          role="img"
          aria-label={b.t(`status.${status}`)}
          title={b.t(`status.${status}`)}
        />
      ) : null}
      {block.icon ? (
        <span className="dbd-card-icon">
          <Icon name={block.icon} size={16} />
        </span>
      ) : null}
      <span className="dbd-card-titles">
        {title ? (
          <span className="dbd-card-title" id={titleId} data-mono={block.mono ? 'true' : undefined}>
            {title}
          </span>
        ) : null}
        {subtitle ? (
          <span className="dbd-card-sub" id={subtitleId}>
            {subtitle}
          </span>
        ) : null}
      </span>
      {badge ? (
        <span className="dbd-badge" data-tone={badgeTone}>
          {badge}
        </span>
      ) : null}
      {collapsible ? <Chevron /> : null}
    </>
  )

  const label = selectable ? title || b.text(item?.detail?.title) || item?.title || id : undefined

  return (
    <div
      className="dbd-card"
      data-tone={tone}
      data-status={status || undefined}
      data-highlight={highlight ? 'true' : undefined}
      data-pulse={pulse ? 'true' : undefined}
      data-compact={block.compact ? 'true' : undefined}
      data-collapsible={collapsible ? 'true' : undefined}
      data-open={collapsible ? (open ? 'true' : 'false') : undefined}
      aria-label={label}
      aria-describedby={selectable && describedBy ? describedBy : undefined}
      {...selectProps}
    >
      {hasHead ? (
        collapsible ? (
          <button
            type="button"
            className="dbd-card-head"
            aria-expanded={open}
            aria-controls={hasChildren ? childrenId : undefined}
            title={b.t(open ? 'card.collapse' : 'card.expand')}
            onClick={() => setOpen((value) => !value)}
          >
            {headContent}
          </button>
        ) : (
          <div className="dbd-card-head">{headContent}</div>
        )
      ) : null}
      {text ? (
        <div className="dbd-card-text" id={textId}>
          <RichText text={text} />
        </div>
      ) : null}
      {showChildren ? (
        <div className="dbd-card-children" id={childrenId}>
          <RenderBlocks blocks={block.children} />
        </div>
      ) : null}
      {inlineDetail ? (
        <div className="dbd-card-detail" data-dbd-stop="">
          <DetailView item={item} />
        </div>
      ) : null}
    </div>
  )
}
