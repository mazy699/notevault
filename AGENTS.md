# AGENTS.md · NoteVault 开发协作约定

> 本文件供后续 AI 开发者与人类协作者遵循；规则优先于个人习惯。
> NoteVault：本地 AI 文档查看器（Markdown/Mermaid/HTML/代码）+ 对比 + 密码 + 工作日志，
> 双宿主（Web 版 node:http / 桌面版 Tauri 2），同一前端、同一命令契约。
>
> 本文档同时是 **Agent 开发规范**。流程背景与图示见 `docs/11-Git分支与开发流程.html`。

## 1. 分支模型与开发流程（强制，不得绕过）

> 模型：**一条主干 + 短命分支 + 门禁 + tag + 按需冻结**。
> 长命分支只有 `main`；不设 `dev`、`test`、常驻 `release`，不做回流下发。

### 1.1 分支类型与寿命

| 分支 | 从哪来 | 合到哪 | 寿命上限 | 用途 |
| --- | --- | --- | --- | --- |
| `main` | — | — | 永久 | 随时可发布；只接受 PR；禁直推/强推；tag 只打在这里 |
| `feature/<短主题>` | `main` | `main` | 3 天 | 新功能；合并后立即删除 |
| `fix/<短主题>` | `main` | `main` | 1 天 | 普通修复；紧急修复也走这条，只是不等发布窗口 |
| `docs/<短主题>` | `main` | `main` | 3 天 | 文档、AGENTS.md、分析稿；同样走 PR |
| `chore/release-vX.Y.Z` | `main` | `main` | 1 天 | 版本号 + 发布说明；合并后打 tag |
| `release/X.Y` | `main` | `main` | 2 周 | **仅冻结期**；只收修复；验证完合回 main、打 tag、删除 |

### 1.2 硬性规则

1. **禁止直接在 `main` 开发**（包括文档/配置类改动），`main` 只接受 PR 合并。
2. **一切从 `main` 拉，合回 `main`**；不存在"先合 dev"。
3. **分支短命**：目标 1 天，上限见上表；超期说明任务太大，拆成可独立合并的小步。
4. **每日同步**：`git fetch origin && git rebase origin/main`（替代回流下发）；
   只允许对自己的分支 `git push --force-with-lease`，禁止强推共享分支。
5. **合并方式统一** `gh pr merge <PR号> --merge`，不混用 squash / rebase。
6. **tag 只打在 `main` 上**，语义化 `vX.Y.Z`；已发布 tag 不得移动或删除。
7. **合并即删分支**：远端由 GitHub 的 “Automatically delete head branches” 自动删除；
   本地在合并后删除并 `git fetch --prune`，分支列表应一眼看得懂。
8. **冻结必须有退出条件**：`release/X.Y` ≤ 2 周、只收修复，到期必须合并或废弃。
9. **PR 创建后必须等待用户确认才能合并**：禁止自动合并，禁止 `--auto` / `--admin`，
   禁止开启 GitHub Auto-merge。合并权归用户（见 5.1）。

### 1.3 标准开发流程

1. `git switch main && git pull --ff-only`，确认基于最新 `main`。
2. `git switch -c feature/<短主题>`（修复用 `fix/`，文档用 `docs/`）。
3. 小步提交；每天 rebase `origin/main`。
4. 跑门禁（第 4 节），全绿才继续。
5. 推送并创建 PR：`gh pr create --base main --head <分支>`；
   说明中写清 **变更内容、验证结果、影响面**。
6. **创建 PR 后停下**：交付 PR 链接、变更摘要、门禁结果与风险，等待用户确认；
   用户明确确认后再 `gh pr merge <PR号> --merge`。Agent 不得自行合并（见 5.1）。
7. 合并后 `git switch main && git fetch origin && git reset --hard origin/main`
   （先确认工作区没有未提交改动），再删除本地特性分支并 `git fetch --prune`
   （远端头分支已由 GitHub 在合并时自动删除）。

### 1.4 发布

**常规发布（默认，不建 release 分支）**

1. 到发布窗口（建议每周五，或攒够一批）。
2. 从 `main` 拉 `chore/release-vX.Y.Z`，更新版本号
   （`package.json`、`src-tauri/Cargo.toml`、`tauri.conf.json`）并写
   `docs/release-notes-vX.Y.Z.md`。
3. PR → **用户确认** → 合并 `main`。
4. **用户确认发布后**，在 `main` 打 tag 并推送：
   `git tag -a vX.Y.Z -m "vX.Y.Z" && git push origin vX.Y.Z`。
5. 全量门禁 → `npx tauri build` → 打包 → `gh release create`。
6. **Release 发布需用户明确确认后执行。**

**冻结发布（仅当发布昂贵时）**

触发条件（任一）：安装包需人工验证、杀软/商店审核、停机或数据迁移、外部验收。
从 `main` 拉 `release/X.Y` → 只收修复 → 逐项验证 → **用户确认** → 合回 `main` →
在 **main** 打 tag → 构建发布 → 删除 `release/X.Y`。

### 1.5 紧急修复

`fix/<短主题>` 从 `main` 拉出 → 门禁 → PR → **用户确认** → 合并 →
**立即**打 patch tag 并发布。不设独立 hotfix 分支类型；紧急与否只影响"是否等发布窗口"。

### 1.6 分支保护（GitHub 设置）

`main` 开启保护：Require a pull request before merging（批准人数可为 0）、
Do not allow force pushes、Do not allow deletions。CI 就绪后勾选 Require status checks。

仓库设置（Settings → General → Pull Requests）：开启 **Automatically delete head branches**，
PR 合并后自动删除远端头分支，避免已合并的 feature 分支堆积。

## 2. 常用命令

| 用途 | 命令 |
| --- | --- |
| 前端构建（typecheck+renderer+node） | `npm run build` |
| 单元测试 | `npx vitest run` |
| 桌面冒烟（34 项） | `cd src-tauri && cargo run -- --smoke` |
| Rust 单测 | `cd src-tauri && cargo test --lib` |
| 桌面 release 构建 | `npx tauri build` |
| 便携包 / Web 包 | `node scripts/pack-portable.mjs` / `node scripts/pack-web.mjs` |
| Web 后台服务启停 | `启动NoteVault-Web版.bat` / `关闭NoteVault-Web版.bat` |
| Web 重新构建并启动（最新代码） | `重新构建并启动NoteVault-Web版.bat`（可选 `--no-open`） |

Release 资产固定包含：portable exe、setup exe、WebView2Loader.dll、checksums.txt。
Web 端不随 Release 发布，使用 `重新构建并启动NoteVault-Web版.bat` 本地构建。

## 3. 架构与双宿主一致性

- 前端与两个宿主共用唯一契约 `shared/types.ts` 的 `COMMANDS`；
  新增命令必须**三处登记**：`shared/types.ts`、`src/api/client.ts`、双宿主路由
  （`web/server.ts` 与 `src-tauri/src/api.rs`），行为、参数、返回结构一致。
- Git 等外部命令一律参数数组调用（防注入），路径参数需做存在性校验。
- 数据文件双宿主同路径/同格式（如 `%APPDATA%/notevault/*`、worklog 共用库）；
  写盘用临时文件 + rename 原子写，备份/轮转规则双端一致。
- UI 复用设计令牌（`src/index.css` 的 CSS 变量）与既有组件样式，深浅主题必须同时验证。
- 工作台为懒加载 chunk（读取/对比/密码/工作日志/常用语，设置页同样懒加载），不得把重依赖塞进首屏。

## 4. 质量底线与校验门禁

### 4.1 合并前门禁（按改动范围执行）

| 门禁 | 命令 / 动作 | 通过标准 | 何时必跑 |
| --- | --- | --- | --- |
| 类型检查 | `npx tsc --noEmit` | 零错误 | 代码改动（每个 PR） |
| 单元测试 | `npx vitest run` | 全部通过 | 代码改动（每个 PR） |
| 桌面冒烟 | `cd src-tauri && cargo run -- --smoke` | 34 项全部通过 | 改 Rust / 宿主 / 命令契约 |
| Rust 单测 | `cd src-tauri && cargo test --lib` | 全部通过 | 改 Rust 逻辑 |
| 命令契约 | 检查 `shared/types.ts`、`src/api/client.ts`、`web/server.ts`、`src-tauri/src/api.rs` | 三处登记（四个文件）一致，参数与返回结构相同 | 新增/修改命令 |
| UI 验收 | Web 与桌面端实测 + 深浅主题截图目检 | 无样式/布局回归，其他工作台不受影响 | 改 UI |
| 工作台回归 | 读取 / 对比 / 密码 / 工作日志 / 常用语 | 功能正常 | 改 UI 或公共组件 |

### 4.2 发布前门禁（全量）

全量门禁（4.1 全部）+ `npm run build` + `npx tauri build` + 安装包本机冒烟 +
checksums 校验。产物固定包含：portable exe、setup exe、WebView2Loader.dll、checksums.txt。

### 4.3 门禁执行要求

- **必须实际执行，不得跳过，也不得凭推断声称通过。** PR 中写明跑了哪些命令、结果如何。
- **纯文档改动**（`docs/`、`AGENTS.md`、`README` 等）可跳过代码门禁，但需自检链接、代码块与渲染；
  涉及构建配置（`package.json`、`tsconfig`、`vite.config`、`tauri.conf.json` 等）时按代码改动处理。
- 任一失败：修复后重跑全部相关门禁，不得只重跑失败项。
- 建议补 CI：PR 上自动跑 `tsc` + `vitest`；Rust 冒烟放本地或 Windows runner。
- 发布前必须确认 tag 指向 `main` 上的预期提交。

### 4.4 其他底线

- 涉及危险操作（删除/覆盖数据、改用户配置）先确认再执行。
- 不提交构建产物（`release/`、`dist/`、`out-web/`、`node_modules/` 已忽略）；
  `.wl-testdata/` 为本地测试数据，禁止提交真实用户数据或密钥。
- 破坏性/对外操作（合并 PR、打 tag、发布 Release、强推、删除远程分支）
  必须先获得用户确认。

## 5. Agent 开发规范

### 5.1 必须先获得用户确认（硬红线）

以下操作**一律不得自动执行**，即使门禁全绿、即使看起来没有风险：

- **合并 PR**：创建 PR 后必须停下，交付链接、变更摘要、门禁结果与风险，等待用户明确确认。
  禁止 `gh pr merge --auto` / `--admin`，禁止开启 GitHub Auto-merge，禁止代替用户点击确认。
- **打 tag 与发布 Release**：属于发布动作，需用户明确确认。
- **强推、删除远程分支、改写已推送历史**（`push --force`、rebase 已推送分支、
  `commit --amend` 已推送提交）。
- **删除/覆盖用户数据、修改用户配置、清理未提交改动**
  （`reset --hard`、`checkout --`、`clean -fd`）。
- **安装全局工具、修改系统配置、把仓库内容外发**。

### 5.2 分支与提交

- 每个任务单独分支，不得直推 `main`，不得跨任务复用；合并后删除。
- 用户合并 PR 后，Agent 可删除对应的本地分支并执行 `git fetch --prune`；
  远端分支由 GitHub 自动删除，Agent 不得手动删除远端分支（见 5.1）。
- 不得创建 `dev`、`test`、常驻 `release` 或每周 `release` 分支。
- 只暂存与任务相关的文件，不要用 `git add -A` / `git add .` 扫入无关改动。
- 提交信息使用 `type: 中文摘要`（`feat` / `fix` / `docs` / `chore` / `refactor` / `test`），
  正文说明动机与影响；有关联 Issue 时在提交或 PR 中引用。
- 版本号只在 `chore/release-vX.Y.Z` 分支修改；普通 PR 不动版本号。

### 5.3 门禁

- 合并前必须按 4.1 实际执行；PR 中如实写明命令与结果。
- 未通过门禁不得请求合并，不得用“应该没问题”代替验证。

### 5.4 PR 与交付

- 标题明确；正文包含变更内容、验证结果、影响面；关联 Issue。
- **PR 创建后即停止**：不顺手合并、不开启 auto-merge、不代替用户确认。
- 交付时列出：PR 链接、改动文件、执行的验证、已知风险与未完成项。

### 5.5 范围与安全

- 只改与任务相关的文件；不顺手重构、不升级无关依赖、不改无关配置。
- 不切换或重置其他会话 / 工作区的分支与未提交改动；共享仓库中各自在自己的分支工作。
- Git 等外部命令使用参数数组调用；路径参数先做存在性校验。
- 不提交密钥、令牌或真实用户数据；`.wl-testdata/` 等测试数据不得混入真实数据。

### 5.6 失败处理

- 门禁失败、测试报错、构建失败必须如实报告，并说明已尝试的排查。
- 无法解决时停下说明，不得隐瞒、绕过或伪造结果。

## 6. 流程升级条件

只有出现以下**事实**才增加分支层，且升级前先改本文件并经用户确认：

- 第二个人加入，且需要一个非生产的共享集成点；
- `main` 自动部署生产，且存在真实 staging 环境；
- 需要长期并行维护多个已发布版本；
- 存在外部验收或应用商店审核冻结。

即使满足，也优先使用**有退出条件**的分支（`release/X.Y`、`next`），
而不是常驻 `dev`。分支数量不体现专业度，能一条主线说清楚的项目就是好流程。
