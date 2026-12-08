# NoteVault v0.10.0

小版本更新：Jira 只读同步与 worklog 工时镜像、看板视图、日详情时间轴，
并修复密码生成器特殊字符规则与 Web PWA 后台恢复后的空白问题。

## 新增

### Jira 只读同步 + worklog 工时镜像（Issue #25）
- 公司 Jira 任务同步到工作日志，周/月视图查看；Jira 任务字段、状态、工时保持只读；
- Jira worklog 按当前登录用户镜像为本地只读工时，参与周/月视图、统计与周报；
- 任务按「Jira 同步 / 手动创建」分类，旧的手动任务与记录不受影响；
- 默认同步范围支持「近 7 天（含已完成）/ 近 7 天（仅未完成）/ 全部历史」；
- Jira Token 只保存在宿主侧 `%APPDATA%/worklog/jira.json`，不进入数据库与导出。

### 看板视图（Issue #33）
- 新增「看板」页签，按待开始 / 进行中 / 搁置 / 已完成四列展示；
- 手动任务可拖拽换列并落库，Jira 同步任务只读不可拖；
- 支持项目 / 类型 / 来源 / 关键词过滤，卡片显示 Jira key、父 Story、预估/实际工时与最近活动。

### 日详情时间轴（Issue #36）
- 日详情抽屉新增时间轴，按开始时间与工时展示当天区间与重叠；
- 支持本地记录开始时间，Jira worklog 使用真实 `started_at`，旧数据兼容导入。

## 修复

- **周视图 Jira 父任务摘要溢出**（Issue #35）：限制 Jira 父任务摘要宽度，避免覆盖日期格与工时块；
- **日详情抽屉移动端触控与时间轴遮挡**（Issue #39）：扩大关闭控件触控区域，现在标记移入刻度栏并分段避让；
- **密码生成器「允许的特殊字符」**（Issue #40）：只限制特殊字符池，不再清空大小写字母和数字；
  特殊字符交集为空或被排除清空时明确提示，不再静默生成不含特殊字符的密码；
- **Web PWA 后台恢复空白**（Issue #41）：后台恢复时原子重读内容、重建 HTML iframe，
  渲染失败/内容暂停时显示可点击的重新加载卡片，并增加查看器错误边界。

## 下载

| 文件 | 用途 |
| --- | --- |
| `NoteVault_0.10.0_setup.exe` | **安装版**（NSIS 向导，无需管理员权限） |
| `NoteVault_0.10.0_portable.exe` + `WebView2Loader.dll` | **免安装便携版**（两个文件放同一目录） |
| `checksums.txt` | SHA256 校验和 |

> Web 端不随 Release 发布：在源码目录运行 `重新构建并启动NoteVault-Web版.bat`
> 即可基于最新代码构建并启动（需 Node.js 18+）。

## 验证

- `npm run typecheck`：通过，0 错误；
- `npx vitest run`：**36 个文件 / 272 项全部通过**；
- `cd src-tauri && cargo test --lib`：11/11 通过；
- `cd src-tauri && cargo run -- --smoke`：34/34 通过；
- `npx tauri build`：NSIS 安装包构建成功（v0.10.0）；
- 便携版 `NoteVault_0.10.0_portable.exe --smoke`：34/34 通过；exe 文件版本 0.10.0；
- Web：`npm run build` 通过，本地服务 `__ping` 返回 0.10.0；
  Edge 实测 Markdown（Mermaid / KaTeX）、HTML iframe、密码生成器「允许的特殊字符」、
  周视图与看板、常用语、设置、对比工作台；深浅主题目检，无异常。
