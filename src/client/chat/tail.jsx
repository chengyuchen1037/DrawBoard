import { useMemo } from 'react'
import { Board } from '../board/board-root.jsx'
import { parseBoardArgs } from './boards.js'
import { useAllowHtml } from './config.js'
import { CopySpecButton } from './copy.jsx'
import { KIND, selectPinnedBoards } from './events.js'
import { useBoardHost } from './use-host.js'

function PinnedBoard({ ctx, item, sessionId, inputActions, t, allowHtml }) {
  const host = useBoardHost({ ctx, sessionId, inputActions, t, callId: item.callId, allowHtml })
  const { board, raw } = item.parsed
  return (
    <section className="dbd-chat-pinned" data-dbd-call={item.callId}>
      <Board
        board={board}
        host={host}
        variant="pinned"
        toolbar={<CopySpecButton t={t} text={() => JSON.stringify(raw, null, 2)} />}
      />
    </section>
  )
}

/**
 * Pinned boards of a completed turn, rendered under the assistant's answer. The Turn tail is a
 * list seat independent of the folded "process" group, so boards stay visible when the turn's
 * tool calls collapse. Every list entry renders for every turn, so this one narrows to its own.
 */
export function DrawBoardTail({ ctx, turn, seq, sessionId, inputActions, t }) {
  const allowHtml = useAllowHtml()
  const data = turn?.data?.get?.(KIND)
  const bound = turn?.end?.seq ?? seq
  const pinned = useMemo(() => selectPinnedBoards(data, bound, parseBoardArgs), [data, bound])
  if (pinned.length === 0) return null
  return (
    <div className="dbd-chat-tail" role="group" aria-label={t('row.title')}>
      {pinned.map((item) => (
        <PinnedBoard
          key={item.callId}
          ctx={ctx}
          item={item}
          sessionId={sessionId}
          inputActions={inputActions}
          t={t}
          allowHtml={allowHtml}
        />
      ))}
    </div>
  )
}

/** @param {any} ctx */
export function createTurnTail(ctx) {
  return function DrawBoardTurnTail(props) {
    return <DrawBoardTail {...props} ctx={ctx} />
  }
}
