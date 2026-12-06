#!/usr/bin/env node
/**
 * Deterministically generate DrawBoard's brand icon, bilingual documentation
 * SVGs, storefront raster icon, showcase composite, and GitHub social preview.
 *
 *   node scripts/render-docs-assets.mjs              # SVGs + browser PNGs
 *   node scripts/render-docs-assets.mjs --svg-only   # SVGs only (no browser)
 */
import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const ASSETS_DIR = join(ROOT, 'docs', 'assets')
const GITHUB_DIR = join(ROOT, '.github')
const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'))
const VERSION = `v${pkg.version}`

const SANS =
  "'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', 'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei', sans-serif"
const MONO = "'JetBrains Mono', 'SFMono-Regular', Consolas, 'Liberation Mono', monospace"

function esc(text) {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

// ---------------------------------------------------------------------------
// 1. Brand Icon (128x128 SVG)
// ---------------------------------------------------------------------------

function renderIconSvg() {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" width="128" height="128" role="img" aria-label="DrawBoard">
  <title>DrawBoard</title>
  <defs>
    <clipPath id="dbdSquircle">
      <rect x="4" y="4" width="120" height="120" rx="28" ry="28" />
    </clipPath>
    <linearGradient id="dbdBaseFlow" x1="0%" y1="15%" x2="100%" y2="85%">
      <stop offset="0%" stop-color="#8A3014" />
      <stop offset="32%" stop-color="#C45633" />
      <stop offset="68%" stop-color="#E58156" />
      <stop offset="100%" stop-color="#A64020" />
    </linearGradient>
    <linearGradient id="dbdDepth" x1="50%" y1="0%" x2="50%" y2="100%">
      <stop offset="0%" stop-color="#FFF4E6" stop-opacity="0.24" />
      <stop offset="36%" stop-color="#FFF4E6" stop-opacity="0" />
      <stop offset="100%" stop-color="#4A1303" stop-opacity="0.28" />
    </linearGradient>
    <linearGradient id="dbdWave" x1="0%" y1="30%" x2="100%" y2="70%">
      <stop offset="0%" stop-color="#611805" stop-opacity="0.24" />
      <stop offset="56%" stop-color="#FFEAD0" stop-opacity="0.44" />
      <stop offset="100%" stop-color="#701E08" stop-opacity="0.22" />
    </linearGradient>
    <filter id="dbdSoftBlur" x="-20%" y="-20%" width="140%" height="140%">
      <feGaussianBlur stdDeviation="6.5" />
    </filter>
    <filter id="dbdGlyphShadow" x="-20%" y="-20%" width="140%" height="140%">
      <feDropShadow dx="0" dy="2.5" stdDeviation="2.8" flood-color="#471303" flood-opacity="0.38" />
    </filter>
  </defs>

  <g clip-path="url(#dbdSquircle)">
    <rect x="4" y="4" width="120" height="120" fill="url(#dbdBaseFlow)" />
    <path d="M -14 44 C 28 22, 72 40, 142 18 L 142 92 C 94 110, 44 94, -14 112 Z" fill="url(#dbdWave)" filter="url(#dbdSoftBlur)" />
    <rect x="4" y="4" width="120" height="120" fill="url(#dbdDepth)" />
    <rect x="6" y="6" width="116" height="116" rx="26" ry="26" fill="none" stroke="#FFF8F0" stroke-opacity="0.38" stroke-width="2" />
  </g>

  <g filter="url(#dbdGlyphShadow)">
    <!-- Board window frame -->
    <rect x="22" y="25" width="84" height="78" rx="14" fill="#FFFDF9" fill-opacity="0.1" stroke="#FFFDF9" stroke-width="5.2" />
    <line x1="22" y1="46" x2="106" y2="46" stroke="#FFFDF9" stroke-width="4.4" />
    <!-- Active & secondary tab pills -->
    <line x1="34" y1="35.5" x2="50" y2="35.5" stroke="#FFFDF9" stroke-width="4.6" stroke-linecap="round" />
    <line x1="60" y1="35.5" x2="70" y2="35.5" stroke="#FFFDF9" stroke-opacity="0.58" stroke-width="4.6" stroke-linecap="round" />
    <!-- Connected interactive nodes -->
    <path d="M 43 77 L 68 63 L 65 86" fill="none" stroke="#FFFDF9" stroke-width="4.4" stroke-linecap="round" stroke-linejoin="round" />
    <circle cx="42" cy="77.5" r="7.5" fill="#FFFDF9" />
    <circle cx="69" cy="62.5" r="7.5" fill="#FFFDF9" />
    <circle cx="65" cy="87" r="6.2" fill="#FFE7D4" />
    <!-- Live spark -->
    <path d="M 91 58 C 92 64, 94 66, 100 67 C 94 68, 92 70, 91 76 C 90 70, 88 68, 82 67 C 88 66, 90 64, 91 58 Z" fill="#FFE8CF" />
  </g>
</svg>
`
}

// ---------------------------------------------------------------------------
// 2. Bilingual Hero Banner (960x304 SVG)
// ---------------------------------------------------------------------------

function renderHeroBannerSvg(lang) {
  const zh = lang === 'zh'
  const copy = zh
    ? {
        aria: 'DrawBoard — DeepSeek Harness 对话内交互看板插件',
        badge: 'DEEPSEEK HARNESS 插件',
        badgeW: 168,
        desc1: '为智能体注入原生 draw_board 工具与按需技能：在对话内直接渲染',
        desc2: '多标签架构地图、自动布局流程图、实时公式计算器与双向交互面板。',
        tab1: '架构总览',
        tab2: '容量测算',
        tab3: '指标面板',
        n1: '网关接入',
        n1Sub: 'HTTPS · 鉴权',
        n2: '核心调度',
        n2Sub: '已选中 · 1.2k rps',
        n3: '会话存储',
        n3Sub: '单事实源',
        detail: 'src/host/tool.js · 宽容校验通过 · 支持点击卡片展开详情',
        btn: '确认方案 ↗',
        cards: [
          ['01', '25 种声明式模块', '覆盖四类布局、可选卡片、图表、', '自动布局流程图与分步播放器'],
          [
            '02',
            '实时公式与控件',
            '滑块、开关、选项联动 {{ expr }}',
            '纯函数求值，零 eval 执行风险',
          ],
          ['03', '双向会话回传', '发送动作强制预览文本并二次确认', '回合结束后固定展示并保留状态'],
          [
            '04',
            '默认故障闭合防护',
            '基于标准会话日志重放与分叉',
            '自定义 HTML 默认关闭且严格限额',
          ],
        ],
      }
    : {
        aria: 'DrawBoard — Interactive In-Chat Boards for DeepSeek Harness',
        badge: 'DEEPSEEK HARNESS PLUGIN',
        badgeW: 192,
        desc1: 'Native draw_board tool and on-demand skill for DSH agents: render tabbed',
        desc2: 'architecture maps, auto-layout diagrams, live calculators, and two-way UI.',
        tab1: 'Architecture',
        tab2: 'Calculator',
        tab3: 'Metrics',
        n1: 'Edge Gateway',
        n1Sub: 'HTTPS · Auth',
        n2: 'Core Engine',
        n2Sub: 'Selected · 1.2k rps',
        n3: 'Session Store',
        n3Sub: 'Source of truth',
        detail: 'src/host/tool.js · validated spec · click any card to inspect',
        btn: 'Apply plan ↗',
        cards: [
          [
            '01',
            '25 Declarative Blocks',
            'Layouts, selectable cards, charts,',
            'auto-layout diagrams & step player',
          ],
          [
            '02',
            'Live Formulas & Controls',
            'Sliders, toggles & choices drive',
            'safe {{ expr }} reactive formulas',
          ],
          [
            '03',
            'Two-Way Chat Actions',
            'Send buttons preview exact text',
            'before confirm; state stays pinned',
          ],
          [
            '04',
            'Fail-Closed Safety',
            'Replays cleanly from session logs;',
            'custom HTML off by default + CSP',
          ],
        ],
      }

  const cardsXml = copy.cards
    .map(([num, title, l1, l2], idx) => {
      const x = 36 + idx * 226
      const isAccent = idx === 0 || idx === 2
      const numBg = isAccent ? '#D97757' : '#6B6660'
      const numFg = isAccent ? '#B85C3E' : '#57524C'
      return `
  <rect x="${x}" y="174" width="210" height="104" rx="12" fill="#FFFFFF" stroke="#E8E4DC" stroke-width="1.2"/>
  <rect x="${x + 14}" y="188" width="28" height="18" rx="5" fill="${numBg}" fill-opacity="0.13"/>
  <text x="${x + 28}" y="200.5" text-anchor="middle" font-family="${MONO}" font-size="10" font-weight="700" fill="${numFg}">${esc(num)}</text>
  <text x="${x + 50}" y="201" font-family="${SANS}" font-size="12" font-weight="700" fill="#1F1E1D">${esc(title)}</text>
  <text x="${x + 14}" y="229" font-family="${SANS}" font-size="10.6" fill="#6B6660">${esc(l1)}</text>
  <text x="${x + 14}" y="249" font-family="${SANS}" font-size="10.6" fill="#6B6660">${esc(l2)}</text>`
    })
    .join('\n')

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 960 304" width="960" height="304" role="img" aria-label="${esc(copy.aria)}">
  <defs>
    <radialGradient id="dbdHeroGlow" cx="78%" cy="22%" r="50%">
      <stop offset="0%" stop-color="#D97757" stop-opacity="0.14"/>
      <stop offset="100%" stop-color="#FAF9F6" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="dbdBtnGrad" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="#B84F2F"/>
      <stop offset="100%" stop-color="#D97757"/>
    </linearGradient>
    <marker id="dbdHeroArr" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5.5" markerHeight="5.5" orient="auto-start-reverse">
      <path d="M 0 1.5 L 8.5 5 L 0 8.5 z" fill="#D97757"/>
    </marker>
  </defs>

  <rect x="0.75" y="0.75" width="958.5" height="302.5" rx="18" fill="#FAF9F6" stroke="#E8E4DC" stroke-width="1.5"/>
  <rect x="1.5" y="1.5" width="957" height="301" rx="17" fill="url(#dbdHeroGlow)"/>

  <!-- Left Identity Block -->
  <rect x="36" y="26" width="${copy.badgeW}" height="22" rx="11" fill="#D97757" fill-opacity="0.12"/>
  <text x="48" y="40.5" font-family="${MONO}" font-size="10" font-weight="700" letter-spacing="0.5" fill="#B85C3E">${esc(copy.badge)}</text>

  <text x="36" y="82" font-family="${SANS}" font-size="32" font-weight="800" letter-spacing="-0.6" fill="#1F1E1D">DrawBoard</text>
  <rect x="224" y="61" width="66" height="24" rx="7" fill="#EFECE6" stroke="#E2DDD3"/>
  <text x="257" y="77" text-anchor="middle" font-family="${MONO}" font-size="11" font-weight="600" fill="#57524C">${esc(VERSION)}</text>

  <text x="36" y="115" font-family="${SANS}" font-size="12" fill="#57524C">${esc(copy.desc1)}</text>
  <text x="36" y="137" font-family="${SANS}" font-size="12" fill="#57524C">${esc(copy.desc2)}</text>

  <!-- Right Interactive Board Preview Card -->
  <rect x="492" y="24" width="432" height="130" rx="14" fill="#FFFFFF" stroke="#E4DFD5" stroke-width="1.3"/>
  <!-- Tab header -->
  <text x="510" y="45" font-family="${SANS}" font-size="10.5" font-weight="700" fill="#1F1E1D">${esc(copy.tab1)}</text>
  <rect x="510" y="50" width="52" height="2" rx="1" fill="#D97757"/>
  <text x="578" y="45" font-family="${SANS}" font-size="10.5" fill="#8A847D">${esc(copy.tab2)}</text>
  <text x="646" y="45" font-family="${SANS}" font-size="10.5" fill="#8A847D">${esc(copy.tab3)}</text>
  <text x="908" y="45" text-anchor="end" font-family="${MONO}" font-size="9.5" fill="#8A847D">draw_board</text>
  <line x1="492" y1="53" x2="924" y2="53" stroke="#F1EEE8" stroke-width="1"/>

  <!-- 3 Connected Interactive Cards -->
  <rect x="508" y="63" width="114" height="46" rx="8" fill="#FAF9F6" stroke="#E2DDD3"/>
  <circle cx="520" cy="77" r="3.5" fill="#2E6F65"/>
  <text x="529" y="80.5" font-family="${SANS}" font-size="10.2" font-weight="700" fill="#1F1E1D">${esc(copy.n1)}</text>
  <text x="520" y="97" font-family="${MONO}" font-size="8.8" fill="#6B6660">${esc(copy.n1Sub)}</text>

  <line x1="622" y1="86" x2="646" y2="86" stroke="#D97757" stroke-width="1.5" stroke-dasharray="3 2" marker-end="url(#dbdHeroArr)"/>

  <rect x="650" y="61" width="128" height="50" rx="8" fill="#FDF6F2" stroke="#D97757" stroke-width="1.6"/>
  <circle cx="662" cy="76" r="3.5" fill="#D97757"/>
  <text x="671" y="79.5" font-family="${SANS}" font-size="10.2" font-weight="700" fill="#1F1E1D">${esc(copy.n2)}</text>
  <text x="662" y="97" font-family="${MONO}" font-size="8.8" fill="#B85C3E">${esc(copy.n2Sub)}</text>

  <line x1="778" y1="86" x2="802" y2="86" stroke="#D97757" stroke-width="1.5" stroke-dasharray="3 2" marker-end="url(#dbdHeroArr)"/>

  <rect x="806" y="63" width="104" height="46" rx="8" fill="#FAF9F6" stroke="#E2DDD3"/>
  <circle cx="818" cy="77" r="3.5" fill="#3B6B9B"/>
  <text x="827" y="80.5" font-family="${SANS}" font-size="10.2" font-weight="700" fill="#1F1E1D">${esc(copy.n3)}</text>
  <text x="818" y="97" font-family="${MONO}" font-size="8.8" fill="#6B6660">${esc(copy.n3Sub)}</text>

  <!-- Inline detail + action bar -->
  <rect x="508" y="119" width="312" height="24" rx="6" fill="#F6F4EE"/>
  <text x="518" y="134.5" font-family="${MONO}" font-size="8.8" fill="#57524C">${esc(copy.detail)}</text>
  <rect x="828" y="119" width="82" height="24" rx="6" fill="url(#dbdBtnGrad)"/>
  <text x="869" y="134.5" text-anchor="middle" font-family="${SANS}" font-size="9.5" font-weight="700" fill="#FFFDF9">${esc(copy.btn)}</text>

  <!-- 4 Bottom Feature Cards -->
  ${cardsXml}
</svg>
`
}

// ---------------------------------------------------------------------------
// 3. Bilingual Architecture & Workflow Diagram (960x436 SVG)
// ---------------------------------------------------------------------------

function renderArchitectureFlowSvg(lang) {
  const zh = lang === 'zh'
  const copy = zh
    ? {
        aria: 'DrawBoard 工作流程与前后端架构',
        title: 'DrawBoard 工作流程与双端渲染架构',
        subtitle:
          '以标准会话日志为唯一事实来源，Node 宿主与浏览器客户端共用同一套零依赖校验与布局核心',
        stages: [
          {
            step: 'STEP 1',
            title: '智能体调用',
            tone: 'neutral',
            bullets: [
              '· 按需加载 /drawboard 技能',
              '· 生成声明式 JSON 看板参数',
              '· 调用原生 draw_board 工具',
            ],
          },
          {
            step: 'STEP 2',
            title: 'Host 宽容校验',
            tone: 'accent',
            bullets: [
              '· normalizeBoard 校验结构限额',
              '· 未知属性告警、致命错误提示修复',
              '· 向模型返回低 Token 精简摘要',
            ],
          },
          {
            step: 'STEP 3',
            title: '会话日志持久化',
            tone: 'neutral',
            bullets: [
              '· 工具调用参数即完整看板数据',
              '· 不引入私有会话事件类型',
              '· 天然兼容刷新、resume 与 fork',
            ],
          },
          {
            step: 'STEP 4',
            title: 'Web 双态交互渲染',
            tone: 'green',
            bullets: [
              '· 回合中：工具行流式实时预览',
              '· 回合后：回答底部固定保留状态',
              '· 主题自适应与无障碍键盘导航',
            ],
          },
        ],
        loopLabel:
          '双向交互闭环：用户点击 actions 按钮或调整滑块/选项 → 发送下一条对话消息或填入输入框草稿',
        pillarsTitle: '三层解耦模块边界与安全契约',
        pillars: [
          {
            badge: 'src/shared/',
            title: '前后端共享纯逻辑核心',
            lines: [
              '零 DOM、零 Node 专属 API、零外部依赖：统一归一化校验、',
              'Pratt 公式求值、安全 Markdown AST 与确定性分层图布局。',
            ],
          },
          {
            badge: 'src/host/ + skill/',
            title: '轻量宿主插件与子智能体过滤',
            lines: [
              '不耦合 @deepseek-ai/* 内部包；注册 draw_board、按需技能、',
              'subagents 隔离开关与只读配置路由（allowHtml 默认关闭）。',
            ],
          },
          {
            badge: 'src/client/ → dist/client.js',
            title: '主题化视图与二次确认防护',
            lines: [
              '样式限定 dbd- 前缀并映射宿主 --dsw-alias-* 变量；发送动作',
              '均须预览确认，可选 html 运行于不透明源受限 CSP 沙箱。',
            ],
          },
        ],
      }
    : {
        aria: 'DrawBoard Execution Workflow & Dual-Runtime Architecture',
        title: 'DrawBoard Execution Workflow & Dual-Runtime Architecture',
        subtitle:
          'The standard session log is the single source of truth; Node Host and Web Client share one zero-dependency core',
        stages: [
          {
            step: 'STEP 1',
            title: 'Agent Tool Call',
            tone: 'neutral',
            bullets: [
              '· Loads /drawboard skill on demand',
              '· Emits declarative JSON board spec',
              '· Invokes native draw_board tool',
            ],
          },
          {
            step: 'STEP 2',
            title: 'Host Validation',
            tone: 'accent',
            bullets: [
              '· normalizeBoard checks size & schema',
              '· Forgiving defaults & actionable hints',
              '· Returns compact summary to model',
            ],
          },
          {
            step: 'STEP 3',
            title: 'Session Log Truth',
            tone: 'neutral',
            bullets: [
              '· Tool arguments store the full board',
              '· Zero custom session event types',
              '· Survives reload, resume & fork',
            ],
          },
          {
            step: 'STEP 4',
            title: 'Dual-Surface Render',
            tone: 'green',
            bullets: [
              '· Running turn: live tool-row view',
              '· Completed turn: pinned under reply',
              '· Host theme sync & keyboard a11y',
            ],
          },
        ],
        loopLabel:
          'Two-Way Loop: clicking actions or adjusting controls sends the next user message or fills a composer draft',
        pillarsTitle: 'Three-Layer Module Boundaries & Security Contracts',
        pillars: [
          {
            badge: 'src/shared/',
            title: 'Isomorphic Zero-Dep Core',
            lines: [
              'Pure ESM shared by Node & Browser: normalization, Pratt',
              'formulas, safe Markdown AST, and layered graph layout.',
            ],
          },
          {
            badge: 'src/host/ + skill/',
            title: 'Decoupled Host & Subagent Gate',
            lines: [
              'Zero @deepseek-ai/* imports; registers draw_board, skill,',
              'subagents filter, and fail-closed allowHtml config route.',
            ],
          },
          {
            badge: 'src/client/ -> dist/client.js',
            title: 'Themed UI & Confirm Guards',
            lines: [
              'Scoped dbd- styles mapped to --dsw-alias-* tokens; send',
              'actions preview full text before confirm; opt-in CSP html.',
            ],
          },
        ],
      }

  const stageW = 208
  const gap = 26
  const stagesXml = copy.stages
    .map((s, i) => {
      const x = 28 + i * (stageW + gap)
      const stroke = s.tone === 'accent' ? '#E5C8B8' : s.tone === 'green' ? '#BEDCD5' : '#E2DDD3'
      const pillBg = s.tone === 'accent' ? '#FDF3EC' : s.tone === 'green' ? '#EEF7F5' : '#EFECE6'
      const pillFg = s.tone === 'accent' ? '#B85C3E' : s.tone === 'green' ? '#2E6F65' : '#57524C'
      const arrow =
        i < 3
          ? `<line x1="${x + stageW}" y1="152" x2="${x + stageW + gap - 4}" y2="152" stroke="#8C7B6B" stroke-width="1.8" marker-end="url(#arrMuted)"/>`
          : ''
      return `
  <rect x="${x}" y="86" width="${stageW}" height="132" rx="12" fill="#FFFFFF" stroke="${stroke}" stroke-width="1.4"/>
  <rect x="${x + 14}" y="98" width="68" height="18" rx="5" fill="${pillBg}"/>
  <text x="${x + 48}" y="110.5" text-anchor="middle" font-family="${MONO}" font-size="9.2" font-weight="700" fill="${pillFg}">${esc(s.step)}</text>
  <text x="${x + 14}" y="136" font-family="${SANS}" font-size="12.5" font-weight="700" fill="#1F1E1D">${esc(s.title)}</text>
  <text x="${x + 14}" y="159" font-family="${SANS}" font-size="10.2" fill="#6B6660">${esc(s.bullets[0])}</text>
  <text x="${x + 14}" y="179" font-family="${SANS}" font-size="10.2" fill="#6B6660">${esc(s.bullets[1])}</text>
  <text x="${x + 14}" y="199" font-family="${SANS}" font-size="10.2" fill="#6B6660">${esc(s.bullets[2])}</text>
  ${arrow}`
    })
    .join('\n')

  const pillarW = 290
  const pillarGap = 17
  const pillarsXml = copy.pillars
    .map((p, i) => {
      const x = 28 + i * (pillarW + pillarGap)
      return `
  <rect x="${x}" y="308" width="${pillarW}" height="104" rx="12" fill="#FFFFFF" stroke="#E8E4DC" stroke-width="1.2"/>
  <rect x="${x + 14}" y="320" width="${Math.max(106, p.badge.length * 6.8 + 18)}" height="19" rx="5" fill="#F5F2EC" stroke="#E5E0D6"/>
  <text x="${x + 22}" y="333" font-family="${MONO}" font-size="9.5" font-weight="600" fill="#B85C3E">${esc(p.badge)}</text>
  <text x="${x + 14}" y="357" font-family="${SANS}" font-size="12" font-weight="700" fill="#1F1E1D">${esc(p.title)}</text>
  <text x="${x + 14}" y="378" font-family="${SANS}" font-size="9.3" fill="#6B6660">${esc(p.lines[0])}</text>
  <text x="${x + 14}" y="396" font-family="${SANS}" font-size="9.3" fill="#6B6660">${esc(p.lines[1])}</text>`
    })
    .join('\n')

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 960 436" width="960" height="436" role="img" aria-label="${esc(copy.aria)}">
  <defs>
    <marker id="arrMuted" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
      <path d="M 0 1.5 L 8.5 5 L 0 8.5 z" fill="#8C7B6B"/>
    </marker>
    <marker id="arrAccent" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
      <path d="M 0 1.5 L 8.5 5 L 0 8.5 z" fill="#D97757"/>
    </marker>
  </defs>

  <rect x="0.75" y="0.75" width="958.5" height="434.5" rx="16" fill="#FAF9F6" stroke="#E8E4DC" stroke-width="1.5"/>

  <text x="28" y="34" font-family="${SANS}" font-size="16" font-weight="700" fill="#1F1E1D">${esc(copy.title)}</text>
  <text x="28" y="55" font-family="${SANS}" font-size="11.5" fill="#6B6660">${esc(copy.subtitle)}</text>

  ${stagesXml}

  <!-- Return Feedback Loop Bar -->
  <path d="M 828 218 L 828 248 Q 828 256 820 256 L 140 256 Q 132 256 132 248 L 132 223" fill="none" stroke="#D97757" stroke-width="1.6" stroke-dasharray="5 4" marker-end="url(#arrAccent)"/>
  <rect x="196" y="242" width="568" height="26" rx="13" fill="#FDF6F2" stroke="#F0D5C8"/>
  <text x="480" y="258.5" text-anchor="middle" font-family="${SANS}" font-size="10.2" font-weight="600" fill="#B85C3E">${esc(copy.loopLabel)}</text>

  <text x="28" y="294" font-family="${SANS}" font-size="13" font-weight="700" fill="#1F1E1D">${esc(copy.pillarsTitle)}</text>
  ${pillarsXml}
</svg>
`
}

// ---------------------------------------------------------------------------
// 4. Bilingual Capability Matrix & Security Overview (960x452 SVG)
// ---------------------------------------------------------------------------

function renderCapabilityMatrixSvg(lang) {
  const zh = lang === 'zh'
  const copy = zh
    ? {
        aria: 'DrawBoard 模块体系、表达式引擎与安全边界',
        title: '版块组件体系、响应式公式与安全边界',
        subtitle: '7 大组件族系共 25 种声明式模块，搭配零副作用表达式求值器与 8 层不可信输入防护',
        leftTitle: '声明式模块目录（7 类 · 25 种）',
        families: [
          ['布局 Layout', 'columns · row · stack · grid', '独立多列流、自适应网格与响应式容器折叠'],
          [
            '结构 Structure',
            'card · steps · divider',
            '嵌套可选卡片、底部/侧栏/内联详情面板与步骤条',
          ],
          [
            '内容 Content',
            'text · heading · kv · list · table · code · chips · callout',
            '可排序表格、键值矩阵、安全富文本与状态标签',
          ],
          [
            '数据图表 Data',
            'stats · progress · chart',
            '指标卡、迷你趋势线、进度环与 6 类主题化图表',
          ],
          [
            '自动图 Diagram',
            'diagram · links',
            '无需手写坐标：4 种流向、6 种节点形状、环路与动态边',
          ],
          [
            '交互控件 Controls',
            'slider · toggle · choice · input · player',
            '驱动实时公式重算与分步高亮动画播放控制',
          ],
          ['双向与扩展 UI', 'actions · html', '发送消息/草稿回传智能体，或挂载沙箱 Canvas 组件'],
        ],
        exprTitle: '{{ expr }} 响应式公式引擎',
        exprSub: '手写分词与 Pratt 解析器 · 无 eval / 属性访问',
        exprCode1: '{{ fixed(rps / replicas, 1) }} rps/实例',
        exprCode2: "{{ env == 'prod' ? replicas * 42 : 0 }} $/月",
        exprNotes: [
          '支持算术、比较、三元与 28 个数学/格式化白名单函数；',
          '独立表达式保留原始布尔/数值类型，混排自动格式化。',
        ],
        secTitle: '不可信模型输出防护（Defense in Depth）',
        secItems: [
          ['JSON 与步骤截断配额', '默认 256 KB / 600 模块，每步表达式与长行解析严格限界'],
          ['纯 React 元素渲染', '严禁 dangerouslySetInnerHTML，原始 HTML 仅作纯文本'],
          ['默认关闭自定义 HTML', 'allowHtml 默认 false 且故障闭合；开启时运行于不透明源 CSP 帧'],
          ['发送与外链强制确认', '声明式 send 与组件消息均先展示完整待发文本，确认后才提交'],
        ],
      }
    : {
        aria: 'DrawBoard Block Taxonomy, Reactive Expressions & Security Model',
        title: 'Block Taxonomy, Reactive Expressions & Security Model',
        subtitle:
          '25 declarative block types across 7 families, paired with a pure expression engine and 8-layer defense in depth',
        leftTitle: 'Declarative Block Catalog (7 Families · 25 Types)',
        families: [
          [
            'Layout',
            'columns · row · stack · grid',
            'Independent column stacks, responsive grids & container queries',
          ],
          [
            'Structure',
            'card · steps · divider',
            'Nested selectable cards, bottom/side/inline details & steppers',
          ],
          [
            'Content',
            'text · heading · kv · list · table · code · chips · callout',
            'Sortable tables, key-value grids, safe Markdown & callouts',
          ],
          [
            'Metrics & Charts',
            'stats · progress · chart',
            'KPI sparklines, progress rings & 6 themed chart kinds',
          ],
          [
            'Auto Diagrams',
            'diagram · links',
            'Coordinate-free layout: 4 directions, 6 shapes, cycles & live edges',
          ],
          [
            'Live Controls',
            'slider · toggle · choice · input · player',
            'Drives reactive {{ expr }} updates and step-by-step playback',
          ],
          [
            'Actions & Custom',
            'actions · html',
            'Replies or drafts back to agent, plus sandboxed Canvas widgets',
          ],
        ],
        exprTitle: '{{ expr }} Reactive Formula Engine',
        exprSub: 'Hand-written Pratt parser · No eval or property access',
        exprCode1: '{{ fixed(rps / replicas, 1) }} rps/pod',
        exprCode2: "{{ env == 'prod' ? replicas * 42 : 0 }} $/mo",
        exprNotes: [
          'Supports arithmetic, ternaries & 28 whitelisted helpers;',
          'standalone expressions preserve native scalar types.',
        ],
        secTitle: 'Untrusted Model Output Protection',
        secItems: [
          [
            'Bounded Quotas & Clips',
            '256 KB / 600 blocks cap; linear heading & per-step expr clips',
          ],
          ['Pure React Rendering', 'Zero dangerouslySetInnerHTML; raw HTML in text stays literal'],
          [
            'Fail-Closed Opt-In HTML',
            'allowHtml defaults to false; opt-in uses opaque CSP sandbox',
          ],
          [
            'Mandatory Send Preview',
            'Declarative & widget sends show exact full text before confirm',
          ],
        ],
      }

  const rowsXml = copy.families
    .map(([fam, types, desc], i) => {
      const y = 104 + i * 46
      const bg = i % 2 === 1 ? '#FAF9F6' : '#FFFFFF'
      const border = i % 2 === 1 ? '#ECE8DF' : '#E8E4DC'
      return `
  <rect x="40" y="${y}" width="532" height="40" rx="8" fill="${bg}" stroke="${border}"/>
  <text x="52" y="${y + 16.5}" font-family="${SANS}" font-size="10.4" font-weight="700" fill="#1F1E1D">${esc(fam)}</text>
  <text x="560" y="${y + 16.5}" text-anchor="end" font-family="${MONO}" font-size="9.1" font-weight="600" fill="#B85C3E">${esc(types)}</text>
  <text x="52" y="${y + 32.5}" font-family="${SANS}" font-size="9.6" fill="#6B6660">${esc(desc)}</text>`
    })
    .join('\n')

  const secXml = copy.secItems
    .map(([head, body], i) => {
      const y = 264 + i * 40
      const highlight = i === 2
      return `
  <rect x="610" y="${y}" width="310" height="35" rx="7" fill="${highlight ? '#FDF6F2' : '#FAF9F6'}" stroke="${highlight ? '#F0D5C8' : '#ECE8DF'}"/>
  <text x="620" y="${y + 14.5}" font-family="${SANS}" font-size="10" font-weight="700" fill="${highlight ? '#B85C3E' : '#1F1E1D'}">${esc(head)}</text>
  <text x="620" y="${y + 28.5}" font-family="${SANS}" font-size="9.2" fill="#6B6660">${esc(body)}</text>`
    })
    .join('\n')

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 960 452" width="960" height="452" role="img" aria-label="${esc(copy.aria)}">
  <rect x="0.75" y="0.75" width="958.5" height="450.5" rx="16" fill="#FAF9F6" stroke="#E8E4DC" stroke-width="1.5"/>

  <text x="28" y="34" font-family="${SANS}" font-size="16" font-weight="700" fill="#1F1E1D">${esc(copy.title)}</text>
  <text x="28" y="55" font-family="${SANS}" font-size="11.5" fill="#6B6660">${esc(copy.subtitle)}</text>

  <!-- Left Panel: Block Taxonomy -->
  <rect x="28" y="72" width="556" height="360" rx="12" fill="#FFFFFF" stroke="#E8E4DC"/>
  <text x="42" y="94" font-family="${SANS}" font-size="12.5" font-weight="700" fill="#1F1E1D">${esc(copy.leftTitle)}</text>
  ${rowsXml}

  <!-- Right Top Panel: Expression Engine -->
  <rect x="598" y="72" width="334" height="152" rx="12" fill="#FFFFFF" stroke="#E8E4DC"/>
  <text x="612" y="94" font-family="${SANS}" font-size="12.5" font-weight="700" fill="#1F1E1D">${esc(copy.exprTitle)}</text>
  <text x="612" y="111" font-family="${SANS}" font-size="9.8" fill="#6B6660">${esc(copy.exprSub)}</text>
  <rect x="612" y="121" width="306" height="46" rx="8" fill="#FAF9F6" stroke="#ECE8DF"/>
  <text x="622" y="139" font-family="${MONO}" font-size="9.6" font-weight="600" fill="#B85C3E">${esc(copy.exprCode1)}</text>
  <text x="622" y="157" font-family="${MONO}" font-size="9.6" font-weight="600" fill="#2E6F65">${esc(copy.exprCode2)}</text>
  <text x="612" y="186" font-family="${SANS}" font-size="9.4" fill="#6B6660">${esc(copy.exprNotes[0])}</text>
  <text x="612" y="203" font-family="${SANS}" font-size="9.4" fill="#6B6660">${esc(copy.exprNotes[1])}</text>

  <!-- Right Bottom Panel: Security Model -->
  <rect x="598" y="234" width="334" height="198" rx="12" fill="#FFFFFF" stroke="#E8E4DC"/>
  <text x="612" y="255" font-family="${SANS}" font-size="12.2" font-weight="700" fill="#1F1E1D">${esc(copy.secTitle)}</text>
  ${secXml}
</svg>
`
}

// ---------------------------------------------------------------------------
// 5. Headless Chromium Rasterizer (icon-256.png, social-preview.png, showcase)
// ---------------------------------------------------------------------------

function findBrowser() {
  if (process.env.CHROME_PATH && existsSync(process.env.CHROME_PATH)) return process.env.CHROME_PATH
  const candidates = []
  if (process.platform === 'win32') {
    for (const base of [
      process.env.PROGRAMFILES,
      process.env['PROGRAMFILES(X86)'],
      process.env.LOCALAPPDATA,
    ]) {
      if (!base) continue
      candidates.push(
        join(base, 'Google/Chrome/Application/chrome.exe'),
        join(base, 'Microsoft/Edge/Application/msedge.exe'),
        join(base, 'Chromium/Application/chrome.exe'),
      )
    }
  } else if (process.platform === 'darwin') {
    candidates.push(
      '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
      '/Applications/Chromium.app/Contents/MacOS/Chromium',
      '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
    )
  } else {
    for (const name of [
      'google-chrome',
      'google-chrome-stable',
      'chromium',
      'chromium-browser',
      'microsoft-edge',
    ]) {
      for (const dir of (process.env.PATH ?? '').split(delimiter)) {
        if (dir) candidates.push(join(dir, name))
      }
    }
  }
  return candidates.find((p) => existsSync(p)) ?? null
}

async function withBrowser(fn) {
  const bin = findBrowser()
  if (!bin) {
    console.warn('No Chromium-based browser found; skipping PNG rasterization.')
    return
  }
  const userData = mkdtempSync(join(tmpdir(), 'drawboard-assets-'))
  const child = spawn(
    bin,
    [
      '--headless=new',
      '--disable-gpu',
      '--no-sandbox',
      '--hide-scrollbars',
      '--mute-audio',
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-extensions',
      '--force-color-profile=srgb',
      `--user-data-dir=${userData}`,
      '--remote-debugging-port=0',
      'about:blank',
    ],
    { stdio: ['ignore', 'ignore', 'pipe'] },
  )
  try {
    const endpoint = await new Promise((resolveEndpoint, reject) => {
      let buf = ''
      const timer = setTimeout(() => reject(new Error('browser launch timed out')), 20_000)
      child.stderr.on('data', (chunk) => {
        buf += chunk
        const m = /DevTools listening on (ws:\/\/\S+)/.exec(buf)
        if (m) {
          clearTimeout(timer)
          resolveEndpoint(m[1])
        }
      })
      child.once('error', reject)
      child.once('exit', (code) => reject(new Error(`browser exited (${code})`)))
    })
    const socket = new WebSocket(endpoint)
    await new Promise((res, rej) => {
      socket.addEventListener('open', res, { once: true })
      socket.addEventListener('error', rej, { once: true })
    })
    let seq = 0
    const pending = new Map()
    socket.addEventListener('message', (ev) => {
      const msg = JSON.parse(String(ev.data))
      if (msg.id !== undefined && pending.has(msg.id)) {
        const p = pending.get(msg.id)
        pending.delete(msg.id)
        if (msg.error) p.reject(new Error(msg.error.message))
        else p.resolve(msg.result)
      }
    })
    const send = (method, params = {}, sessionId) => {
      const id = ++seq
      socket.send(JSON.stringify({ id, method, params, sessionId }))
      return new Promise((resolve, reject) => pending.set(id, { resolve, reject }))
    }
    const { targetId } = await send('Target.createTarget', { url: 'about:blank' })
    const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true })
    await send('Page.enable', {}, sessionId)
    await fn({ send, sessionId })
    socket.close()
  } finally {
    child.removeAllListeners('exit')
    child.kill()
    await new Promise((r) => setTimeout(r, 250))
    try {
      rmSync(userData, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
    } catch {
      /* ignore locked temp dir */
    }
  }
}

async function captureHtml(
  { send, sessionId },
  html,
  { width, height, scale = 2, transparent = false },
) {
  await send(
    'Emulation.setDeviceMetricsOverride',
    { width, height, deviceScaleFactor: scale, mobile: false },
    sessionId,
  )
  await send(
    'Emulation.setDefaultBackgroundColorOverride',
    transparent
      ? { color: { r: 0, g: 0, b: 0, a: 0 } }
      : { color: { r: 250, g: 249, b: 246, a: 1 } },
    sessionId,
  )
  const { frameTree } = await send('Page.getFrameTree', {}, sessionId)
  await send('Page.setDocumentContent', { frameId: frameTree.frame.id, html }, sessionId)
  await new Promise((r) => setTimeout(r, 350))
  const { data } = await send(
    'Page.captureScreenshot',
    { format: 'png', clip: { x: 0, y: 0, width, height, scale: 1 } },
    sessionId,
  )
  return Buffer.from(data, 'base64')
}

function pngDataUrl(relPath) {
  const bytes = readFileSync(join(ROOT, relPath))
  return `data:image/png;base64,${bytes.toString('base64')}`
}

function buildShowcaseHtml(lang) {
  const zh = lang === 'zh'
  const header = zh
    ? '真实渲染看板示例（亮色 / 暗色自适应宿主主题）'
    : 'Real Rendered Boards (Light & Dark Host Theme Sync)'
  const sub = zh
    ? '同一份声明式 JSON 在对话中直接渲染为可点击详情、实时计算与分步播放视图'
    : 'Declarative JSON specs rendered directly inside the conversation with live state and details'
  const items = zh
    ? [
        [
          '架构模块浏览器（亮色）',
          'tabs · columns · card · links',
          'docs/assets/screens/architecture-explorer-light.png',
          false,
        ],
        [
          '指标与趋势仪表盘（暗色）',
          'stats · progress · chart · table',
          'docs/assets/screens/dashboard-dark.png',
          true,
        ],
        [
          '实时容量计算器（亮色）',
          'slider · choice · {{ expr }}',
          'docs/assets/screens/calculator-light.png',
          false,
        ],
        [
          '分步流水线播放器（暗色）',
          'player · steps · diagram',
          'docs/assets/screens/pipeline-animation-dark.png',
          true,
        ],
      ]
    : [
        [
          'Architecture Explorer (Light)',
          'tabs · columns · card · links',
          'docs/assets/screens/architecture-explorer-light.png',
          false,
        ],
        [
          'Reliability Dashboard (Dark)',
          'stats · progress · chart · table',
          'docs/assets/screens/dashboard-dark.png',
          true,
        ],
        [
          'Live Capacity Calculator (Light)',
          'slider · choice · {{ expr }}',
          'docs/assets/screens/calculator-light.png',
          false,
        ],
        [
          'Step-Through Pipeline (Dark)',
          'player · steps · diagram',
          'docs/assets/screens/pipeline-animation-dark.png',
          true,
        ],
      ]

  const cards = items
    .map(
      ([title, tag, file, dark]) => `
      <div class="card">
        <div class="card-head">
          <span class="card-title">${esc(title)}</span>
          <span class="card-tag">${esc(tag)}</span>
        </div>
        <div class="shot ${dark ? 'shot-dark' : ''}">
          <img src="${pngDataUrl(file)}" alt="${esc(title)}" />
        </div>
      </div>`,
    )
    .join('\n')

  return `<!doctype html><html><head><meta charset="utf-8"><style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      width: 960px; height: 616px; padding: 22px 26px;
      background: #FAF9F6; color: #1F1E1D;
      border: 1.5px solid #E8E4DC; border-radius: 16px;
      font-family: ${SANS}; overflow: hidden;
    }
    .top { margin-bottom: 14px; }
    .top h1 { font-size: 16px; font-weight: 700; color: #1F1E1D; margin-bottom: 4px; }
    .top p { font-size: 11.5px; color: #6B6660; }
    .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; }
    .card {
      background: #FFFFFF; border: 1px solid #E5E0D6; border-radius: 12px;
      padding: 10px 12px; display: flex; flex-direction: column; gap: 8px;
    }
    .card-head { display: flex; align-items: center; justify-content: space-between; }
    .card-title { font-size: 11.5px; font-weight: 700; color: #1F1E1D; }
    .card-tag {
      font-family: ${MONO}; font-size: 9.2px; font-weight: 600;
      color: #B85C3E; background: #FDF6F2; border: 1px solid #F0D5C8;
      padding: 2px 7px; border-radius: 5px;
    }
    .shot {
      height: 218px; border-radius: 8px; overflow: hidden;
      border: 1px solid #ECE8DF; background: #FAF9F5; padding: 4px 4px 0;
    }
    .shot-dark { background: #1E1D1B; border-color: #383530; }
    .shot img { width: 100%; height: auto; display: block; border-radius: 5px 5px 0 0; }
  </style></head><body>
    <div class="top"><h1>${esc(header)}</h1><p>${esc(sub)}</p></div>
    <div class="grid">${cards}</div>
  </body></html>`
}

function buildSocialPreviewHtml(iconSvg) {
  const iconB64 = `data:image/svg+xml;base64,${Buffer.from(iconSvg, 'utf8').toString('base64')}`
  const shotLight = pngDataUrl('docs/assets/screens/architecture-explorer-light.png')
  return `<!doctype html><html><head><meta charset="utf-8"><style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      width: 1280px; height: 640px; padding: 56px 64px;
      background: radial-gradient(circle at 82% 20%, rgba(217,119,87,0.16), transparent 52%), #FAF9F6;
      color: #1F1E1D; font-family: ${SANS};
      display: flex; align-items: center; justify-content: space-between; gap: 48px;
      border: 12px solid #EFECE6;
    }
    .left { flex: 0 0 568px; display: flex; flex-direction: column; gap: 20px; }
    .pill {
      align-self: flex-start; font-family: ${MONO}; font-size: 13px; font-weight: 700;
      letter-spacing: 0.6px; color: #B85C3E; background: rgba(217,119,87,0.13);
      padding: 6px 14px; border-radius: 999px;
    }
    .brand { display: flex; align-items: center; gap: 18px; }
    .brand img { width: 76px; height: 76px; }
    .brand h1 { font-size: 56px; font-weight: 800; letter-spacing: -1.4px; color: #1F1E1D; }
    .desc { font-size: 21px; line-height: 1.52; color: #57524C; }
    .tags { display: flex; flex-wrap: nowrap; gap: 8px; margin-top: 6px; }
    .tag {
      font-family: ${MONO}; font-size: 12px; font-weight: 600; color: #4A4641;
      background: #FFFFFF; border: 1.5px solid #E4DFD5; padding: 6px 11px; border-radius: 8px;
      white-space: nowrap;
    }
    .right {
      flex: 1; background: #FFFFFF; border: 1.5px solid #E2DDD3;
      border-radius: 18px; padding: 12px; box-shadow: 0 18px 44px rgba(31,30,29,0.08);
      overflow: hidden;
    }
    .right img { width: 100%; height: auto; display: block; border-radius: 10px; }
  </style></head><body>
    <div class="left">
      <div class="pill">DEEPSEEK HARNESS PLUGIN · dsh-drawboard</div>
      <div class="brand">
        <img src="${iconB64}" alt="DrawBoard" />
        <h1>DrawBoard</h1>
      </div>
      <p class="desc">对话内原生可交互看板：多标签架构地图、自动布局流程图、实时公式计算器与双向回传操作。</p>
      <div class="tags">
        <span class="tag">draw_board tool</span>
        <span class="tag">25 block types</span>
        <span class="tag">{{ expr }} engine</span>
        <span class="tag">CSP sandbox</span>
      </div>
    </div>
    <div class="right"><img src="${shotLight}" alt="DrawBoard preview" /></div>
  </body></html>`
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

mkdirSync(ASSETS_DIR, { recursive: true })
mkdirSync(GITHUB_DIR, { recursive: true })

const iconSvg = renderIconSvg()
const svgs = [
  [join(ROOT, 'icon.svg'), iconSvg],
  [join(ASSETS_DIR, 'hero-banner.svg'), renderHeroBannerSvg('zh')],
  [join(ASSETS_DIR, 'hero-banner.en.svg'), renderHeroBannerSvg('en')],
  [join(ASSETS_DIR, 'architecture-flow.svg'), renderArchitectureFlowSvg('zh')],
  [join(ASSETS_DIR, 'architecture-flow.en.svg'), renderArchitectureFlowSvg('en')],
  [join(ASSETS_DIR, 'capability-matrix.svg'), renderCapabilityMatrixSvg('zh')],
  [join(ASSETS_DIR, 'capability-matrix.en.svg'), renderCapabilityMatrixSvg('en')],
]

for (const [path, content] of svgs) {
  writeFileSync(path, content, 'utf8')
  console.log(`wrote ${path.slice(ROOT.length + 1)} (${Buffer.byteLength(content)} B)`)
}

if (!process.argv.includes('--svg-only')) {
  await withBrowser(async (ctx) => {
    const iconHtml = `<!doctype html><html><body style="margin:0;width:256px;height:256px;background:transparent;display:flex;align-items:center;justify-content:center">${iconSvg.replace('width="128" height="128"', 'width="256" height="256"')}</body></html>`
    const iconPng = await captureHtml(ctx, iconHtml, {
      width: 256,
      height: 256,
      scale: 1,
      transparent: true,
    })
    writeFileSync(join(ASSETS_DIR, 'icon-256.png'), iconPng)
    console.log(`wrote docs/assets/icon-256.png (${iconPng.length} B)`)

    const showcaseZh = await captureHtml(ctx, buildShowcaseHtml('zh'), {
      width: 960,
      height: 616,
      scale: 2,
    })
    writeFileSync(join(ASSETS_DIR, 'board-showcase.png'), showcaseZh)
    console.log(`wrote docs/assets/board-showcase.png (${showcaseZh.length} B)`)

    const showcaseEn = await captureHtml(ctx, buildShowcaseHtml('en'), {
      width: 960,
      height: 616,
      scale: 2,
    })
    writeFileSync(join(ASSETS_DIR, 'board-showcase.en.png'), showcaseEn)
    console.log(`wrote docs/assets/board-showcase.en.png (${showcaseEn.length} B)`)

    const socialPng = await captureHtml(ctx, buildSocialPreviewHtml(iconSvg), {
      width: 1280,
      height: 640,
      scale: 1,
    })
    writeFileSync(join(GITHUB_DIR, 'social-preview.png'), socialPng)
    console.log(`wrote .github/social-preview.png (${socialPng.length} B)`)

    const previewIdx = process.argv.indexOf('--preview-dir')
    if (previewIdx !== -1 && process.argv[previewIdx + 1]) {
      const previewDir = resolve(process.argv[previewIdx + 1])
      mkdirSync(previewDir, { recursive: true })
      for (const [svgPath, svgText] of svgs.slice(1)) {
        const hMatch = /height="(\d+)"/.exec(svgText)
        const height = hMatch ? Number(hMatch[1]) : 400
        const buf = await captureHtml(
          ctx,
          `<!doctype html><html><body style="margin:0;background:#fff">${svgText}</body></html>`,
          { width: 960, height, scale: 2 },
        )
        const outName = `${svgPath.split(/[\\/]/).pop()}.png`
        writeFileSync(join(previewDir, outName), buf)
      }
    }
  })
}
