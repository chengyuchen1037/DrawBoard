// Chrome strings of the board shell and the core blocks (layout, card, content).
// Every user-visible string the core renderer shows goes through `useBoard().t(key, params)`;
// `{name}` placeholders are interpolated by the host. EN is also the built-in fallback used
// when the host has no `t` (see provider.jsx `translate`). Keep EN and ZH in sync.

export const EN = {
  // board shell
  'board.reset': 'Reset',
  'board.reset.hint': 'Restore the initial state',
  'board.tabs': 'Board tabs',
  'board.invalid': 'This board could not be displayed',
  'board.loading': 'Drawing board…',
  // blocks
  'block.error': 'This block could not be displayed',
  'block.unknown': 'Unknown block type “{type}”',
  // detail panel
  'detail.hint': 'Select an item to see its details',
  'detail.close': 'Close details',
  'detail.region': 'Details',
  // card
  'card.expand': 'Expand',
  'card.collapse': 'Collapse',
  // status (never colour only: the dot also has a shape and a label)
  'status.ok': 'OK',
  'status.warn': 'Warning',
  'status.error': 'Error',
  'status.running': 'Running',
  'status.idle': 'Idle',
  // code block
  'code.copy': 'Copy',
  'code.copied': 'Copied',
  'code.copyFailed': 'Copy failed',
  'code.copyLabel': 'Copy code',
  // table
  'table.sortBy': 'Sort by {label}',
  // callout (the icon is decorative; the label names the tone)
  'callout.info': 'Info',
  'callout.success': 'Success',
  'callout.warn': 'Warning',
  'callout.error': 'Error',
  'callout.tip': 'Tip',
  'callout.neutral': 'Note',
}

export const ZH = {
  // board shell
  'board.reset': '重置',
  'board.reset.hint': '恢复初始状态',
  'board.tabs': '看板标签页',
  'board.invalid': '无法显示此看板',
  'board.loading': '正在绘制看板…',
  // blocks
  'block.error': '此模块无法显示',
  'block.unknown': '未知的模块类型“{type}”',
  // detail panel
  'detail.hint': '选择一个条目以查看详情',
  'detail.close': '关闭详情',
  'detail.region': '详情',
  // card
  'card.expand': '展开',
  'card.collapse': '收起',
  // status
  'status.ok': '正常',
  'status.warn': '警告',
  'status.error': '错误',
  'status.running': '运行中',
  'status.idle': '空闲',
  // code block
  'code.copy': '复制',
  'code.copied': '已复制',
  'code.copyFailed': '复制失败',
  'code.copyLabel': '复制代码',
  // table
  'table.sortBy': '按“{label}”排序',
  // callout
  'callout.info': '信息',
  'callout.success': '成功',
  'callout.warn': '警告',
  'callout.error': '错误',
  'callout.tip': '提示',
  'callout.neutral': '备注',
}
