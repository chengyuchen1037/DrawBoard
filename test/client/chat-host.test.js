import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createBoardHost, draftPrompt, sendPrompt } from '../../src/client/chat/host.js'
import { clearPersistedBoards, persistFor } from '../../src/client/chat/persist.js'

const ctxWith = (services) => ({ get: (name) => services[name] })

describe('sendPrompt', () => {
  it('sends through the conversation service (with local echo) as a queued prompt', async () => {
    const session = { id: 's1' }
    const sendSession = vi.fn().mockResolvedValue({ kind: 'success' })
    const ctx = ctxWith({
      sessions: { binding: (id) => (id === 's1' ? { session } : undefined) },
      conversation: { sendSession },
    })
    await expect(sendPrompt(ctx, 's1', '  Deploy it  ')).resolves.toEqual({ ok: true })
    expect(sendSession).toHaveBeenCalledWith(session, 'Deploy it', [], 'queue')
  })

  it('reports rejection from the conversation service', async () => {
    const ctx = ctxWith({
      sessions: { binding: () => ({ session: {} }) },
      conversation: { sendSession: async () => ({ kind: 'error' }) },
    })
    const out = await sendPrompt(ctx, 's1', 'hi')
    expect(out.ok).toBe(false)
    expect(out.error).toMatch(/not accepted/)
  })

  it('falls back to session.prompt when the conversation service is absent', async () => {
    const prompt = vi.fn().mockResolvedValue({ ok: true })
    const ctx = ctxWith({ sessions: { binding: () => ({ session: { prompt } }) } })
    await expect(sendPrompt(ctx, 's1', 'hello')).resolves.toEqual({ ok: true })
    expect(prompt).toHaveBeenCalledWith([{ type: 'text', text: 'hello' }], 'queue')

    const failing = ctxWith({
      sessions: {
        binding: () => ({
          session: { prompt: async () => ({ ok: false, error: { message: 'archived' } }) },
        }),
      },
    })
    await expect(sendPrompt(failing, 's1', 'hello')).resolves.toEqual({
      ok: false,
      error: 'archived',
    })
  })

  it('handles missing sessions, empty text and thrown errors', async () => {
    await expect(sendPrompt(ctxWith({}), 's1', 'x')).resolves.toMatchObject({ ok: false })
    await expect(sendPrompt(ctxWith({}), 's1', '   ')).resolves.toMatchObject({ ok: false })
    const throwing = ctxWith({
      sessions: {
        binding: () => {
          throw new Error('kaput')
        },
      },
    })
    await expect(sendPrompt(throwing, 's1', 'x')).resolves.toEqual({ ok: false, error: 'kaput' })
    await expect(sendPrompt({}, 's1', 'x')).resolves.toMatchObject({ ok: false })
  })
})

describe('draftPrompt', () => {
  it('inserts at the caret when the editor accepts it', () => {
    const actions = {
      captureInsertion: vi.fn(() => ({ draftRev: 1 })),
      insertText: vi.fn(() => true),
      setDraft: vi.fn(),
    }
    expect(draftPrompt(actions, 'Deploy to ')).toBe(true)
    expect(actions.insertText).toHaveBeenCalledWith('Deploy to ', { draftRev: 1 })
    expect(actions.setDraft).not.toHaveBeenCalled()
  })

  it('falls back to replacing the draft', () => {
    const actions = { captureInsertion: () => ({}), insertText: () => false, setDraft: vi.fn() }
    expect(draftPrompt(actions, 'text')).toBe(true)
    expect(actions.setDraft).toHaveBeenCalledWith('text')
  })

  it('is safe without actions or with throwing actions', () => {
    expect(draftPrompt(undefined, 'x')).toBe(false)
    expect(draftPrompt({ setDraft: vi.fn() }, '')).toBe(false)
    expect(
      draftPrompt(
        {
          captureInsertion: () => {
            throw new Error('x')
          },
        },
        'x',
      ),
    ).toBe(false)
  })
})

describe('persistFor', () => {
  beforeEach(() => clearPersistedBoards())

  it('round-trips snapshots per key and evicts the oldest entries', () => {
    const a = persistFor('s:a')
    expect(a.load()).toBeUndefined()
    a.save({ tabId: 't2', vars: { n: 1 } })
    expect(persistFor('s:a').load()).toEqual({ tabId: 't2', vars: { n: 1 } })
    expect(persistFor('s:b').load()).toBeUndefined()
    a.save(null) // ignored
    expect(a.load()).toEqual({ tabId: 't2', vars: { n: 1 } })
    for (let i = 0; i < 250; i += 1) persistFor(`k${i}`).save({ i })
    expect(persistFor('s:a').load()).toBeUndefined() // evicted
    expect(persistFor('k249').load()).toEqual({ i: 249 })
  })
})

describe('createBoardHost', () => {
  it('exposes the board-facing host interface', async () => {
    const setDraft = vi.fn()
    const host = createBoardHost({
      ctx: ctxWith({
        sessions: { binding: () => ({ session: { prompt: async () => ({ ok: true }) } }) },
      }),
      sessionId: 's1',
      inputActions: { setDraft },
      t: (k) => k,
      key: 's1:call1',
      allowHtml: false,
    })
    expect(host.allowHtml).toBe(false)
    expect(host.canSend).toBe(true)
    expect(host.t('x')).toBe('x')
    await expect(host.sendPrompt('hi')).resolves.toEqual({ ok: true })
    host.draftPrompt('draft me')
    expect(setDraft).toHaveBeenCalledWith('draft me')
    host.persist.save({ tabId: 'a' })
    expect(persistFor('s1:call1').load()).toEqual({ tabId: 'a' })
  })

  it('keeps html disabled unless the caller enables it', () => {
    const base = { ctx: ctxWith({}), sessionId: 's1', t: (k) => k, key: 's1:call2' }
    expect(createBoardHost(base).allowHtml).toBe(false)
    expect(createBoardHost({ ...base, allowHtml: undefined }).allowHtml).toBe(false)
    expect(createBoardHost({ ...base, allowHtml: true }).allowHtml).toBe(true)
  })
})
