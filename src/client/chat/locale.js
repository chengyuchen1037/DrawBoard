// Localized chrome for the chat integration (tool row, pinned boards, toolbar buttons).
// Board-internal strings come from ../board/strings-*.js and are merged in dictionaries.js.

/** Locale namespace this plugin registers (also the `locale:` option of every slot entry). */
export const NS = 'drawboard'

export const EN = {
  'row.title': 'Interactive board',
  'row.untitled': 'Untitled board',
  'row.drawing': 'Drawing…',
  'row.rendering': 'Rendering…',
  'row.error': 'Board could not be drawn',
  'row.stopped': 'Interrupted',
  'row.show': 'Show board',
  'row.hide': 'Hide board',
  'row.inspect': 'Inspect call',
  'row.details': 'Details',
  'row.pinnedBelow': 'Pinned below the answer',
  'stats.tab.one': '{count} tab',
  'stats.tab.other': '{count} tabs',
  'stats.block.one': '{count} block',
  'stats.block.other': '{count} blocks',
  'stats.warning.one': '{count} warning',
  'stats.warning.other': '{count} warnings',
  'copy.label': 'Copy spec',
  'copy.done': 'Copied',
  'copy.failed': 'Copy failed',
  'skeleton.label': 'Drawing board',
  'send.unavailable': 'Cannot send right now',
}

export const ZH = {
  'row.title': '交互看板',
  'row.untitled': '未命名看板',
  'row.drawing': '绘制中…',
  'row.rendering': '渲染中…',
  'row.error': '看板绘制失败',
  'row.stopped': '已中断',
  'row.show': '显示看板',
  'row.hide': '收起看板',
  'row.inspect': '查看调用',
  'row.details': '详情',
  'row.pinnedBelow': '已固定在回答下方',
  'stats.tab.one': '{count} 个标签页',
  'stats.tab.other': '{count} 个标签页',
  'stats.block.one': '{count} 个模块',
  'stats.block.other': '{count} 个模块',
  'stats.warning.one': '{count} 条提示',
  'stats.warning.other': '{count} 条提示',
  'copy.label': '复制配置',
  'copy.done': '已复制',
  'copy.failed': '复制失败',
  'skeleton.label': '正在绘制看板',
  'send.unavailable': '暂时无法发送',
}

/**
 * Pick the `.one` / `.other` variant explicitly (no reliance on host plural handling).
 * @param {(key: string, params?: object) => string} t
 * @param {string} key  base key, e.g. 'stats.tab'
 * @param {number} count
 */
export function plural(t, key, count) {
  return t(`${key}.${count === 1 ? 'one' : 'other'}`, { count })
}
