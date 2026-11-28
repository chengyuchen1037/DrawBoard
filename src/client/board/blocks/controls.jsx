// Interactive controls: slider, toggle, choice, input (each writes the variable named by its
// `id`) and the actions block (buttons that set variables, select, draft or send).
// Every value lives in the provider's variable store; nothing here keeps state of its own
// except purely visual state (number-input text, confirm step, send feedback).
import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { useBoard } from '../context.js'
import { Icon } from '../icons.jsx'
import { RichText } from '../rich-text.jsx'
import { tr } from '../strings-extras.js'

const isObj = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)

/** A finite number from a number or numeric string, else `fallback`. */
function toNum(value, fallback) {
  const n =
    typeof value === 'number'
      ? value
      : typeof value === 'string' && value.trim() !== ''
        ? Number(value)
        : NaN
  return Number.isFinite(n) ? n : fallback
}

const clamp = (value, lo, hi) => Math.min(hi, Math.max(lo, value))

/** Trim float noise: 0.1 + 0.2 → "0.3" (up to 6 decimals, never an exponent for sane values). */
export function trimNumber(value) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return '—'
  const text = String(Number(value.toFixed(6)))
  return text.includes('e') ? value.toFixed(2) : text
}

/**
 * The live readout of a slider.
 *   number  → the value, float noise trimmed
 *   percent → the value is already a percentage (0–100), except on a 0…1 scale (×100)
 *   fixed1 / fixed2 → fixed decimals
 * @param {number} value
 * @param {string} [format]
 * @param {number} [min]
 * @param {number} [max]
 * @returns {string}
 */
export function formatSliderValue(value, format, min = 0, max = 100) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return '—'
  switch (format) {
    case 'percent': {
      const fractional = min >= 0 && max > 0 && max <= 1
      return `${trimNumber(fractional ? value * 100 : value)}%`
    }
    case 'fixed1':
      return value.toFixed(1)
    case 'fixed2':
      return value.toFixed(2)
    default:
      return trimNumber(value)
  }
}

// ---------------------------------------------------------------------------------------------
// Shared pieces
// ---------------------------------------------------------------------------------------------

function ControlHead({ labelId, htmlFor, label, children }) {
  if (!label && !children) return null
  return (
    <div className="dbd-ctl-head">
      {label ? (
        htmlFor ? (
          <label className="dbd-ctl-label" id={labelId} htmlFor={htmlFor}>
            {label}
          </label>
        ) : (
          <span className="dbd-ctl-label" id={labelId}>
            {label}
          </span>
        )
      ) : null}
      {children}
    </div>
  )
}

function ControlHint({ id, text }) {
  if (!text) return null
  return (
    <div className="dbd-ctl-hint" id={id}>
      <RichText text={text} inline />
    </div>
  )
}

// ---------------------------------------------------------------------------------------------
// slider
// ---------------------------------------------------------------------------------------------

/** Number slider: native range input, live readout, optional marks. */
export function SliderBlock({ block }) {
  const b = useBoard()
  const uid = useId()
  const min = toNum(block.min, 0)
  let max = toNum(block.max, 100)
  if (!(max > min)) max = min + 1
  const step = toNum(block.step, 1) > 0 ? toNum(block.step, 1) : 1
  const value = clamp(toNum(b.vars[block.id], min), min, max)
  const unit = b.text(block.unit)
  const shown = formatSliderValue(value, block.format, min, max)
  const readout = unit ? `${shown} ${unit}` : shown
  const label = b.text(block.label)
  const hint = b.text(block.hint)
  const span = max - min
  const marks = (Array.isArray(block.marks) ? block.marks : [])
    .map((mark) => toNum(mark, NaN))
    .filter((mark) => Number.isFinite(mark) && mark >= min && mark <= max)
    .slice(0, 20)

  const onChange = (event) => {
    const next = Number(event.target.value)
    if (Number.isFinite(next)) b.setVar(block.id, next)
  }

  return (
    <div className="dbd-ctl dbd-slider" data-ctl="slider">
      <ControlHead labelId={`${uid}-l`} htmlFor={`${uid}-i`} label={label}>
        <span className="dbd-slider-readout" aria-hidden="true">
          {readout}
        </span>
      </ControlHead>
      <input
        id={`${uid}-i`}
        className="dbd-slider-input"
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={onChange}
        aria-label={label ? undefined : block.id}
        aria-valuetext={readout}
        aria-describedby={hint ? `${uid}-h` : undefined}
        style={{ '--p': (value - min) / span }}
      />
      {marks.length > 0 ? (
        <div className="dbd-slider-marks" aria-hidden="true">
          {marks.map((mark) => (
            <span key={mark} className="dbd-slider-mark" style={{ '--p': (mark - min) / span }}>
              {trimNumber(mark)}
            </span>
          ))}
        </div>
      ) : null}
      <ControlHint id={`${uid}-h`} text={hint} />
    </div>
  )
}

// ---------------------------------------------------------------------------------------------
// toggle
// ---------------------------------------------------------------------------------------------

/** On/off switch (`role="switch"`). */
export function ToggleBlock({ block }) {
  const b = useBoard()
  const uid = useId()
  const stored = b.vars[block.id]
  const on = stored === true || stored === 'true'
  const label = b.text(block.label) || block.id
  const hint = b.text(block.hint)
  return (
    <div className="dbd-ctl dbd-toggle" data-ctl="toggle" data-on={on ? 'true' : 'false'}>
      <button
        type="button"
        role="switch"
        className="dbd-toggle-btn"
        aria-checked={on}
        aria-labelledby={`${uid}-l`}
        aria-describedby={hint ? `${uid}-h` : undefined}
        onClick={() => b.setVar(block.id, !on)}
      >
        <span className="dbd-toggle-track" aria-hidden="true">
          <span className="dbd-toggle-thumb" />
        </span>
        <span className="dbd-toggle-text">
          <span className="dbd-ctl-label" id={`${uid}-l`}>
            {label}
          </span>
          <ControlHint id={`${uid}-h`} text={hint} />
        </span>
        <span className="dbd-toggle-state" aria-hidden="true">
          {tr(b, on ? 'toggle.on' : 'toggle.off')}
        </span>
      </button>
    </div>
  )
}

// ---------------------------------------------------------------------------------------------
// choice
// ---------------------------------------------------------------------------------------------

/** Normalize options (strings or objects) into `{ value, label, hint, icon, tone }[]`. */
export function choiceOptions(options) {
  if (!Array.isArray(options)) return []
  const out = []
  for (const option of options) {
    if (isObj(option)) {
      const value = option.value ?? option.label
      if (value === undefined || value === null) continue
      out.push({
        value: String(value),
        label: option.label === undefined || option.label === null ? String(value) : option.label,
        hint: option.hint,
        icon: option.icon,
        tone: option.tone,
      })
    } else if (typeof option === 'string' || typeof option === 'number') {
      out.push({ value: String(option), label: String(option) })
    }
  }
  return out
}

/** Single choice (radio semantics) or multiple choice (checkboxes, optional `max`). */
export function ChoiceBlock({ block }) {
  const b = useBoard()
  const uid = useId()
  const options = choiceOptions(block.options)
  const multiple = block.multiple === true
  const variant = block.variant === 'cards' || block.variant === 'radio' ? block.variant : 'pills'
  const stored = b.vars[block.id]
  const picked = multiple
    ? (Array.isArray(stored) ? stored : stored === undefined || stored === '' ? [] : [stored]).map(
        String,
      )
    : [stored === undefined || stored === null || Array.isArray(stored) ? '' : String(stored)]
  const max = multiple ? toNum(block.max, Infinity) : Infinity
  const atLimit = multiple && Number.isFinite(max) && picked.length >= max
  const label = b.text(block.label)
  const hint = b.text(block.hint)

  const choose = (value, checked) => {
    if (!multiple) {
      b.setVar(block.id, value)
    } else if (checked) {
      if (picked.includes(value) || picked.length >= max) return
      // keep the options' own order so the stored array is stable
      b.setVar(
        block.id,
        options.map((option) => option.value).filter((v) => v === value || picked.includes(v)),
      )
    } else {
      b.setVar(
        block.id,
        picked.filter((v) => v !== value),
      )
    }
  }

  return (
    <div
      className="dbd-ctl dbd-choice"
      data-ctl="choice"
      data-variant={variant}
      data-multiple={multiple ? 'true' : 'false'}
    >
      <ControlHead labelId={`${uid}-l`} label={label}>
        {multiple && Number.isFinite(max) ? (
          <span className="dbd-choice-max" data-full={atLimit ? 'true' : 'false'}>
            {atLimit ? tr(b, 'choice.limit', { max }) : tr(b, 'choice.max', { max })}
          </span>
        ) : null}
      </ControlHead>
      <div
        className="dbd-choice-options"
        role={multiple ? 'group' : 'radiogroup'}
        aria-labelledby={label ? `${uid}-l` : undefined}
        aria-label={label ? undefined : block.id}
        aria-describedby={hint ? `${uid}-h` : undefined}
      >
        {options.map((option, index) => {
          const checked = picked.includes(option.value)
          const disabled = multiple && atLimit && !checked
          const optionLabel = b.text(option.label)
          const optionHint = b.text(option.hint)
          const tone = option.tone ? b.tone(option.tone) : undefined
          return (
            <label
              key={`${option.value}:${index}`}
              className="dbd-choice-opt"
              data-checked={checked ? 'true' : 'false'}
              data-disabled={disabled ? 'true' : 'false'}
              data-tone={tone}
            >
              <input
                className="dbd-choice-input"
                type={multiple ? 'checkbox' : 'radio'}
                name={`${uid}-g`}
                value={option.value}
                checked={checked}
                disabled={disabled}
                onChange={(event) => choose(option.value, event.target.checked)}
              />
              <span className="dbd-choice-face">
                <span className="dbd-choice-mark" aria-hidden="true" />
                {option.icon ? <Icon name={option.icon} size={16} /> : null}
                <span className="dbd-choice-text">
                  <span className="dbd-choice-label">{optionLabel}</span>
                  {optionHint ? <span className="dbd-choice-hint">{optionHint}</span> : null}
                </span>
              </span>
            </label>
          )
        })}
      </div>
      <ControlHint id={`${uid}-h`} text={hint} />
    </div>
  )
}

// ---------------------------------------------------------------------------------------------
// input
// ---------------------------------------------------------------------------------------------

/** Text / number input (multiline → textarea). Number inputs store a number, or '' when empty. */
export function InputBlock({ block }) {
  const b = useBoard()
  const uid = useId()
  const isNumber = block.kind === 'number'
  const stored = b.vars[block.id]
  const label = b.text(block.label)
  const hint = b.text(block.hint)
  const placeholder = b.text(block.placeholder)
  const maxLength = Number.isInteger(block.maxLength) && block.maxLength > 0 ? block.maxLength : 0
  const rows = Number.isInteger(block.rows) ? clamp(block.rows, 2, 12) : 3

  // A number input keeps its own text so half-typed values ("1.", "-") survive re-renders.
  const external = isNumber
    ? typeof stored === 'number' && Number.isFinite(stored)
      ? stored
      : ''
    : stored === undefined || stored === null
      ? ''
      : String(stored)
  const [text, setText] = useState(String(external))
  useEffect(() => {
    if (!isNumber) return
    setText((previous) => {
      const parsed = previous.trim() === '' ? '' : Number(previous)
      if (parsed === external || (external === '' && Number.isNaN(parsed))) return previous
      return String(external)
    })
  }, [external, isNumber])

  const onChange = (event) => {
    const next = event.target.value
    if (isNumber) {
      setText(next)
      if (next.trim() === '') b.setVar(block.id, '')
      else {
        const n = Number(next)
        if (Number.isFinite(n)) b.setVar(block.id, n)
      }
      return
    }
    b.setVar(block.id, maxLength ? next.slice(0, maxLength) : next)
  }

  const invalid = isNumber && text.trim() !== '' && !Number.isFinite(Number(text))
  const common = {
    id: `${uid}-i`,
    className: 'dbd-input-field',
    placeholder: placeholder || undefined,
    onChange,
    'aria-label': label ? undefined : block.id,
    'aria-invalid': invalid ? true : undefined,
    'aria-describedby': hint ? `${uid}-h` : undefined,
  }
  const length = isNumber ? 0 : String(external).length

  return (
    <div className="dbd-ctl dbd-input" data-ctl="input" data-kind={isNumber ? 'number' : 'text'}>
      <ControlHead labelId={`${uid}-l`} htmlFor={`${uid}-i`} label={label}>
        {maxLength && !isNumber ? (
          <span className="dbd-input-counter" data-full={length >= maxLength ? 'true' : 'false'}>
            {tr(b, 'input.counter', { n: length, max: maxLength })}
          </span>
        ) : null}
      </ControlHead>
      {block.multiline === true && !isNumber ? (
        <textarea {...common} rows={rows} maxLength={maxLength || undefined} value={external} />
      ) : isNumber ? (
        <input {...common} type="number" step="any" inputMode="decimal" value={text} />
      ) : (
        <input {...common} type="text" maxLength={maxLength || undefined} value={external} />
      )}
      <ControlHint id={`${uid}-h`} text={hint} />
    </div>
  )
}

// ---------------------------------------------------------------------------------------------
// actions
// ---------------------------------------------------------------------------------------------

const NOTE_RESET_MS = 2500
const NOTE_ERROR_MS = 6000
const ACTION_TONES = { primary: 'brand', neutral: 'neutral', danger: 'red', success: 'green' }

/**
 * What clicking an action does. Every expression (send/draft text, `set` values, `select`) is
 * evaluated against the variables at click time, so the text a button advertises in its tooltip
 * is exactly the text it sends.
 */
function resolveAction(b, action) {
  const send = action.send === undefined ? '' : b.text(action.send).trim()
  const draft = action.draft === undefined ? '' : b.text(action.draft).trim()
  const select = typeof action.select === 'string' ? b.text(action.select).trim() : ''
  const patch = {}
  if (isObj(action.set)) {
    for (const key of Object.keys(action.set)) {
      const next = b.value(action.set[key])
      if (next !== undefined) patch[key] = next
    }
  }
  return { send, draft, select, patch }
}

/**
 * What the confirmation step shows before an action runs, or null when the action runs at once:
 * `own` is the model's `confirm` message and `send` the exact text that is about to be sent. An
 * action that sends text always asks first and always shows that text; a `confirm` message is shown
 * above it, never instead of it, so a harmless sentence cannot cover the real message. An empty
 * `confirm` does not count, so a model cannot switch the step off.
 */
function confirmation(b, action) {
  const own = action.confirm === undefined ? '' : b.text(action.confirm).trim()
  const { send } = resolveAction(b, action)
  return own || send ? { own, send } : null
}

/** Buttons that talk back: set → select → draft/send, with an inline confirmation before a send. */
export function ActionsBlock({ block }) {
  const b = useBoard()
  const uid = useId()
  const items = (Array.isArray(block.items) ? block.items : []).filter(isObj)
  const [pending, setPending] = useState(-1)
  const [note, setNote] = useState(null) // { index, status: 'sending'|'sent'|'drafted'|'error', message }
  const mounted = useRef(true)
  const timer = useRef(0)
  const buttons = useRef([])
  const confirmButton = useRef(null)
  const returnFocus = useRef(-1)

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
      clearTimeout(timer.current)
    }
  }, [])

  // Focus moves into the confirm step; closing it hands focus back to the button.
  useEffect(() => {
    if (pending >= 0) confirmButton.current?.focus?.()
  }, [pending])

  const flash = useCallback((next, ms) => {
    clearTimeout(timer.current)
    setNote(next)
    if (ms) {
      timer.current = setTimeout(() => {
        if (mounted.current) setNote(null)
      }, ms)
    }
  }, [])

  const errorMessage = (error) => {
    if (error === 'unavailable') return tr(b, 'actions.unavailable')
    if (error === 'busy') return tr(b, 'actions.busy')
    return tr(b, 'actions.error', {
      error: error && error !== 'failed' ? error : tr(b, 'actions.failed'),
    })
  }

  const run = async (index) => {
    const action = items[index]
    if (!action) return
    const { send, draft, select, patch } = resolveAction(b, action)
    if (Object.keys(patch).length > 0) b.setVars(patch)
    if (select) b.select(select)
    if (send) {
      flash({ index, status: 'sending' })
      const result = await b.send(send)
      if (!mounted.current) return
      if (result && result.ok) flash({ index, status: 'sent' }, NOTE_RESET_MS)
      else flash({ index, status: 'error', message: errorMessage(result?.error) }, NOTE_ERROR_MS)
    } else if (draft) {
      if (b.canDraft) {
        b.draft(draft)
        flash({ index, status: 'drafted' }, NOTE_RESET_MS)
      } else {
        flash({ index, status: 'error', message: errorMessage('unavailable') }, NOTE_ERROR_MS)
      }
    }
  }

  const sending = b.sendState?.status === 'sending' || note?.status === 'sending'

  const onClick = (index) => {
    const action = items[index]
    if (!action) return
    if (action.send !== undefined && sending) return
    if (confirmation(b, action)) {
      returnFocus.current = index
      setPending(index)
      return
    }
    run(index)
  }

  const closeConfirm = () => {
    const index = returnFocus.current
    setPending(-1)
    if (index >= 0) setTimeout(() => buttons.current[index]?.focus?.(), 0)
  }

  const pendingAction = pending >= 0 ? items[pending] : null
  // Resolved on every render, like run(): what the step shows is what Confirm sends.
  const pendingConfirm = pendingAction ? confirmation(b, pendingAction) : null

  return (
    <div className="dbd-actions" data-align={block.align || 'start'} data-ctl="actions">
      <div className="dbd-actions-row" role="group" aria-label={tr(b, 'actions.group')}>
        {items.map((action, index) => {
          const { send, draft } = resolveAction(b, action)
          const label = b.text(action.label)
          const hint = b.text(action.hint)
          const byExpression = action.disabled !== undefined && b.bool(action.disabled, false)
          const sendOnly = Boolean(send) && !draft && !action.select && !isObj(action.set)
          const unavailable = sendOnly && !b.canSend
          const busy = Boolean(send) && sending
          const tone =
            action.tone === undefined ? (action.primary ? 'primary' : 'neutral') : action.tone
          const tooltip = send || draft || hint || undefined
          const describedBy = send || draft || hint ? `${uid}-d${index}` : undefined
          return (
            <span key={index} className="dbd-actions-item">
              <button
                type="button"
                ref={(el) => {
                  buttons.current[index] = el
                }}
                className="dbd-actions-btn"
                data-tone={ACTION_TONES[tone] || 'neutral'}
                data-primary={action.primary === true ? 'true' : 'false'}
                data-busy={busy ? 'true' : undefined}
                disabled={byExpression || unavailable}
                aria-disabled={busy ? true : undefined}
                title={unavailable ? tr(b, 'actions.unavailable') : tooltip}
                aria-describedby={describedBy}
                onClick={() => onClick(index)}
              >
                {action.icon ? <Icon name={action.icon} size={15} /> : null}
                <span className="dbd-actions-label">{label}</span>
              </button>
              {describedBy ? (
                <span id={describedBy} className="dbd-sr">
                  {send
                    ? tr(b, 'actions.sends', { text: send })
                    : draft
                      ? tr(b, 'actions.drafts', { text: draft })
                      : hint}
                </span>
              ) : null}
            </span>
          )
        })}
      </div>
      {pendingAction && pendingConfirm ? (
        <div
          className="dbd-actions-confirm"
          role="group"
          aria-label={tr(b, 'actions.confirmTitle')}
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              event.stopPropagation()
              closeConfirm()
            }
          }}
        >
          {pendingConfirm.own ? (
            <span className="dbd-actions-confirm-text" data-kind="confirm">
              {pendingConfirm.own}
            </span>
          ) : null}
          {pendingConfirm.send ? (
            <span className="dbd-actions-confirm-text" data-kind="send">
              {tr(b, 'actions.sends', { text: pendingConfirm.send })}
            </span>
          ) : null}
          <button
            type="button"
            ref={confirmButton}
            className="dbd-actions-btn"
            data-primary="true"
            data-tone={ACTION_TONES[pendingAction.tone] || 'brand'}
            onClick={() => {
              const index = pending
              closeConfirm()
              run(index)
            }}
          >
            {tr(b, 'actions.confirm')}
          </button>
          <button
            type="button"
            className="dbd-actions-btn"
            data-tone="neutral"
            data-primary="false"
            onClick={closeConfirm}
          >
            {tr(b, 'actions.cancel')}
          </button>
        </div>
      ) : null}
      <div
        className="dbd-actions-status"
        role="status"
        aria-live="polite"
        data-status={note ? note.status : 'idle'}
      >
        {note
          ? note.status === 'sending'
            ? tr(b, 'actions.sending')
            : note.status === 'sent'
              ? tr(b, 'actions.sent')
              : note.status === 'drafted'
                ? tr(b, 'actions.drafted')
                : note.message
          : ''}
      </div>
    </div>
  )
}
