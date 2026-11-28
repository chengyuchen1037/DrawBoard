// JSDoc typedefs of the NORMALIZED board model (docs/SPEC.md §11).
//
// This is what `normalizeBoard(raw).board` returns and what the renderer consumes. It is the
// STRICT form: aliases are resolved, defaults are applied, shorthands are expanded, enums are
// valid, strings are cleaned and clipped. Conventions:
//   * "optional" (`[name]`) fields are OMITTED (never `undefined`/`null`) when absent.
//   * Fields documented as "always" are always present with the stated default.
//   * `Expr` = a string that may embed `{{ expression }}`. Dynamic strings (they contain `{{`) are
//     kept verbatim; the renderer evaluates them (`useBoard().text()/value()/bool()/num()`).
//     Static strings are already trimmed and free of control characters.
//   * `Dyn<boolean>` / `Dyn<number>` = the literal value, or an `Expr` string (use `b.bool()` /
//     `b.num()`); bare expressions the author forgot to brace are already wrapped in `{{ }}`.
//   * Every block has a unique `id` and a `_path`; every item that carries a `detail` has a unique
//     `id` (explicit, or auto `s1`, `s2`, …); items without a detail only keep an explicit id.
//   * Every id (blocks, items, rows, nodes) is unique across the whole board; tab ids are unique
//     among tabs.
//   * Keep this file in sync with normalize.js (the tests walk every fixture against it).
//
// The module has no runtime exports; it exists for editors and documentation.

/**
 * @template T
 * @typedef {T|string} Dyn
 *   A literal value of type T, or an `Expr` string (see above) that evaluates to one.
 */

/**
 * @typedef {'neutral'|'brand'|'blue'|'teal'|'green'|'amber'|'orange'|'red'|'pink'|'purple'} BaseTone
 * @typedef {BaseTone|'@accent'} Tone
 *   A canonical tone, or the literal `'@accent'` (alias of the board accent; the renderer resolves
 *   it). Semantic aliases (ok, warn, error, info, muted, …) are already mapped to canonical tones.
 *   `board.accent` itself is always a real `BaseTone`.
 * @typedef {string|number|boolean} Scalar
 * @typedef {string} Expr  Text that may embed `{{ expression }}` (see above).
 * @typedef {'bottom'|'side'|'inline'} DetailMode
 * @typedef {'sm'|'md'|'lg'} Gap
 * @typedef {'stretch'|'start'|'center'|'end'} Align
 * @typedef {'ok'|'warn'|'error'|'running'|'idle'} Status
 * @typedef {'done'|'active'|'todo'|'error'} StepStatus
 * @typedef {'solid'|'dashed'|'dotted'} EdgeStyle
 * @typedef {'end'|'both'|'none'} EdgeArrow
 */

/**
 * One validation finding. Paths refer to the RAW input the author wrote (e.g. `tabs[1].blocks[3].items[0]`),
 * which is what a model needs to fix its call. `board` is null iff any issue is an error.
 * @typedef {object} Issue
 * @property {'error'|'warn'} level
 * @property {string} path     JSON-path-like location in the raw input ('' = the board itself)
 * @property {string} message  what is wrong and (for warnings) what was done about it
 * @property {string} [hint]   how to fix it
 */

/**
 * @typedef {object} Stats
 * @property {number} tabs
 * @property {number} blocks   every block, nested ones included (diagram nodes excluded)
 * @property {number} nodes    diagram nodes
 * @property {number} edges    diagram edges
 * @property {number} links    links over all tabs
 * @property {number} actions  action buttons over all `actions` blocks
 * @property {number} controls slider / toggle / choice / input / player blocks
 * @property {number} bytes    UTF-8 size of the input JSON
 * @property {Record<string, number>} byType  block count per canonical type
 */

/**
 * @typedef {object} NormalizeOptions
 * @property {boolean} [allowHtml]     default false; only `true` accepts `html` blocks (else an error)
 * @property {number} [maxBlocks]      default LIMITS.maxBlocks (600)
 * @property {number} [maxSpecBytes]   default LIMITS.maxSpecBytes (262144)
 */

/**
 * @typedef {object} NormalizeResult
 * @property {Board|null} board
 * @property {Issue[]} issues
 * @property {Stats} stats
 */

/**
 * The normalized board.
 * @typedef {object} Board
 * @property {1} v
 * @property {string} [id]         board id (`[A-Za-z0-9_.:-]{1,64}`)
 * @property {string} [title]
 * @property {string} [subtitle]
 * @property {string} [icon]       emoji or a built-in icon name
 * @property {BaseTone} accent     always; default 'brand'
 * @property {DetailMode} detail   always; default 'bottom'
 * @property {number} [height]     120..1200 px
 * @property {string} [footer]
 * @property {boolean} animate     always; default true
 * @property {Record<string, Scalar|string[]>} state  sanitized authored state (valid variable names only)
 * @property {Tab[]} tabs          always, at least 1 (a `blocks`-only board is one hidden tab)
 */

/**
 * @typedef {object} Tab
 * @property {string} id        unique among tabs; auto `tab<n>`; `'main'` for a blocks-only board
 * @property {string} label     '' only for the hidden single tab of a blocks-only board
 * @property {string} [icon]
 * @property {boolean} hidden   true: do not render a tab bar entry (blocks-only boards)
 * @property {Block[]} blocks
 * @property {Link[]} links     arrows between ids of THIS tab; endpoints are validated
 * @property {string} [selected] id of the initially selected item (a selectable item of this tab)
 */

/**
 * Arrow between two elements of a tab (blocks, items, rows, nodes) measured from the DOM.
 * @typedef {object} Link
 * @property {string} from
 * @property {string} to
 * @property {string} [label]
 * @property {EdgeStyle} style     always; default 'solid'
 * @property {boolean} animated    always; default false
 * @property {EdgeArrow} arrow     always; default 'end'
 * @property {Tone} [tone]
 * @property {'smooth'|'straight'} curve  always; default 'smooth'
 */

/**
 * Selection detail: what the detail panel shows. Always an object with at least one key.
 * @typedef {object} Detail
 * @property {Expr} [title]   defaults to the owner's title/label (renderer)
 * @property {Expr} [meta]    right-aligned monospace line
 * @property {Expr} [text]    rich text
 * @property {Block[]} [blocks]  any blocks (<= 20)
 */

/**
 * Fields shared by every block.
 * @typedef {object} BlockBase
 * @property {string} type
 * @property {string} id         unique in the board (explicit, or auto `b1`, `b2`, … in document order)
 * @property {string} _path      location in the normalized board, e.g. `tabs[0].blocks[2].children[1]`
 * @property {boolean|Expr} [when]  hidden while falsy; ABSENT when always visible; `false` only for a constant false
 * @property {number} [grow]     0..12 flex weight inside a row (renderer default 1)
 * @property {number} [span]     1..6 column span inside a grid (renderer default 1)
 */

/**
 * @typedef {BlockBase & { type: 'stack', gap: Gap, align: Align, children: Block[] }} StackBlock
 * @typedef {BlockBase & { type: 'row', gap: Gap, align: Align, justify: 'start'|'center'|'end'|'between', wrap: boolean, children: Block[] }} RowBlock
 * @typedef {BlockBase & { type: 'grid', cols: 'auto'|1|2|3|4|5|6, min: number, gap: Gap, children: Block[] }} GridBlock
 *   `min` is the minimum column width in px (120..600, default 200), used when `cols` is 'auto'.
 * @typedef {BlockBase & { type: 'columns', columns: Block[][], weights: number[], gap: Gap }} ColumnsBlock
 *   `weights.length === columns.length` always (0.2..10, default 1).
 */

/**
 * @typedef {object} CardFields
 * @property {'card'} type
 * @property {Expr} [title]
 * @property {Expr} [subtitle]
 * @property {Expr} [text]        rich text
 * @property {string} [icon]
 * @property {Expr} [badge]
 * @property {Tone} [badgeTone]   present only with `badge`; defaults to `tone`
 * @property {Tone} tone          always; default 'neutral'
 * @property {Status|Expr} [status]
 * @property {Block[]} children   always; default []
 * @property {Detail} [detail]    makes the card selectable
 * @property {boolean} selected   always; true only for the tab's initial selection (== tab.selected)
 * @property {Dyn<boolean>} highlight  always; default false
 * @property {Dyn<boolean>} pulse      always; default false
 * @property {boolean} mono       always; default false
 * @property {boolean} compact    always; default false
 * @property {boolean} collapsible always; default false
 * @property {boolean} open       always; default true
 * @typedef {BlockBase & CardFields} CardBlock
 */

/**
 * @typedef {object} TextFields
 * @property {'text'} type
 * @property {Expr} text          rich text; '' when missing
 * @property {'sm'|'md'|'lg'} size  always; default 'md'
 * @property {Tone} [tone]
 * @property {'start'|'center'|'end'} align  always; default 'start'
 * @property {boolean} muted      always; default false
 * @property {boolean} mono       always; default false
 * @typedef {BlockBase & TextFields} TextBlock
 *
 * @typedef {object} HeadingFields
 * @property {'heading'} type
 * @property {Expr} text          plain text
 * @property {1|2|3} level        always; default 2
 * @property {string} [icon]
 * @property {Expr} [badge]
 * @typedef {BlockBase & HeadingFields} HeadingBlock
 */

/**
 * @typedef {object} KvItem
 * @property {string} k           plain
 * @property {Expr} v             rich inline text (numbers/booleans are already text)
 * @property {Tone} [tone]
 * @property {boolean} mono       always; default false
 * @typedef {BlockBase & { type: 'kv', items: KvItem[], cols: 1|2|3 }} KvBlock
 *
 * @typedef {object} ListItem
 * @property {Expr} text
 * @property {string} [icon]
 * @property {Tone} [tone]
 * @property {string} [id]        always present when `detail` is
 * @property {Detail} [detail]
 * @typedef {BlockBase & { type: 'list', items: ListItem[], ordered: boolean, dense: boolean }} ListBlock
 */

/**
 * @typedef {object} TableColumn
 * @property {Expr} label         '' for every column when the author gave no header (then render no header row)
 * @property {string} [key]       column key object rows were projected with
 * @property {'start'|'center'|'end'} align  always; default 'start'
 * @property {number|string} [width]  px number, or a CSS length such as '30%'
 * @property {boolean} mono       always; default false
 * @property {Tone} [tone]
 *
 * @typedef {string|number|boolean|null} Cell  strings are rich inline text (<= 400 chars)
 *
 * @typedef {object} TableRow
 * @property {Cell[]} cells       ALWAYS exactly `columns.length` long (padded with '')
 * @property {string} [id]        always present when `detail` is
 * @property {Detail} [detail]
 * @property {Tone} [tone]
 *
 * @typedef {BlockBase & { type: 'table', columns: TableColumn[], rows: TableRow[], dense: boolean, striped: boolean, sortable: boolean }} TableBlock
 *   `striped` defaults to true; `dense`/`sortable` to false.
 */

/**
 * @typedef {object} CodeFields
 * @property {'code'} type
 * @property {string} code        LITERAL: never interpolated ({{ }} is plain text here)
 * @property {string} [lang]      lower-case language name
 * @property {Expr} [title]
 * @property {boolean} wrap       always; default false
 * @property {number} [maxHeight] 80..800
 * @property {boolean} copy       always; default true
 * @typedef {BlockBase & CodeFields} CodeBlock
 */

/**
 * @typedef {object} StatItem
 * @property {Expr} label
 * @property {Expr|number} value  '' when missing
 * @property {Expr} [unit]
 * @property {Expr|number} [delta]  a leading '+' is positive, '-'/'−' negative (renderer)
 * @property {Tone} [tone]
 * @property {Expr} [hint]
 * @property {string} [icon]
 * @property {number[]} [spark]   2..40 numbers
 * @typedef {BlockBase & { type: 'stats', items: StatItem[] }} StatsBlock
 *
 * @typedef {object} ProgressFields
 * @property {'progress'} type
 * @property {Expr} [label]
 * @property {Dyn<number>} value  always; default 0
 * @property {number} max         always; > 0; default 100
 * @property {Tone} [tone]
 * @property {'bar'|'ring'|'segments'} variant  always; default 'bar'
 * @property {number} [segments]  3..20; present only when `variant === 'segments'` (default 10)
 * @property {'percent'|'value'|'fraction'} format  always; default 'percent'
 * @property {boolean} animated   always; default false
 * @property {Expr} [hint]
 * @typedef {BlockBase & ProgressFields} ProgressBlock
 */

/**
 * @typedef {object} ChipItem
 * @property {Expr} label
 * @property {Tone} [tone]
 * @property {string} [icon]
 * @property {Record<string, Scalar|string[]>} [set]  variables written on click (valid names only)
 * @property {string} [id]        always present when `detail` is
 * @property {Detail} [detail]
 * @typedef {BlockBase & { type: 'chips', items: ChipItem[] }} ChipsBlock
 *
 * @typedef {BlockBase & { type: 'callout', text: Expr, title?: Expr, tone: 'info'|'success'|'warn'|'error'|'tip'|'neutral', icon?: string }} CalloutBlock
 *   `tone` is a callout kind, NOT a Tone; default 'info'.
 * @typedef {BlockBase & { type: 'divider', label?: Expr }} DividerBlock
 */

/**
 * @typedef {object} StepItem
 * @property {Expr} title
 * @property {Expr} [text]
 * @property {StepStatus} [status]  only when authored; an explicit status always wins over `current`
 * @property {string} [icon]
 * @property {Expr} [badge]
 * @property {string} [id]          always present when `detail` is
 * @property {Detail} [detail]
 *
 * @typedef {object} StepsFields
 * @property {'steps'} type
 * @property {StepItem[]} items
 * @property {Dyn<number>} [current]  0-based; index < current → done, == → active, > → todo
 * @property {'horizontal'|'vertical'} orientation  always; horizontal when <= 6 items, else vertical
 * @typedef {BlockBase & StepsFields} StepsBlock
 */

/**
 * @typedef {object} PlayerFields
 * @property {'player'} type
 * @property {number} min       always; default 0
 * @property {number} max       always; integer >= 1 (required from the author)
 * @property {number} step      always; default 1
 * @property {number} value     always: block value → state[id] → min, clamped to [min, max]
 * @property {number} interval  always; ms, 300..10000, default 1200
 * @property {boolean} autoplay always; default false
 * @property {boolean} loop     always; default true
 * @property {Expr} [label]
 * @typedef {BlockBase & PlayerFields} PlayerBlock   `id` is the variable name
 */

/**
 * @typedef {object} ChartSeries
 * @property {string} [name]
 * @property {Dyn<number>[]} data  numbers, or dynamic strings that evaluate to numbers
 * @property {Tone} [tone]
 *
 * @typedef {object} ChartFields
 * @property {'chart'} type
 * @property {'bar'|'hbar'|'line'|'area'|'pie'|'donut'} kind  always; default 'bar'
 * @property {Expr} [title]
 * @property {string} [unit]
 * @property {Expr[]} labels     always; padded with '1', '2', … to the longest series (pie/donut: first series)
 * @property {ChartSeries[]} series  1..8, each with at least one point
 * @property {boolean} stacked   always; default false
 * @property {boolean} legend    always; default true for several series and pie/donut
 * @property {boolean} grid      always; default true
 * @property {boolean} smooth    always; default false
 * @property {number} height     always; 80..400, default 180
 * @typedef {BlockBase & ChartFields} ChartBlock
 */

/**
 * @typedef {object} DiagramNode
 * @property {string} id           unique in the board
 * @property {string} label        plain
 * @property {string} [sub]        plain
 * @property {string} [icon]
 * @property {'box'|'round'|'pill'|'circle'|'diamond'|'db'} shape  always; default 'box'
 * @property {Tone} [tone]
 * @property {Expr} [badge]
 * @property {Status|Expr} [status]
 * @property {Dyn<boolean>} highlight  always; default false
 * @property {Dyn<boolean>} pulse      always; default false
 * @property {Detail} [detail]      makes the node selectable
 *
 * @typedef {object} DiagramEdge
 * @property {string} from          a node id of this diagram
 * @property {string} to            a node id of this diagram
 * @property {string} [label]
 * @property {EdgeStyle} style      always; default 'solid'
 * @property {boolean} animated     always; default false
 * @property {EdgeArrow} arrow      always; default 'end'
 * @property {Tone} [tone]
 *
 * @typedef {object} DiagramFields
 * @property {'diagram'} type
 * @property {'LR'|'RL'|'TB'|'BT'} direction  always; default 'LR'
 * @property {DiagramNode[]} nodes  1..60
 * @property {DiagramEdge[]} edges  0..150; edges to unknown nodes were dropped
 * @property {'smooth'|'straight'|'orthogonal'} curve  always; default 'smooth'
 * @property {number} [nodeGap]
 * @property {number} [rankGap]
 * @property {number} [height]
 * @typedef {BlockBase & DiagramFields} DiagramBlock
 */

/**
 * @typedef {object} HtmlFields
 * @property {'html'} type
 * @property {string} html       LITERAL markup for the sandboxed frame (never interpolated)
 * @property {string} [title]
 * @property {number} height     always; 60..800, default 240
 * @property {boolean} autoHeight always; default true
 * @typedef {BlockBase & HtmlFields} HtmlBlock
 */

/**
 * Controls: the block `id` is the variable name (letters, digits, `_`; unique; not selected/tab/tabIndex).
 * `value` is ALWAYS set and already follows SPEC §6: block value → board.state[id] → type default,
 * validated/clamped. The initial variables are `{ ...board.state, ...every control's value }`.
 *
 * @typedef {BlockBase & { type: 'slider', label?: Expr, min: number, max: number, step: number, value: number, unit?: Expr, format: 'number'|'percent'|'fixed1'|'fixed2', hint?: Expr, marks?: number[] }} SliderBlock
 * @typedef {BlockBase & { type: 'toggle', label?: Expr, value: boolean, hint?: Expr }} ToggleBlock
 *
 * @typedef {object} ChoiceOption
 * @property {string} value
 * @property {Expr} label
 * @property {Expr} [hint]
 * @property {string} [icon]
 * @property {Tone} [tone]
 *
 * @typedef {object} ChoiceFields
 * @property {'choice'} type
 * @property {Expr} [label]
 * @property {ChoiceOption[]} options  1..24, unique values
 * @property {boolean} multiple    always; default false
 * @property {'pills'|'cards'|'radio'} variant  always; default 'pills'
 * @property {number} [max]        only with `multiple`
 * @property {string|string[]} value  string (first option by default), or string[] (default []) when `multiple`
 * @typedef {BlockBase & ChoiceFields} ChoiceBlock
 *
 * @typedef {object} InputFields
 * @property {'input'} type
 * @property {Expr} [label]
 * @property {string} [placeholder]
 * @property {'text'|'number'} kind  always; default 'text'
 * @property {boolean} multiline   always; default false
 * @property {number} [rows]       only with `multiline` (2..12, default 3)
 * @property {number} [maxLength]  1..2000
 * @property {string|number} value  string ('' by default) or number (0 by default) for kind 'number'
 * @typedef {BlockBase & InputFields} InputBlock
 */

/**
 * One button of an `actions` block. At least one of send / draft / set / select is present.
 * @typedef {object} Action
 * @property {string} label
 * @property {Expr} [send]     becomes the user's next message
 * @property {Expr} [draft]    put into the composer
 * @property {Record<string, Scalar|string[]>} [set]  variables to write (values may be expressions)
 * @property {string} [select] id of an item to select
 * @property {'primary'|'neutral'|'danger'|'success'} tone  always; default 'neutral' ('primary' when `primary`)
 * @property {boolean} primary always; true iff tone === 'primary' or the author said so
 * @property {string} [icon]
 * @property {Expr} [confirm]  ask for confirmation with this text first
 * @property {Dyn<boolean>} disabled  always; default false
 * @property {string} [hint]
 * @typedef {BlockBase & { type: 'actions', items: Action[], align: 'start'|'center'|'end'|'between' }} ActionsBlock
 */

/**
 * @typedef {StackBlock|RowBlock|GridBlock|ColumnsBlock|CardBlock|TextBlock|HeadingBlock|KvBlock|ListBlock|TableBlock|CodeBlock|StatsBlock|ProgressBlock|ChipsBlock|CalloutBlock|DividerBlock|StepsBlock|PlayerBlock|ChartBlock|DiagramBlock|HtmlBlock|SliderBlock|ToggleBlock|ChoiceBlock|InputBlock|ActionsBlock} Block
 */

export {}
