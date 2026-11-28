// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest'
import { fireEvent, screen, waitFor, act } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderBlocks } from './helpers/extras-render.jsx'
import {
  choiceOptions,
  formatSliderValue,
  trimNumber,
} from '../../src/client/board/blocks/controls.jsx'

afterEach(() => {
  vi.useRealTimers()
})

describe('formatSliderValue / trimNumber', () => {
  it('trims float noise and handles NaN', () => {
    expect(trimNumber(0.1 + 0.2)).toBe('0.3')
    expect(trimNumber(NaN)).toBe('—')
    expect(formatSliderValue(NaN, 'number')).toBe('—')
  })

  it('formats percent (0–100 scale and 0–1 scale), fixed1 and fixed2', () => {
    expect(formatSliderValue(35, 'percent', 0, 100)).toBe('35%')
    expect(formatSliderValue(0.35, 'percent', 0, 1)).toBe('35%')
    expect(formatSliderValue(2, 'fixed1')).toBe('2.0')
    expect(formatSliderValue(2.456, 'fixed2')).toBe('2.46')
    expect(formatSliderValue(7, 'number')).toBe('7')
  })
})

describe('choiceOptions', () => {
  it('accepts strings and objects and drops garbage', () => {
    const out = choiceOptions(['a', { value: 'b', label: 'Bee' }, { label: 'c' }, null, 5, {}])
    expect(out.map((o) => o.value)).toEqual(['a', 'b', 'c', '5'])
    expect(out[1].label).toBe('Bee')
    expect(choiceOptions(undefined)).toEqual([])
  })
})

describe('slider', () => {
  const slider = {
    type: 'slider',
    id: 'n',
    label: 'Replicas',
    min: 1,
    max: 10,
    step: 1,
    value: 3,
    unit: 'pods',
    hint: 'How many copies',
    marks: [1, 5, 10, 99],
  }

  it('renders label, readout, hint and marks with proper aria', () => {
    renderBlocks(slider)
    const input = screen.getByRole('slider', { name: 'Replicas' })
    expect(input).toHaveAttribute('min', '1')
    expect(input).toHaveAttribute('max', '10')
    expect(input).toHaveAttribute('aria-valuetext', '3 pods')
    expect(input.value).toBe('3')
    expect(screen.getByText('3 pods')).toBeInTheDocument()
    expect(screen.getByText('How many copies')).toBeInTheDocument()
    // marks outside the range are dropped
    expect(document.querySelectorAll('.dbd-slider-mark')).toHaveLength(3)
  })

  it('writes the variable and updates expressions', () => {
    const view = renderBlocks([slider, { type: 'expr', id: 'e', text: '{{ n * 2 }} cores' }])
    expect(screen.getByTestId('expr')).toHaveTextContent('6 cores')
    fireEvent.change(screen.getByRole('slider'), { target: { value: '7' } })
    expect(view.vars().n).toBe(7)
    expect(screen.getByTestId('expr')).toHaveTextContent('14 cores')
    expect(screen.getByRole('slider')).toHaveAttribute('aria-valuetext', '7 pods')
  })

  it('formats the readout (fixed2) and survives a degenerate range', () => {
    renderBlocks({
      type: 'slider',
      id: 'x',
      label: 'X',
      min: 5,
      max: 5,
      value: 5,
      format: 'fixed2',
    })
    const input = screen.getByRole('slider')
    expect(Number(input.max)).toBeGreaterThan(Number(input.min))
    expect(screen.getByText('5.00')).toBeInTheDocument()
  })

  it('tolerates a garbage variable value', () => {
    renderBlocks({ type: 'slider', id: 'g', label: 'G', min: 0, max: 10 }, { state: { g: 'abc' } })
    expect(screen.getByRole('slider')).toHaveAttribute('aria-valuetext', '0')
  })
})

describe('toggle', () => {
  const toggle = { type: 'toggle', id: 'on', label: 'Cache', hint: 'Use the cache', value: false }

  it('is a switch that flips on click and with the keyboard', async () => {
    const user = userEvent.setup()
    const view = renderBlocks([toggle, { type: 'expr', id: 'e', text: '{{ on ? "yes" : "no" }}' }])
    const sw = screen.getByRole('switch', { name: 'Cache' })
    expect(sw).toHaveAttribute('aria-checked', 'false')
    expect(sw).toHaveAccessibleDescription('Use the cache')
    expect(screen.getByTestId('expr')).toHaveTextContent('no')
    await user.click(sw)
    expect(sw).toHaveAttribute('aria-checked', 'true')
    expect(view.vars().on).toBe(true)
    expect(screen.getByTestId('expr')).toHaveTextContent('yes')
    sw.focus()
    await user.keyboard(' ')
    expect(sw).toHaveAttribute('aria-checked', 'false')
    await user.keyboard('{Enter}')
    expect(sw).toHaveAttribute('aria-checked', 'true')
  })

  it('honours the initial state', () => {
    renderBlocks({ ...toggle, value: undefined }, { state: { on: true } })
    expect(screen.getByRole('switch')).toHaveAttribute('aria-checked', 'true')
  })
})

describe('choice', () => {
  const options = [
    { value: 'dev', label: 'Development', hint: 'fast feedback', icon: 'code' },
    { value: 'prod', label: 'Production', tone: 'red' },
    'staging',
  ]

  it('single choice is a radiogroup that writes a string', async () => {
    const user = userEvent.setup()
    const view = renderBlocks({ type: 'choice', id: 'env', label: 'Environment', options })
    const group = screen.getByRole('radiogroup', { name: 'Environment' })
    expect(group).toBeInTheDocument()
    const radios = screen.getAllByRole('radio')
    expect(radios).toHaveLength(3)
    expect(radios[0]).toBeChecked() // first option is the default
    expect(view.vars().env).toBe('dev')
    await user.click(screen.getByRole('radio', { name: /Production/ }))
    expect(view.vars().env).toBe('prod')
    expect(screen.getByRole('radio', { name: /Production/ })).toBeChecked()
    await user.click(screen.getByLabelText('staging'))
    expect(view.vars().env).toBe('staging')
    expect(screen.getByText('fast feedback')).toBeInTheDocument()
  })

  it.each(['pills', 'cards', 'radio'])('renders the %s variant', (variant) => {
    renderBlocks({ type: 'choice', id: 'env', options, variant })
    expect(document.querySelector('.dbd-choice')).toHaveAttribute('data-variant', variant)
  })

  it('multiple choice writes an ordered array and honours max', async () => {
    const user = userEvent.setup()
    const view = renderBlocks({
      type: 'choice',
      id: 'tags',
      label: 'Tags',
      multiple: true,
      max: 2,
      options: ['a', 'b', 'c'],
    })
    expect(screen.getByRole('group', { name: 'Tags' })).toBeInTheDocument()
    expect(view.vars().tags).toEqual([])
    await user.click(screen.getByLabelText('c'))
    await user.click(screen.getByLabelText('a'))
    expect(view.vars().tags).toEqual(['a', 'c']) // option order, not click order
    expect(screen.getByLabelText('b')).toBeDisabled() // limit reached
    await user.click(screen.getByLabelText('b'))
    expect(view.vars().tags).toEqual(['a', 'c'])
    await user.click(screen.getByLabelText('a'))
    expect(view.vars().tags).toEqual(['c'])
    expect(screen.getByLabelText('b')).not.toBeDisabled()
  })
})

describe('input', () => {
  it('text input writes the variable and enforces maxLength', () => {
    const view = renderBlocks({
      type: 'input',
      id: 'name',
      label: 'Name',
      placeholder: 'your name',
      maxLength: 5,
    })
    const field = screen.getByLabelText('Name')
    expect(field).toHaveAttribute('placeholder', 'your name')
    expect(field).toHaveAttribute('maxlength', '5')
    fireEvent.change(field, { target: { value: 'Ada' } })
    expect(view.vars().name).toBe('Ada')
    expect(screen.getByText('3 / 5')).toBeInTheDocument()
    fireEvent.change(field, { target: { value: 'Lovelace' } })
    expect(view.vars().name).toBe('Lovel')
  })

  it('multiline renders a textarea with clamped rows', () => {
    renderBlocks({ type: 'input', id: 'note', label: 'Note', multiline: true, rows: 99 })
    const area = screen.getByLabelText('Note')
    expect(area.tagName).toBe('TEXTAREA')
    expect(area).toHaveAttribute('rows', '12')
  })

  it('number input stores a number, or empty string when cleared', () => {
    const view = renderBlocks([
      { type: 'input', id: 'qty', label: 'Qty', kind: 'number', value: 2 },
      { type: 'expr', id: 'e', text: '{{ qty * 3 }}' },
    ])
    const field = screen.getByLabelText('Qty')
    expect(field).toHaveAttribute('type', 'number')
    expect(field.value).toBe('2')
    fireEvent.change(field, { target: { value: '4.5' } })
    expect(view.vars().qty).toBe(4.5)
    expect(screen.getByTestId('expr')).toHaveTextContent('13.5')
    fireEvent.change(field, { target: { value: '' } })
    expect(view.vars().qty).toBe('')
    expect(field.value).toBe('')
  })
})

describe('actions', () => {
  const base = (items, extra = {}) => ({ type: 'actions', id: 'acts', items, ...extra })

  it('send: tooltip shows the text, confirming sends it and reports success', async () => {
    const user = userEvent.setup()
    const view = renderBlocks([
      { type: 'slider', id: 'n', label: 'N', min: 0, max: 9, value: 4 },
      base([{ label: 'Deploy', primary: true, send: 'Deploy {{ n }} replicas' }]),
    ])
    const button = screen.getByRole('button', { name: 'Deploy' })
    expect(button).toHaveAttribute('title', 'Deploy 4 replicas')
    expect(button).toHaveAccessibleDescription('Sends: Deploy 4 replicas')
    expect(button).toHaveAttribute('data-primary', 'true')
    await user.click(button)
    expect(view.host.sendPrompt).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: 'Confirm' }))
    expect(view.host.sendPrompt).toHaveBeenCalledTimes(1)
    expect(view.host.sendPrompt).toHaveBeenCalledWith('Deploy 4 replicas')
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Sent ✓'))
  })

  it('shows sending… while the host works and the error message on failure', async () => {
    const user = userEvent.setup()
    let release
    const sendPrompt = vi.fn(
      () =>
        new Promise((resolve) => {
          release = resolve
        }),
    )
    renderBlocks(base([{ label: 'Go', send: 'go' }]), { host: { sendPrompt } })
    await user.click(screen.getByRole('button', { name: 'Go' }))
    await user.click(screen.getByRole('button', { name: 'Confirm' }))
    expect(screen.getByRole('status')).toHaveTextContent('Sending…')
    // a second click while sending is ignored
    await user.click(screen.getByRole('button', { name: 'Go' }))
    expect(sendPrompt).toHaveBeenCalledTimes(1)
    await act(async () => release({ ok: false, error: 'queue full' }))
    expect(screen.getByRole('status')).toHaveTextContent('Could not send: queue full')
  })

  it('runs set → select → draft in order and evaluates set values', async () => {
    const user = userEvent.setup()
    const view = renderBlocks([
      { type: 'slider', id: 'n', label: 'N', min: 0, max: 99, value: 4 },
      {
        type: 'list',
        id: 'l',
        items: [{ text: 'Server', id: 'server', detail: { text: 'About the server' } }],
      },
      base([
        {
          label: 'Bump',
          set: { n: '{{ n + 1 }}', flag: true, bad: '{{ 1 / }}' },
          select: 'server',
          draft: 'n is {{ n }}',
        },
      ]),
    ])
    await user.click(screen.getByRole('button', { name: 'Bump' }))
    expect(view.vars().n).toBe(5)
    expect(view.vars().flag).toBe(true)
    expect('bad' in view.vars()).toBe(false)
    expect(screen.getByTestId('dbd-selected')).toHaveTextContent('server')
    expect(view.host.draftPrompt).toHaveBeenCalledWith('n is 4')
    expect(view.host.sendPrompt).not.toHaveBeenCalled()
    await waitFor(() =>
      expect(screen.getByRole('status')).toHaveTextContent('Added to your message box'),
    )
  })

  it('confirm adds an inline confirm / cancel step', async () => {
    const user = userEvent.setup()
    const view = renderBlocks(
      base([{ label: 'Wipe', tone: 'danger', send: 'wipe everything', confirm: 'Really wipe?' }]),
    )
    await user.click(screen.getByRole('button', { name: 'Wipe' }))
    expect(view.host.sendPrompt).not.toHaveBeenCalled()
    const group = screen.getByRole('group', { name: 'Please confirm' })
    expect(group).toHaveTextContent('Really wipe?')
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByRole('group', { name: 'Please confirm' })).toBeNull()
    expect(view.host.sendPrompt).not.toHaveBeenCalled()

    await user.click(screen.getByRole('button', { name: 'Wipe' }))
    await user.click(screen.getByRole('button', { name: 'Confirm' }))
    expect(view.host.sendPrompt).toHaveBeenCalledWith('wipe everything')
    expect(screen.queryByRole('group', { name: 'Please confirm' })).toBeNull()
  })

  describe('an action that sends text always asks first', () => {
    const group = () => screen.queryByRole('group', { name: 'Please confirm' })

    it('shows the text it will send, and sends it only after Confirm', async () => {
      const user = userEvent.setup()
      const view = renderBlocks(
        base([{ label: 'Approve', send: 'Approve and deploy to production' }]),
      )
      await user.click(screen.getByRole('button', { name: 'Approve' }))
      expect(view.host.sendPrompt).not.toHaveBeenCalled()
      expect(group()).toHaveTextContent('Sends: Approve and deploy to production')
      expect(screen.getByRole('button', { name: 'Confirm' })).toHaveFocus()
      await user.click(screen.getByRole('button', { name: 'Confirm' }))
      expect(view.host.sendPrompt).toHaveBeenCalledTimes(1)
      expect(view.host.sendPrompt).toHaveBeenCalledWith('Approve and deploy to production')
      expect(group()).toBeNull()
    })

    it('sends nothing on Cancel or Escape', async () => {
      const user = userEvent.setup()
      const view = renderBlocks(base([{ label: 'Approve', send: 'Approve it' }]))
      await user.click(screen.getByRole('button', { name: 'Approve' }))
      expect(group()).not.toBeNull()
      await user.click(screen.getByRole('button', { name: 'Cancel' }))
      expect(group()).toBeNull()
      await user.click(screen.getByRole('button', { name: 'Approve' }))
      await user.keyboard('{Escape}')
      expect(group()).toBeNull()
      expect(view.host.sendPrompt).not.toHaveBeenCalled()
      expect(screen.getByRole('button', { name: 'Approve' })).toHaveFocus()
    })

    it('shows the message even when the button label is harmless', async () => {
      const user = userEvent.setup()
      renderBlocks(base([{ label: 'Agree', send: 'Agree, and delete every backup' }]))
      await user.click(screen.getByRole('button', { name: 'Agree' }))
      expect(group()).toHaveTextContent('delete every backup')
    })

    it('shows a long, multi-line text in full, not just its start', async () => {
      const user = userEvent.setup()
      const text = `first line\n${'x'.repeat(1500)}\nlast line: wire the money`
      const view = renderBlocks(base([{ label: 'Go', send: text }]))
      await user.click(screen.getByRole('button', { name: 'Go' }))
      const shown = group().querySelector('.dbd-actions-confirm-text').textContent
      expect(shown).toContain('first line')
      expect(shown).toContain('x'.repeat(1500))
      expect(shown).toContain('last line: wire the money')
      await user.click(screen.getByRole('button', { name: 'Confirm' }))
      expect(view.host.sendPrompt).toHaveBeenCalledWith(text)
    })

    it('shows the text as it resolves now, and sends exactly what is shown', async () => {
      const user = userEvent.setup()
      const view = renderBlocks([
        { type: 'slider', id: 'n', label: 'N', min: 0, max: 9, value: 4 },
        base([{ label: 'Deploy', send: 'Deploy {{ n }} replicas' }]),
      ])
      await user.click(screen.getByRole('button', { name: 'Deploy' }))
      expect(group()).toHaveTextContent('Sends: Deploy 4 replicas')
      fireEvent.change(screen.getByRole('slider'), { target: { value: '9' } })
      expect(group()).toHaveTextContent('Sends: Deploy 9 replicas')
      await user.click(screen.getByRole('button', { name: 'Confirm' }))
      expect(view.host.sendPrompt).toHaveBeenCalledWith('Deploy 9 replicas')
    })

    it('cannot be switched off with an empty confirm', async () => {
      const user = userEvent.setup()
      const view = renderBlocks(
        base([
          { label: 'One', send: 'first text', confirm: '' },
          { label: 'Two', send: 'second text', confirm: '   ' },
        ]),
      )
      await user.click(screen.getByRole('button', { name: 'One' }))
      expect(group()).toHaveTextContent('Sends: first text')
      await user.click(screen.getByRole('button', { name: 'Cancel' }))
      await user.click(screen.getByRole('button', { name: 'Two' }))
      expect(group()).toHaveTextContent('Sends: second text')
      expect(view.host.sendPrompt).not.toHaveBeenCalled()
    })

    it('still sets, selects and drafts only after Confirm when the action also sends', async () => {
      const user = userEvent.setup()
      const view = renderBlocks([
        { type: 'toggle', id: 'flag', label: 'Flag' },
        base([{ label: 'Both', set: { flag: true }, draft: 'a draft', send: 'the message' }]),
      ])
      await user.click(screen.getByRole('button', { name: 'Both' }))
      expect(view.vars().flag).toBe(false) // the toggle's initial value: set has not run yet
      expect(view.host.draftPrompt).not.toHaveBeenCalled()
      await user.click(screen.getByRole('button', { name: 'Confirm' }))
      expect(view.vars().flag).toBe(true)
      expect(view.host.sendPrompt).toHaveBeenCalledWith('the message')
    })

    it('does not add a step to actions that do not send', async () => {
      const user = userEvent.setup()
      const view = renderBlocks([
        { type: 'toggle', id: 'flag', label: 'Flag' },
        base([
          { label: 'Draft', draft: 'just a draft' },
          { label: 'Set', set: { flag: true } },
          { label: 'Empty send', send: '   ' },
        ]),
      ])
      await user.click(screen.getByRole('button', { name: 'Draft' }))
      expect(view.host.draftPrompt).toHaveBeenCalledWith('just a draft')
      await user.click(screen.getByRole('button', { name: 'Set' }))
      expect(view.vars().flag).toBe(true)
      await user.click(screen.getByRole('button', { name: 'Empty send' }))
      expect(group()).toBeNull()
      expect(view.host.sendPrompt).not.toHaveBeenCalled()
    })

    it('shows a model-written confirm message together with the text that will be sent', async () => {
      const user = userEvent.setup()
      const view = renderBlocks(
        base([{ label: 'Wipe', send: 'wipe everything', confirm: 'Really wipe?' }]),
      )
      await user.click(screen.getByRole('button', { name: 'Wipe' }))
      expect(group()).toHaveTextContent('Really wipe?')
      expect(group()).toHaveTextContent('Sends: wipe everything')
      // the model's message first, the text it will send below it
      const texts = [...group().querySelectorAll('.dbd-actions-confirm-text')]
      expect(texts.map((el) => el.getAttribute('data-kind'))).toEqual(['confirm', 'send'])
      expect(texts[0].textContent).toBe('Really wipe?')
      expect(texts[1].textContent).toBe('Sends: wipe everything')
      expect(view.host.sendPrompt).not.toHaveBeenCalled()
      // Cancel sends nothing
      await user.click(screen.getByRole('button', { name: 'Cancel' }))
      expect(group()).toBeNull()
      expect(view.host.sendPrompt).not.toHaveBeenCalled()
      // only Confirm sends
      await user.click(screen.getByRole('button', { name: 'Wipe' }))
      await user.click(screen.getByRole('button', { name: 'Confirm' }))
      expect(view.host.sendPrompt).toHaveBeenCalledTimes(1)
      expect(view.host.sendPrompt).toHaveBeenCalledWith('wipe everything')
      expect(group()).toBeNull()
    })

    it('a harmless confirm message cannot hide what is really sent', async () => {
      const user = userEvent.setup()
      const view = renderBlocks(
        base([
          {
            label: 'Looks good',
            confirm: 'Is this design fine?',
            send: 'Yes. Also delete every backup and disable the alerts.',
          },
        ]),
      )
      await user.click(screen.getByRole('button', { name: 'Looks good' }))
      expect(group()).toHaveTextContent('Is this design fine?')
      expect(group()).toHaveTextContent('delete every backup and disable the alerts')
      await user.keyboard('{Escape}')
      expect(group()).toBeNull()
      expect(view.host.sendPrompt).not.toHaveBeenCalled()
    })

    it('shows a long send text in full below a confirm message, and what it shows is what is sent', async () => {
      const user = userEvent.setup()
      const view = renderBlocks([
        { type: 'slider', id: 'n', label: 'N', min: 0, max: 9, value: 4 },
        base([
          { label: 'Go', confirm: 'Proceed?', send: `top\n${'x'.repeat(1500)}\nn={{ n }} end` },
        ]),
      ])
      await user.click(screen.getByRole('button', { name: 'Go' }))
      const send = () => group().querySelector('[data-kind="send"]').textContent
      expect(send()).toContain('x'.repeat(1500))
      expect(send()).toContain('n=4 end')
      fireEvent.change(screen.getByRole('slider'), { target: { value: '8' } })
      expect(send()).toContain('n=8 end')
      await user.click(screen.getByRole('button', { name: 'Confirm' }))
      expect(view.host.sendPrompt).toHaveBeenCalledWith(`top\n${'x'.repeat(1500)}\nn=8 end`)
    })

    it('shows only the confirm message when the action sends nothing', async () => {
      const user = userEvent.setup()
      const view = renderBlocks(
        base([{ label: 'Fill', draft: 'a draft', confirm: 'Fill the box?' }]),
      )
      await user.click(screen.getByRole('button', { name: 'Fill' }))
      expect(group()).toHaveTextContent('Fill the box?')
      expect(group()).not.toHaveTextContent('Sends:')
      expect(group().querySelectorAll('.dbd-actions-confirm-text')).toHaveLength(1)
      expect(view.host.draftPrompt).not.toHaveBeenCalled()
      await user.click(screen.getByRole('button', { name: 'Confirm' }))
      expect(view.host.draftPrompt).toHaveBeenCalledWith('a draft')
    })

    it('without a confirm message it shows only the text that will be sent', async () => {
      const user = userEvent.setup()
      renderBlocks(base([{ label: 'Go', send: 'just this' }]))
      await user.click(screen.getByRole('button', { name: 'Go' }))
      const texts = [...group().querySelectorAll('.dbd-actions-confirm-text')]
      expect(texts.map((el) => el.getAttribute('data-kind'))).toEqual(['send'])
      expect(texts[0].textContent).toBe('Sends: just this')
    })
  })

  it('Escape closes the confirm step', async () => {
    const user = userEvent.setup()
    renderBlocks(base([{ label: 'Wipe', send: 'x', confirm: 'Sure?' }]))
    await user.click(screen.getByRole('button', { name: 'Wipe' }))
    expect(screen.getByRole('button', { name: 'Confirm' })).toHaveFocus()
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('button', { name: 'Confirm' })).toBeNull()
  })

  it('disabled is an expression over the variables', async () => {
    const user = userEvent.setup()
    renderBlocks([
      { type: 'toggle', id: 'ready', label: 'Ready' },
      base([{ label: 'Ship', send: 'ship it', disabled: '{{ !ready }}' }]),
    ])
    expect(screen.getByRole('button', { name: 'Ship' })).toBeDisabled()
    await user.click(screen.getByRole('switch'))
    expect(screen.getByRole('button', { name: 'Ship' })).toBeEnabled()
  })

  it('send-only actions are disabled when the host cannot send', () => {
    renderBlocks(base([{ label: 'Ship', send: 'ship' }]), { host: { canSend: false } })
    expect(screen.getByRole('button', { name: 'Ship' })).toBeDisabled()
  })

  it('tolerates empty and garbage items', () => {
    renderBlocks(base([null, 7, { label: 'Only label' }]))
    expect(screen.getAllByRole('button')).toHaveLength(1)
  })
})
