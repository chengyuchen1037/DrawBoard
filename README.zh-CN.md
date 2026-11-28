<p align="center">
  <img src="docs/assets/banner.svg" alt="DrawBoard" width="960" />
</p>

<p align="center">
  <strong>让 DSH 智能体直接在对话里绘制可交互的版块、架构图和动画 UI。</strong>
</p>

<p align="center">
  <a href="https://github.com/hairen-org/DrawBoard/actions/workflows/ci.yml"><img src="https://github.com/hairen-org/DrawBoard/actions/workflows/ci.yml/badge.svg" alt="CI" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue.svg" alt="MIT 许可证" /></a>
  <img src="https://img.shields.io/badge/node-%E2%89%A5%2020-339933?logo=nodedotjs&logoColor=white" alt="Node 20+" />
  <img src="https://img.shields.io/badge/DeepSeek-Harness_插件-d97757" alt="DeepSeek Harness 插件" />
</p>

<p align="center"><a href="README.md">English</a> · 简体中文</p>

---

DrawBoard 为 [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness)（DSH）添加原生 **`draw_board`** 工具。模型不再只能回复一段文字，还可以给你一个**可以操作的界面**：带标签页的模块地图、动画请求流程、实时容量计算器、对比仪表盘，或者一个能把选择回传给智能体的决策表单。

所有版块都使用紧凑的 JSON 描述。Host 负责校验，Web 客户端按当前主题渲染，完整内容保存在会话日志中。无需另起服务，也不需要安装模型生成的应用程序。

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/screens/architecture-explorer-dark.png" />
    <img src="docs/assets/screens/architecture-explorer-light.png" alt="带可选择卡片和详情面板的架构浏览器" width="920" />
  </picture>
  <br />
  <sub>由真实 DrawBoard 渲染器生成；预览页对宿主主题变量做了近似处理。</sub>
</p>

## 为什么需要 DrawBoard？

文字适合解释推理，却不适合探索系统或比较多个选项。把模型答案复制到绘图工具会打断工作流；为了解释一个结构而生成独立 Web 应用又过于笨重。

DrawBoard 把交互留在对话里：

- **对模型**：一个声明式工具、宽容但明确的校验，以及按需加载的 `drawboard` 技能和示例。
- **对用户**：可点击详情、标签页、表单、图表、动画流程，以及能继续对话的按钮。
- **对管理者**：零运行时依赖、自定义组件无网络权限，并有清晰的安全边界。

## 功能

### 可探索，而不是只能滚动阅读

- **可选择卡片**：图标、色调、徽标、状态点和嵌套子卡片。
- **详情面板**：位于下方、侧边或卡片内部；详情中还能嵌套其他模块。
- **标签页**、可排序表格、键值网格、列表、代码、提示框、标签和步骤条。
- **卡片连线**：支持文字、实线/虚线/点线和流动动画。

### 解释结构与变化

- **自动布局图**：只需节点和边，无需坐标；支持四种方向、六种节点形状、环、自环和平行边。
- **实时数据视图**：指标、迷你趋势线、进度条/圆环，以及柱状、横向柱状、折线、面积、饼图和环形图。
- **逐步动画**：播放/暂停/拖动播放器可以驱动高亮、显隐和状态变化。

### 让对话变成双向交互

- **控件**：滑块、开关、选项和输入框，可直接参与安全的 `{{ 表达式 }}`。
- **动作按钮**：把组合后的文字发给智能体、填入输入框、更新本地状态或选中某个条目。
- 直播视图转为固定视图后，标签页、选择和变量状态仍会保留。

### 必要时完全自定义

沙箱化的 **`html`** 模块支持 Canvas 动画、仿真和小型自定义组件。它是补充能力，而不是默认方式：声明式模块天然适配主题、支持键盘操作，并具有更小的攻击面。

## 安装

DrawBoard 以 DSH bundle 形式分发，目前没有发布到 npm。

1. 克隆仓库：

   ```sh
   git clone https://github.com/hairen-org/DrawBoard.git
   cd DrawBoard
   ```

   使用时**不需要** `npm install`：`dist/client.js` 已提交，Host 也没有外部依赖。

2. 在 DSH 中，请拥有 `plugin_manager` 工具的智能体执行：

   > 使用 `plugin_manager` 的 `install_bundle`，安装 `<DrawBoard 的绝对路径>` 这个 DSH bundle。

   插件目录采用**链接**而非复制，便于本地修改后重新应用。

3. 安装后**刷新 DSH Web 页面**，使客户端模块加载。Host 工具会立即生效，但已经打开的页面不一定会自动加载新安装的客户端模块。

完成后，模型工具列表中应出现 `draw_board`，插件清单中应出现 **DrawBoard**。本版本在 Windows 的 DSH `0.2.1-rc.3` 上开发并做了真实工具调用验证。

## 快速开始

可以直接对智能体说：

> 画出当前仓库的可交互架构图。按模块分组排列，让我点击每个模块查看职责和重要文件。

> 做一个容量计算器，用滑块调整副本数和每秒请求数，实时显示利用率和预计成本。

> 用仪表盘比较三种发布策略，并提供按钮让我选择一种、把理由告诉你。

模型会自行判断何时适合绘制版块。也可以输入 **`/drawboard`** 显式加载编写指南。

### 一次调用就能生成版块

`draw_board` 的参数就是版块本身：

```json
{
  "title": "一个小型服务",
  "subtitle": "点击卡片查看详情",
  "blocks": [
    {
      "type": "row",
      "children": [
        {
          "type": "card",
          "id": "client",
          "title": "客户端",
          "badge": "HTTPS",
          "detail": "发送签名请求。"
        },
        {
          "type": "card",
          "id": "api",
          "title": "API",
          "badge": "无状态",
          "tone": "blue",
          "detail": "认证并路由请求。"
        },
        {
          "type": "card",
          "id": "db",
          "title": "数据库",
          "badge": "主库",
          "tone": "green",
          "detail": "保存持久化状态。"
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

完整语言见 **[docs/SPEC.md](docs/SPEC.md)**，实用配方见 **[docs/GUIDE.md](docs/GUIDE.md)** 和 **[`examples/`](examples/)**。

## 工作原理

```mermaid
flowchart LR
  M[模型] -->|draw_board 参数| H[DSH Host]
  H --> V[共享校验器]
  V -->|简短结果| M
  L[会话日志] -->|工具调用参数| C[DSH Web 客户端]
  C --> V
  V --> R[主题化 React 版块]
  R -->|用户操作| P[下一条用户消息]
  P --> M
```

- **会话日志是唯一事实来源**：完整版块保存在工具参数中，刷新、分叉和导出都能重放，不需要新事件类型。
- **共享同一套核心**：`src/shared/` 同时运行于 Node 和浏览器，校验、表达式、富文本和图布局不会出现两套规则。
- **两个展示时机**：回合运行时，工具行可以显示实时版块；回合结束后，回答下方保留固定副本，不会被工具调用折叠隐藏。
- **复用现有会话能力**：按钮通过对话和输入框服务回传，不建立私有传输通道或第二个智能体循环。

内部接口详见 **[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)**。

## 版块语言

| 分类      | 模块类型                                                             |
| --------- | -------------------------------------------------------------------- |
| 布局      | `columns`、`row`、`stack`、`grid`                                    |
| 结构      | `card`、`steps`、`divider`                                           |
| 内容      | `text`、`heading`、`kv`、`list`、`table`、`code`、`chips`、`callout` |
| 数据      | `stats`、`progress`、`chart`、`diagram`                              |
| 控件      | `slider`、`toggle`、`choice`、`input`、`player`                      |
| 交互      | `actions`                                                            |
| 自定义 UI | `html`                                                               |

常用约定：

- 需要被连线或动作引用时，为模块设置 `id`。
- 卡片、列表项、表格行、标签、步骤和图节点只要带有 `detail`，就可以被选中。
- `columns` 接收**数组的数组**，每一列是独立的纵向堆叠。
- 文本支持小型 Markdown 子集：强调、行内代码、安全链接、列表、标题、引用和代码块。
- `animate: false` 可关闭动画；系统的“减少动态效果”设置始终优先。

### 实时表达式

变量来自 `state` 和控件。文本及部分动态属性支持 `{{ … }}`：

```text
{{ fixed(rps / replicas, 1) }} 每副本 rps
{{ env == 'prod' ? '生产环境' : '非生产环境' }}
{{ replicas * price }} 元
```

单独的表达式保留原始类型；与普通文字混排时输出字符串。表达式支持算术、比较、逻辑运算、三元表达式，以及白名单中的数学、格式化和数组函数。**不支持属性访问、赋值、循环或执行 JavaScript。**

### 把操作回传给智能体

```json
{
  "title": "选择发布策略",
  "state": { "strategy": "canary" },
  "blocks": [
    { "type": "choice", "id": "strategy", "label": "策略", "options": ["canary", "blue-green"] },
    {
      "type": "actions",
      "items": [
        { "label": "继续", "primary": true, "send": "使用 {{ strategy }} 策略发布。" },
        { "label": "先编辑", "draft": "我想修改 {{ strategy }} 方案，因为 " }
      ]
    }
  ]
}
```

`send` 会作为用户的下一条消息发送（当前回合仍在运行时进入队列）；`draft` 只填入输入框。标签页、选择和控件值默认留在本地，只有动作显式引用时才会包含在消息里。

### 自定义组件

```json
{
  "blocks": [
    {
      "type": "html",
      "title": "自定义组件",
      "height": 160,
      "html": "<button id='go'>生成草稿</button><script>document.getElementById('go').onclick=()=>drawboard.draft('请解释这个组件：')</script>"
    }
  ]
}
```

框架内提供 `drawboard.send(text)`、`draft(text)`、`resize(px)`、`theme` 和 `onTheme(fn)`，并继承 `--db-bg`、`--db-fg`、`--db-accent` 等主题变量。启用前请阅读下面的**安全模型**。

## 配置

bundle 的 `cordis.patch.yml` 中只有一行 `drawboard` 配置，所有键均可省略：

```yaml
- insert:
    - id: drawboard
      name: 'dsh-drawboard'
      config:
        skill: true # 注册按需加载的 drawboard 技能
        allowHtml: true # 允许沙箱化的 html 模块
        subagents: true # 子智能体也能使用该工具和技能（false：只有主智能体能用）
        maxSpecBytes: 262144 # 单个版块的最大 UTF-8 JSON 字节数
        maxBlocks: 600 # 单个版块的最大模块数
```

`allowHtml: false` 不仅在工具调用时生效，也在展示旧版块时生效，因此已有自定义组件也会停止执行。浏览器只通过一个只读 Host 路由获取该公开设置，不暴露任何密钥。

`subagents`（默认 `true`，即与原来完全一样）决定子智能体能不能用 `draw_board` 工具和 `drawboard` 技能。设为 `false` 后，子智能体的工具列表和技能目录里都没有它们，主智能体不受影响。范围包括 `subagent`、`subagent_fork` 两个工具启动的子智能体，以及智能体团队类插件启动的一次性智能体和常驻智能体。子智能体不该在每次请求里都带这个工具（每次约 900 个 token），或者它画的版块你只有打开那个子智能体自己的对话才看得到（子智能体画的版块不会显示在主对话里）时，把它关掉。DSH 在会话头里用 `origin: "subagent"` 标记子智能体（同时以主会话为 `parentSession`，`delegationDepth` 为 1），判断只看这个 origin。你自己分叉出来的会话，包括从子智能体的对话分叉出来的，既没有 origin 也没有 `parentSession`，按主智能体对待，会拿到工具和技能。这是成本与噪声控制，**不是安全边界**：DSH 无法判断是哪个智能体时，工具和技能照常可用。只认布尔值 `true`/`false` 和字符串 `"true"`/`"false"`，其他写法都保持默认值。

`subagents: false` 不会隐藏的内容。它作用于活着的子智能体：它们的技能目录里没有 `drawboard`，也无法加载或调用它。已经存盘、当前没有活着智能体的子会话，Web 是按宿主自己的技能层读取目录的，所以那个会话里的 `/` 菜单可能仍会列出 `drawboard`。手打名字不会把技能正文交给模型，这在隐藏项已经为那个子智能体装上之后才成立；隐藏项在子智能体启动或恢复时才装上，尚未运行的会话里还没有它。`subagent_fork` 会复制父会话已完成的事件，所以父会话当时看到的技能目录文字、已经加载过的技能正文会留在子会话的历史里；之后子会话不再被提供、也不能再加载这个技能，但这些旧消息擦不掉。别的插件启动的智能体如果没有在会话头里写 `origin: "subagent"`，会被当作主智能体，工具和技能照常可用。

## 安全模型

DrawBoard 将模型生成的 UI 视为不可信输入。

| 攻击面        | 防护                                                                               |
| ------------- | ---------------------------------------------------------------------------------- |
| 声明式版块    | 仅 JSON；校验并限制大小；以 React 元素渲染，绝不注入 HTML                          |
| 表达式        | 手写解析器/解释器；无 `eval`、`Function`、属性访问或原型遍历                       |
| 富文本        | 小型 Markdown AST；只允许绝对 HTTP(S)/mailto 链接；原始 HTML 作为文本显示          |
| 自定义 HTML   | `<iframe sandbox="allow-scripts">`，不透明源；CSP 禁止网络、表单、子框架和外部资源 |
| 组件 → 智能体 | 严格校验消息来源和结构、限制频率；必须由用户点击宿主渲染的“发送”确认，不会自动提交 |
| 组件链接      | 用户确认后以 `noopener,noreferrer` 打开；拒绝危险协议                              |
| 页面跳转      | 组件一旦跳转或重载框架，即被停止并替换为提示                                       |
| 主题数据      | 只有经过清洗的颜色和字体值会传入框架                                               |

声明式按钮被**用户**点击时，会有意发送其配置的消息，按钮提示中可预览内容。与所有智能体 UI 一样，执行前仍应检查模型撰写的文字。

请通过 GitHub 私密漏洞报告渠道报告安全问题，详见 **[SECURITY.md](SECURITY.md)**。

## 示例

| 示例                                              | 展示内容                               |
| ------------------------------------------------- | -------------------------------------- |
| [架构浏览器](examples/architecture-explorer.json) | 标签页、嵌套可选卡片、连线和详情面板   |
| [仪表盘](examples/dashboard.json)                 | 指标、趋势线、进度、折线图和可排序表格 |
| [计算器](examples/calculator.json)                | 滑块、选项、表达式和联动图表           |
| [决策版块](examples/decision-board.json)          | 选项、条件控件和回传动作               |
| [流程动画](examples/pipeline-animation.json)      | 播放器驱动步骤、高亮和动态连线         |
| [流程图](examples/flowchart.json)                 | 自动布局与可选节点                     |
| [表单向导](examples/form-wizard.json)             | 输入、实时摘要、校验和草稿             |
| [事故复盘](examples/incident-postmortem.json)     | 时间线、影响指标和后续动作             |
| [模块画廊](examples/kitchen-sink.json)            | 所有模块类别                           |
| [Canvas 组件](examples/html-canvas.json)          | 沙箱动画与主题联动                     |

<details>
<summary>更多真实渲染图</summary>

**仪表盘**

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/screens/dashboard-dark.png" />
  <img src="docs/assets/screens/dashboard-light.png" alt="仪表盘示例" width="920" />
</picture>

**计算器**

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/screens/calculator-dark.png" />
  <img src="docs/assets/screens/calculator-light.png" alt="交互计算器示例" width="920" />
</picture>

**流程图**

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/screens/flowchart-dark.png" />
  <img src="docs/assets/screens/flowchart-light.png" alt="自动流程图示例" width="920" />
</picture>

**逐步动画**

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/screens/pipeline-animation-dark.png" />
  <img src="docs/assets/screens/pipeline-animation-light.png" alt="流程动画示例" width="920" />
</picture>

</details>

## 开发

需要 Node.js 20 或更新版本。可选截图工具需要 Node 22+（内置 WebSocket）以及本机 Chrome、Edge 或 Chromium。

```sh
npm ci
npm test                 # Vitest：共享逻辑、Host 和 jsdom 客户端测试
npm run build            # 使用 esbuild 构建 dist/client.js
npm run check:dist       # 已提交的 bundle 过期时失败
npm run format           # Prettier
```

用真实渲染器生成示例图片：

```sh
node scripts/preview.mjs examples/architecture-explorer.json --theme both --out tmp/shots
node scripts/preview.mjs examples/ --theme both --out docs/assets/screens
node scripts/preview.mjs examples/dashboard.json --width 640 --click "[role=tab]:nth-of-type(2)"
```

如果自动检测不到浏览器，可设置 `CHROME_PATH`。截图使用真实渲染器和样式，只有宿主主题变量由预览页近似提供。

### 目录结构

```text
index.js                  Host 入口
src/host/                 工具注册、配置、技能和只读配置路由
src/shared/               校验器、表达式、Markdown、图布局（零依赖）
src/client/               版块运行时、模块、对话集成与样式
dist/client.js            已提交的客户端 bundle（生成文件，请勿手改）
skill/SKILL.md            按需加载的模型参考
examples/                 无错误、无警告的示例版块
test/                     单元、集成、安全和生产 bundle 测试
scripts/build.mjs         符合宿主加载器格式的客户端构建
scripts/preview.mjs       无额外依赖的无头浏览器截图
docs/                     规范、架构和编写指南
```

新增模块类型时，需要同步更新共享常量、校验器、类型定义、渲染器、注册表、文案、测试、规范和技能。完整清单见 **[CONTRIBUTING.md](CONTRIBUTING.md)**。

## 故障排查

<details>
<summary><strong>模型看不到 <code>draw_board</code></strong></summary>

确认 bundle 已在插件清单中启用，然后发起新的模型请求。如果 Host 在运行期间被修改，请重新应用配置或重启 DSH。刷新 Web 页面以加载客户端模块。

</details>

<details>
<summary><strong>工具调用成功但没有看到版块</strong></summary>

安装后先刷新一次页面。旧回合中的版块可能已折叠，可展开 **Interactive board / 交互看板** 行。若仍不可见，请检查浏览器控制台和插件清单中的激活错误。

</details>

<details>
<summary><strong>工具返回校验错误</strong></summary>

错误会列出 `tabs[1].blocks[3]` 这样的路径，模型修正后应重新调用。`drawboard` 技能包含完整参考和常见错误。

</details>

<details>
<summary><strong>自定义 HTML 被禁用或无法访问网络</strong></summary>

管理者可通过 `allowHtml: false` 禁用。即使启用，框架也没有网络、Cookie、本地存储、父页面 DOM、外部字体或外部脚本权限。请内联代码和资源，或使用声明式模块。

</details>

## 兼容性与验证范围

- 面向 Chromium 内核的 DSH Web/桌面客户端；布局使用容器查询和 `color-mix()`。
- 共享逻辑与 Host 在 Node 中测试；客户端行为在 jsdom 和生产 esbuild 格式下测试。
- 视觉检查使用真实无头浏览器，覆盖明暗主题和多种宽度；仍建议在你实际使用的 DSH 版本与主题中复核。
- 尊重减少动态效果设置；交互元素支持键盘和 ARIA 状态。

## 路线图

以下是方向而非承诺：

- 导出独立 HTML，便于在 DSH 之外分享版块。
- 更多图布局与可复用版块模板。
- 可选的跨会话共享状态。
- 覆盖更多 DSH 主题的视觉回归测试。

## 参与贡献

欢迎问题反馈、聚焦的 PR、新示例和无障碍改进。请先阅读 **[CONTRIBUTING.md](CONTRIBUTING.md)**，并保持 Host、Client 和共享校验器同步。参与项目即表示同意 **[行为准则](CODE_OF_CONDUCT.md)**。

## 许可证

[MIT](LICENSE) © 2026 hairen-org 与 DrawBoard 贡献者。
