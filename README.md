![DrawBoard — DeepSeek Harness 对话内交互看板插件](docs/assets/hero-banner.svg)

<div align="center">

[![version](https://img.shields.io/badge/version-0.1.0-D97757?style=flat-square)](package.json)
[![dsh](https://img.shields.io/badge/dsh-%3E%3D0.2.1--rc.1-B85C3E?style=flat-square)](https://github.com/deepseek-ai/deepseek-harness)
[![Node](https://img.shields.io/badge/node-%3E%3D22.0.0-2E6F65?style=flat-square)](https://nodejs.org)
[![License: MIT](https://img.shields.io/badge/license-MIT-57524C?style=flat-square)](LICENSE)

**简体中文** · [English](README.en.md)

[为什么使用 DrawBoard](#为什么使用-drawboard) · [工作流程](#工作流程) · [组件体系](#组件体系与实时表达式) · [快速开始](#快速开始) · [配置说明](#配置说明) · [安全模型](#安全模型) · [开发指南](#开发指南)

</div>

---

**DrawBoard (`dsh-drawboard`)** 是面向 [DeepSeek Harness (`dsh`)](https://github.com/deepseek-ai/deepseek-harness) 的对话内原生交互看板插件。插件为智能体注册声明式 **`draw_board`** 工具与按需加载的 **`drawboard`** 编写技能，让模型不再局限于回复静态长文本，而是直接在会话流中生成可探索的多标签架构地图、自动布局流程图、实时公式计算器、数据对比仪表盘，以及能将用户操作直接回传给智能体的双向决策面板。

---

## 为什么使用 DrawBoard

纯文本擅长线性推理，但难以承载复杂系统结构探索、多维参数联动或交互式决策。DrawBoard 将可视化与双向操作留在当前对话内：

| 常见场景痛点                     | 传统纯文本 / 独立生成网页                            | 开启 DrawBoard 后                                                      |
| -------------------------------- | ---------------------------------------------------- | ---------------------------------------------------------------------- |
| **复杂系统结构难以线性阅读**     | 长篇列表堆砌，或需手动复制到外部绘图工具，打断上下文 | 多标签视图、嵌套可选卡片、动态连线与点击展开的底部/侧边详情面板        |
| **参数推演需反复追问重算**       | 每次调整假设都要重新发送提示词等待模型计算           | 滑块、开关、单多选控件驱动安全 `{{ expr }}` 公式与图表实时联动重算     |
| **静态展示缺少决策回传闭环**     | 看完分析后仍需手写长句告诉模型下一步选择             | `actions` 按钮在预览完整待发送文本并确认后直接回传下一条消息或填入草稿 |
| **临时生成独立网页笨重且有风险** | 需额外启动本地服务或安装依赖，且脚本与网络边界不可控 | 纯 JSON 描述随标准会话日志持久化，零运行时依赖 + 默认关闭自定义 HTML   |

---

## 工作流程

![DrawBoard 真实渲染看板示例（亮色与暗色宿主主题自适应）](docs/assets/board-showcase.png)

![DrawBoard 工作流程与双端渲染架构](docs/assets/architecture-flow.svg)

- **标准会话日志单事实源**：完整看板描述保存在 `draw_board` 工具调用参数中，不引入私有会话事件类型，页面刷新、历史恢复（`resume`）、会话分叉（`fork`）与导出均可原样重放。
- **流式实时预览与回合后固定双视图**：当前回合执行期间，工具调用行实时渲染看板；回合结束后，完整看板自动固定在回答下方，不被工具折叠组收起，并保留当前标签页、选中项与控件状态。
- **前后端同构零依赖核心**：`src/shared/` 同时运行于 Node 宿主与浏览器客户端，保证版块归一化校验、表达式求值、受限富文本解析与确定性分层图布局完全一致。
- **宿主主题同步与无障碍交互**：所有组件自动继承 `dsh` 的 `--dsw-alias-*` 亮/暗色主题令牌，支持窄容器自动折叠、系统减少动态效果（`prefers-reduced-motion`）与完整键盘焦点操作。

---

## 组件体系与实时表达式

![DrawBoard 版块组件体系、响应式公式与安全边界](docs/assets/capability-matrix.svg)

完整版块语法规范详见 **[docs/SPEC.md](docs/SPEC.md)**，场景化设计配方见 **[docs/GUIDE.md](docs/GUIDE.md)**，13 个可直接运行的完整看板示例位于 **[`examples/`](examples/)**。

### 1. 一次调用生成可探索架构图

`draw_board` 的参数即为声明式看板 JSON：

```json
{
  "title": "订单结算服务",
  "subtitle": "点击卡片查看模块职责",
  "blocks": [
    {
      "type": "row",
      "children": [
        {
          "type": "card",
          "id": "client",
          "title": "客户端",
          "badge": "HTTPS",
          "detail": "发起带幂等键的签名结算请求。"
        },
        {
          "type": "card",
          "id": "api",
          "title": "结算网关",
          "badge": "无状态",
          "tone": "blue",
          "detail": "完成鉴权、限流与价格校验路由。"
        },
        {
          "type": "card",
          "id": "db",
          "title": "主数据库",
          "badge": "Postgres",
          "tone": "green",
          "detail": "持久化订单状态机与账务流水。"
        }
      ]
    }
  ],
  "links": [
    { "from": "client", "to": "api", "animated": true },
    { "from": "api", "to": "db", "animated": true }
  ]
}
```

### 2. 响应式公式与双向回传操作

变量来自顶层 `state` 与交互控件，文本及动态属性可通过 `{{ … }}` 实时求值，并通过 `actions` 将决策回传给智能体：

```json
{
  "title": "选择发布策略",
  "state": { "strategy": "canary", "replicas": 4 },
  "blocks": [
    {
      "type": "slider",
      "id": "replicas",
      "label": "实例副本数",
      "min": 1,
      "max": 12,
      "step": 1
    },
    {
      "type": "choice",
      "id": "strategy",
      "label": "发布模式",
      "options": ["canary", "blue-green"]
    },
    {
      "type": "actions",
      "items": [
        {
          "label": "确认执行",
          "primary": true,
          "send": "采用 {{ strategy }} 策略发布，目标副本数设为 {{ replicas }}。"
        },
        {
          "label": "补充说明后发送",
          "draft": "计划将 {{ strategy }}（{{ replicas }} 副本）调整为："
        }
      ]
    }
  ]
}
```

---

## 快速开始

### 环境要求

- Node.js `>= 22.0.0`
- `@deepseek-ai/dsh` `>= 0.2.1-rc.1 < 0.3.0`

### 1. 安装插件

#### 方式一：通过 npm 安装（推荐）

- **DSH Desktop 客户端**：打开侧边栏 **插件 → 添加插件**，输入 `dsh-drawboard` 并点击安装启用。
- **DSH Web / CLI Profile**：

```sh
# 安装到目标 dsh profile（如 web）
dsh plugin --profile web add dsh-drawboard
```

> 提示：安装完成后请刷新已打开的 DSH Web 会话页面以加载客户端渲染模块；`dsh plugin --profile web` 仅作用于 `web` profile，Desktop 端请直接通过应用内「插件 → 添加插件」安装。

#### 方式二：从源码本地构建安装（开发与调试）

```sh
git clone https://github.com/chengyuchen1037/DrawBoard.git
cd DrawBoard
npm install && npm run build

# 链接安装到目标 dsh profile（如 web）
dsh plugin --profile web add .
```

如需卸载插件，可在客户端「插件」页移除，或执行：

```sh
dsh plugin --profile web remove dsh-drawboard
```

### 2. 触发与使用

| 使用方式             | 操作说明                                                                                                               |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| **自然语言直接描述** | 直接要求智能体「画出当前仓库的可点击架构图」「做一个带滑块的容量与成本计算器」或「用仪表盘对比三种方案并给我选择按钮」 |
| **斜杠技能命令**     | 在对话框输入 `/drawboard` 显式为模型加载完整版块语法与布局配方指南                                                     |
| **双向决策回传**     | 在渲染出的看板中点击卡片查看详情、拖动控件试算参数，点击动作按钮预览完整文本并确认发送或填入输入框草稿                 |

---

## 配置说明

可在 `cordis.patch.yml` 的 `id: drawboard` 下按需调整以下配置项（注意：`examples/html-canvas.json` 与 `examples/kitchen-sink.json` 含 `html` 模块，需开启 `allowHtml: true` 才会渲染）：

| 配置项         | 类型      |   默认值 | 说明                                                                                                           |
| -------------- | --------- | -------: | -------------------------------------------------------------------------------------------------------------- |
| `skill`        | `boolean` |   `true` | 是否注册面向模型的按需加载 `drawboard` 编写技能                                                                |
| `allowHtml`    | `boolean` |  `false` | 是否允许沙箱化自定义 `html` 模块（默认关闭且故障闭合；开启前请先阅读 [SECURITY.md](SECURITY.md)）              |
| `subagents`    | `boolean` |   `true` | 是否向子智能体暴露 `draw_board` 工具与 `drawboard` 技能（设为 `false` 可在子智能体中隐藏两者以减少上下文消耗） |
| `maxSpecBytes` | `integer` | `262144` | 单个看板允许的最大 UTF-8 JSON 字节数（有效范围 `4096`–`2000000`）                                              |
| `maxBlocks`    | `integer` |    `600` | 单个看板允许的最大模块总数（有效范围 `10`–`2000`）                                                             |

配置示例：

```yaml
- id: drawboard
  name: dsh-drawboard
  config:
    skill: true
    allowHtml: false
    subagents: true
    maxSpecBytes: 262144
    maxBlocks: 600
```

---

## 安全模型

DrawBoard 将模型生成的所有版块数据与自定义组件代码视为不可信输入（详见 **[SECURITY.md](SECURITY.md)**）：

| 防护面                  | 安全机制                                                                                                                                                                                                                                   |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **声明式版块**          | 纯 JSON 结构校验与大小/深度限额；全部渲染为 React 元素，绝不注入原始 HTML                                                                                                                                                                  |
| **表达式引擎**          | 手写分词器与 Pratt 解析器；每步求值严格截断长度，无 `eval`、`Function`、属性访问或原型链遍历                                                                                                                                               |
| **受限富文本**          | 独立微型 Markdown AST（长行标题线性降级保护）；仅放行绝对 `http(s):` / `mailto:` 链接，原始 HTML 按纯文本展示                                                                                                                              |
| **声明式发送确认**      | 带 `send` 的动作按钮点击后强制展开确认栏并完整显示待发送文本，再次点击确认才提交（防止按钮标题伪装提示词注入）                                                                                                                             |
| **默认关闭自定义 HTML** | `allowHtml` 默认 `false`（异常值与未就绪配置一律按 `false` 处理）；开启后运行于不透明源 `<iframe sandbox="allow-scripts">`，CSP 阻断 `fetch`、图片、表单与子框架，但无法阻止脚本自导航、`WebRTC` 或 `dns-prefetch`，请仅在受信任输入下开启 |
| **组件消息与跳转拦截**  | 校验消息来源与速率上限；组件发起 `send` 与 `open` 均须宿主界面确认（`draft` 仅填入输入框草稿）；二次加载立即停用组件                                                                                                                       |

---

## 开发指南

克隆仓库进行开发时，请先启用提交前隐私扫描钩子（详见 [AGENT.md](AGENT.md)）：

```sh
git config core.hooksPath .githooks
```

常用命令：

```sh
npm run check          # 客户端构建 + 全量单测/模糊测试/文档与资产校验 + 格式检查 + 隐私扫描
npm test               # 运行完整 Vitest 测试套件（Node + jsdom + 生产打包冒烟）
npm run build          # 构建前端模块产物 dist/client.js
npm run assets         # 重新生成 icon.svg、双语 SVG 图表、展示拼图与社交预览卡

# 使用真实渲染器与本地 Chromium 将示例看板导出为亮/暗色高清截图
node scripts/preview.mjs examples/ --theme both --out tmp/shots
```

### 目录结构

```text
DrawBoard/
├── src/
│   ├── host/          # 宿主插件入口：draw_board 工具、配置解析、按需技能与公开只读路由
│   ├── shared/        # 前后端同构零依赖核心：归一化校验、表达式求值、富文本与分层图布局
│   └── client/        # 浏览器渲染器：25 种主题化模块、连线测量、沙箱桥接与会话挂载
├── skill/             # 面向模型按需加载的编写技能（SKILL.md）
├── examples/          # 13 个覆盖架构图、仪表盘、计算器、流程动画与自定义画布的可运行示例
├── docs/              # DSH 插件详情文档（DETAIL*.md）、规范（SPEC/GUIDE/ARCHITECTURE）与视觉资源
├── locale/            # DSH 插件页中英双语展示元数据（en.json / zh.json）
├── scripts/           # 客户端打包、双语视觉资产生成、无头浏览器预览与隐私扫描脚本
├── test/              # 单元、模糊、无障碍、安全沙箱、文档示例与 SVG 资产校验测试
├── icon.svg           # 插件图标
├── screenshots.json   # 插件市场详情页轮播截图声明
├── AGENT.md           # 仓库开发与入库规范
└── cordis.patch.yml   # dsh 插件声明
```

---

## 许可证

本项目基于 [MIT License](LICENSE) 开源。
