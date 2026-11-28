// @vitest-environment jsdom
// Production-bundle smoke test for the extras blocks. Vitest compiles JSX with the automatic
// runtime; the shipped bundle uses esbuild's classic factory (`h`/`Fragment` injected at module
// scope), so a local variable named `h` or `Fragment` inside a component only breaks there.
// This builds the blocks with the production options and renders every variant through them.
import { execFileSync } from 'node:child_process'
import { join } from 'node:path'
import * as React from 'react'
import { describe, it, expect, vi, beforeAll } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { makeBoard, makeHost } from './helpers/extras-render.jsx'

const ROOT = join(import.meta.dirname, '..', '..')
let bundle

beforeAll(() => {
  const code = execFileSync(
    process.execPath,
    [
      join(ROOT, 'test', 'client', 'helpers', 'build-bundle.mjs'),
      'test/client/helpers/extras-bundle-entry.js',
    ],
    { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, cwd: ROOT },
  )
  const module = { exports: {} }
  new Function('module', 'exports', 'require', code)(module, module.exports, (id) => {
    if (id === 'react') return React
    throw new Error(`the bundle must only require react, got ${id}`)
  })
  bundle = module.exports
}, 60_000)

const nodes = [
  {
    id: 'a',
    label: 'API',
    sub: 'FastAPI',
    icon: 'api',
    tone: 'blue',
    badge: 'v2',
    status: 'ok',
    detail: { text: 'x' },
  },
  { id: 'b', label: 'Queue', shape: 'pill', status: 'running', pulse: true },
  { id: 'c', label: 'Store', shape: 'db', highlight: true },
  { id: 'd', label: 'Gate', shape: 'diamond', icon: '🔥' },
  { id: 'e', label: 'Hub', shape: 'circle' },
  { id: 'f', label: 'Soft', shape: 'round' },
]
const edges = [
  { from: 'a', to: 'b', label: 'enqueue', animated: true },
  { from: 'b', to: 'c', style: 'dashed', arrow: 'both' },
  { from: 'c', to: 'a', style: 'dotted', tone: 'red' },
  { from: 'd', to: 'd', label: 'retry' },
  { from: 'e', to: 'f', arrow: 'none' },
]

const BLOCKS = [
  [
    'slider',
    {
      type: 'slider',
      id: 's',
      label: 'S',
      min: 0,
      max: 10,
      value: 3,
      marks: [0, 5, 10],
      hint: 'h',
    },
  ],
  ['toggle', { type: 'toggle', id: 't', label: 'T', hint: 'x' }],
  [
    'choice pills',
    {
      type: 'choice',
      id: 'c1',
      label: 'C',
      options: ['a', { value: 'b', label: 'B', hint: 'hint', icon: 'bolt' }],
    },
  ],
  ['choice cards', { type: 'choice', id: 'c2', variant: 'cards', options: ['a', 'b'] }],
  ['choice radio', { type: 'choice', id: 'c3', variant: 'radio', options: ['a', 'b'] }],
  ['choice multiple', { type: 'choice', id: 'c4', multiple: true, max: 1, options: ['a', 'b'] }],
  ['input text', { type: 'input', id: 'i1', label: 'I', maxLength: 5, hint: 'hint' }],
  ['input multiline', { type: 'input', id: 'i2', label: 'M', multiline: true }],
  ['input number', { type: 'input', id: 'i3', label: 'N', kind: 'number', value: 4 }],
  [
    'actions',
    {
      type: 'actions',
      id: 'x',
      items: [
        { label: 'Go', icon: 'bolt', primary: true, send: 'go', confirm: 'sure?' },
        { label: 'Hint', draft: 'd', hint: 'tip' },
      ],
    },
  ],
  [
    'stats',
    {
      type: 'stats',
      items: [
        { label: 'L', value: 1, unit: 'ms', delta: '+2', icon: 'bolt', spark: [1, 3, 2, 5] },
        { label: 'M', value: '—', tone: 'amber', hint: 'h' },
      ],
    },
  ],
  ['progress bar', { type: 'progress', label: 'P', value: 30, animated: true, hint: 'x' }],
  ['progress ring', { type: 'progress', label: 'R', value: 30, variant: 'ring', hint: 'x' }],
  [
    'progress segments',
    { type: 'progress', label: 'S', value: 30, variant: 'segments', segments: 8 },
  ],
  [
    'steps horizontal',
    {
      type: 'steps',
      id: 'st',
      current: 1,
      items: [
        { title: 'A', id: 'sa', detail: { text: 'x' } },
        { title: 'B', text: 't', badge: 'b', icon: 'bolt' },
        { title: 'C', status: 'error' },
      ],
    },
  ],
  [
    'steps vertical',
    { type: 'steps', orientation: 'vertical', current: 0, items: [{ title: 'A' }, { title: 'B' }] },
  ],
  ['player', { type: 'player', id: 'p', max: 4, autoplay: false }],
  ...['bar', 'hbar', 'line', 'area', 'pie', 'donut'].map((kind) => [
    `chart ${kind}`,
    {
      type: 'chart',
      kind,
      title: 'T',
      unit: 'ms',
      labels: ['a', 'b', 'c'],
      smooth: true,
      series: [
        { name: 'x', data: [1, 3, 2] },
        { name: 'y', data: [2, 1, 4], tone: 'green' },
      ],
    },
  ]),
  ['diagram', { type: 'diagram', id: 'dg', direction: 'LR', nodes, edges }],
  ['diagram TB', { type: 'diagram', direction: 'TB', nodes, edges }],
  ['diagram empty', { type: 'diagram', nodes: [], edges: [] }],
]

const COMPONENT = {
  slider: 'SliderBlock',
  toggle: 'ToggleBlock',
  choice: 'ChoiceBlock',
  input: 'InputBlock',
  actions: 'ActionsBlock',
  stats: 'StatsBlock',
  progress: 'ProgressBlock',
  steps: 'StepsBlock',
  player: 'PlayerBlock',
  chart: 'ChartBlock',
  diagram: 'DiagramBlock',
}

describe('production bundle (classic JSX factory)', () => {
  it('only requires react and exports every block', () => {
    for (const name of Object.values(COMPONENT)) expect(typeof bundle[name]).toBe('function')
    expect(typeof bundle.BoardProvider).toBe('function')
  })

  it.each(BLOCKS)('renders %s without crashing', (_label, block) => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const Block = bundle[COMPONENT[block.type]]
    const board = makeBoard([block, { type: 'list', id: 'l', items: [] }])
    const { container } = render(
      <bundle.BoardProvider board={board} host={makeHost()} variant="live">
        <div className="dbd-root" data-motion="on">
          <Block block={block} />
        </div>
      </bundle.BoardProvider>,
    )
    expect(container.querySelector('.dbd-root').children.length).toBeGreaterThan(0)
  })

  it('interactive paths work in the bundle too (confirm step, hover, selection)', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const blocks = [
      BLOCKS.find(([label]) => label === 'actions')[1],
      BLOCKS.find(([label]) => label === 'diagram')[1],
    ]
    const board = makeBoard(blocks)
    render(
      <bundle.BoardProvider board={board} host={makeHost()} variant="live">
        <div className="dbd-root" data-motion="on">
          <bundle.ActionsBlock block={blocks[0]} />
          <bundle.DiagramBlock block={blocks[1]} />
        </div>
      </bundle.BoardProvider>,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Go' }))
    expect(screen.getByRole('group', { name: 'Please confirm' })).toBeTruthy()
    fireEvent.mouseEnter(document.querySelector('g.dbd-dg-node[data-dbd-id="a"]'))
    expect(document.querySelectorAll('[data-dim="true"]').length).toBeGreaterThan(0)
    fireEvent.click(document.querySelector('g.dbd-dg-node[data-dbd-id="a"]'))
    expect(
      document.querySelector('g.dbd-dg-node[data-dbd-id="a"]').getAttribute('aria-pressed'),
    ).toBe('true')
  })
})
