# AGENT.md — Repository & Development Guidelines

本文档定义 `dsh-drawboard` 仓库的开发、文档与入库规范。所有贡献者与自动化编码智能体在修改代码、编写文档或提交变更前必须遵守以下约束。

---

## 1. 版本号规范

- 统一采用语义化版本（SemVer：`MAJOR.MINOR.PATCH`），当前初始基线版本为 `0.1.0`。
- 升级版本号时，必须同步更新以下文件并重新执行资产与构建生成：
  - `package.json`
  - `CHANGELOG.md`
  - 运行 `npm run assets` 同步更新 `docs/assets/hero-banner*.svg` 中的版本徽标
  - 运行 `npm run build` 重新生成本地发布用客户端产物 `dist/client.js`
- 禁止在代码注释、测试用例、配置文件、图表或提交说明中引入内部开发阶段代号、里程碑编号、多智能体分工标记或临时试验后缀。

---

## 2. 严禁入库清单

以下内容在任何情况下均**不得提交至 Git 仓库**（含提交说明与历史记录）：

1. **开发计划与过程草稿**
   - 开发计划、任务拆解清单、设计草稿、阶段验收记录、临时验证脚本等中间文档。
   - 来自外部提示词的指令复述、内部审阅过程记录或临时调试说明。
2. **测试与运行原始产物**
   - 构建与覆盖率产物目录：`dist/`、`lib/`、`build/`、`coverage/`、`.vitest-cache/`、`*.tgz`。
   - 会话日志、轨迹与临时渲染截图：`*.jsonl`、`*.zstd`、`*.log`、`sessions/`、`traces/`、`shots/`、`scratch/`、`tmp/`。
3. **本地环境与隐私敏感信息**
   - 任何本机盘符目录路径、操作系统用户主目录路径或测试环境绝对路径。
   - 本机用户名、主机名、开发容器环境配置及私有网段 IP 地址。
   - API Key、访问令牌、私钥证书以及任何 `*.local` 本地配置文件（如 `.privacy-patterns.local`、`dsh.local.yml`）。

---

## 3. 文档与代码规范

- **表达清晰自然**：文档、图表与注释应直接说明功能、用法与技术机制；避免堆砌生造术语、营销修辞或脱离上下文的晦涩示例。
- **双语文档与插件详情页同步**：
  - 功能、模块或配置变更时，同步维护 `README.md`（简体中文）、`README.en.md`（英文）、`docs/DETAIL.zh.md` 与 `docs/DETAIL.md`。
  - `docs/DETAIL.zh.md` 与 `docs/DETAIL.md` 由 `locale/*.json` 的 `meta.detail` 指向，供 `dsh` 客户端「插件」详情页渲染，**必须使用纯 Markdown（严禁使用 `<p>`、`<picture>`、`<details>` 等原始 HTML 标签及页内 `#` 锚点链接）**。
  - 文档与 `skill/SKILL.md` 中的所有完整版块 JSON 示例均须通过 `test/docs.test.js` 与 `test/skill.test.js` 的零告警归一化校验。
  - 涉及视觉横幅、架构图或组件全景图调整时，修改 `scripts/render-docs-assets.mjs` 并运行 `npm run assets` 重新生成资源。
- **三层架构与安全边界**：
  - **共享层（`src/shared/`）**：保持纯 ESM 零外部依赖，禁止使用任何 DOM 或 Node 专属 API，确保 Host 与 Client 的校验、表达式求值与图布局行为完全一致。
  - **宿主层（`src/host/`）**：保持无 `@deepseek-ai/*` 运行时耦合；完整看板数据仅保存在标准会话日志的工具调用参数中，不引入自定义会话事件类型，确保会话刷新、`resume` 与 `fork` 兼容。
  - **客户端层（`src/client/`）**：运行时仅依赖宿主模块表提供的 `react`（及必要时的 `react-dom`）；样式统一使用 `dbd-` 前缀隔离、继承 `--dsw-alias-*` 宿主主题变量并遵循 `prefers-reduced-motion`；严禁使用 `eval`、`Function`、`dangerouslySetInnerHTML`；自定义 `html` 模块默认关闭（`allowHtml: false` 且故障闭合），文档须如实说明其 CSP 与脚本导航边界（详见 `SECURITY.md`）。

---

## 4. 提交前必检流程

克隆仓库后，首先启用提交前隐私扫描钩子：

```sh
git config core.hooksPath .githooks
```

每次提交或发布前必须依次执行并通过以下检查：

```sh
npm run check          # 客户端构建 + 全量单测/模糊测试/文档与资产校验 + Prettier 格式检查 + 全仓隐私扫描
git status --short     # 逐项核对暂存文件，确保无未预期产物混入
```
