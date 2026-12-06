import { useMemo } from 'react'
import { createBoardHost } from './host.js'

/**
 * Stable `host` for one board occurrence. Recreated only when one of its inputs changes
 * (locale switch → new `t`, html policy change, different call).
 */
export function useBoardHost({ ctx, sessionId, inputActions, t, callId, allowHtml }) {
  return useMemo(
    () =>
      createBoardHost({
        ctx,
        sessionId,
        inputActions,
        t,
        key: `${sessionId ?? ''}:${callId}`,
        allowHtml,
      }),
    [ctx, sessionId, inputActions, t, callId, allowHtml],
  )
}
