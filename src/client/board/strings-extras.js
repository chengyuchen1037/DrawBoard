// Chrome strings of the "extras" blocks (controls, metrics, player, chart, diagram).
// `{name}` placeholders are filled by `b.t(key, params)`. Keys are namespaced by block.
// The chat integration merges EN/ZH into its dictionaries (src/client/chat/dictionaries.js).

export const EN = {
  // actions
  'actions.group': 'Actions',
  'actions.confirm': 'Confirm',
  'actions.cancel': 'Cancel',
  'actions.confirmTitle': 'Please confirm',
  'actions.sends': 'Sends: {text}',
  'actions.drafts': 'Puts this in your message box: {text}',
  'actions.sending': 'Sending…',
  'actions.sent': 'Sent ✓',
  'actions.drafted': 'Added to your message box',
  'actions.error': 'Could not send: {error}',
  'actions.unavailable': 'Sending is not available here',
  'actions.busy': 'Another message is still being sent',
  'actions.failed': 'sending failed',
  // controls
  'toggle.on': 'On',
  'toggle.off': 'Off',
  'choice.max': 'Choose up to {max}',
  'choice.limit': 'Limit of {max} reached',
  'input.counter': '{n} / {max}',
  // metrics
  'stats.group': 'Key figures',
  'steps.group': 'Steps',
  'steps.done': 'done',
  'steps.active': 'in progress',
  'steps.todo': 'to do',
  'steps.error': 'failed',
  // player
  'player.group': 'Playback controls',
  'player.first': 'First step',
  'player.prev': 'Previous step',
  'player.next': 'Next step',
  'player.last': 'Last step',
  'player.play': 'Play',
  'player.pause': 'Pause',
  'player.scrub': 'Position',
  'player.position': '{n} / {total}',
  // chart
  'chart.kind.bar': 'Bar chart',
  'chart.kind.hbar': 'Horizontal bar chart',
  'chart.kind.line': 'Line chart',
  'chart.kind.area': 'Area chart',
  'chart.kind.pie': 'Pie chart',
  'chart.kind.donut': 'Donut chart',
  'chart.summary': '{kind}{title}: {data}',
  'chart.noData': 'No data',
  'chart.total': 'Total',
  'chart.legend': 'Legend',
  'chart.series': 'Series {n}',
  'chart.point': 'Point {n}',
  // diagram
  'diagram.summary': 'Diagram with {nodes} nodes and {edges} connections',
  'diagram.empty': 'Nothing to show',
}

export const ZH = {
  // actions
  'actions.group': '操作',
  'actions.confirm': '确认',
  'actions.cancel': '取消',
  'actions.confirmTitle': '请确认',
  'actions.sends': '将发送：{text}',
  'actions.drafts': '将放入输入框：{text}',
  'actions.sending': '发送中…',
  'actions.sent': '已发送 ✓',
  'actions.drafted': '已放入输入框',
  'actions.error': '发送失败：{error}',
  'actions.unavailable': '此处无法发送消息',
  'actions.busy': '上一条消息还在发送',
  'actions.failed': '发送失败',
  // controls
  'toggle.on': '开',
  'toggle.off': '关',
  'choice.max': '最多可选 {max} 项',
  'choice.limit': '已达上限（{max} 项）',
  'input.counter': '{n} / {max}',
  // metrics
  'stats.group': '关键指标',
  'steps.group': '步骤',
  'steps.done': '已完成',
  'steps.active': '进行中',
  'steps.todo': '待办',
  'steps.error': '失败',
  // player
  'player.group': '播放控制',
  'player.first': '第一步',
  'player.prev': '上一步',
  'player.next': '下一步',
  'player.last': '最后一步',
  'player.play': '播放',
  'player.pause': '暂停',
  'player.scrub': '进度',
  'player.position': '{n} / {total}',
  // chart
  'chart.kind.bar': '柱状图',
  'chart.kind.hbar': '条形图',
  'chart.kind.line': '折线图',
  'chart.kind.area': '面积图',
  'chart.kind.pie': '饼图',
  'chart.kind.donut': '环形图',
  'chart.summary': '{kind}{title}：{data}',
  'chart.noData': '暂无数据',
  'chart.total': '合计',
  'chart.legend': '图例',
  'chart.series': '系列 {n}',
  'chart.point': '数据点 {n}',
  // diagram
  'diagram.summary': '示意图：{nodes} 个节点，{edges} 条连线',
  'diagram.empty': '暂无内容',
}

/**
 * Localize an extras string: `b.t` (the host dictionary) wins; the English text above is the
 * fallback, so a block still reads naturally under a host that does not know these keys yet
 * (and in tests whose fake `t` just echoes the key).
 * @param {{ t: (key: string, params?: object) => string }} b  the `useBoard()` runtime
 * @param {string} key
 * @param {Record<string, any>} [params]
 * @returns {string}
 */
export function tr(b, key, params) {
  return b.t(key, { defaultValue: EN[key], ...params })
}
