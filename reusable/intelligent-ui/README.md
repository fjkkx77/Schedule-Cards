# Intelligent UI 复用包

日程卡片的智能界面，含可移植组件、已上线的实现、离线示例与验收方法。基线是 Schedule-Cards 的 c588c88。它标识首次提取时的产品代码。今后先看 [主线](https://github.com/fjkkx77/Schedule-Cards/tree/main/reusable/intelligent-ui) 和项目实际使用的版本。保留历史快照，持续维护现行实现。

## 从这里开始

| 你的目标 | 建议先打开 | 使用范围 |
|---|---|---|
| 体验一次从筛选到确认 | [demo.html](demo.html) | 下载后双击，用合成文章操作。没有联网、密钥或持久写入。 |
| 新项目复用基础行为 | [core.js](core.js)、[demo.js](demo.js)、[demo.css](demo.css) | 通用组件可单文件引入。示例的主题、文字、样式均可换。 |
| 复用日期、图表、金额试算或中文任务理解 | [设计与实现](DESIGN.md)、[原应用说明](../../README.md) | 按需采用原模块及依赖，沿用目标项目的权限和数据规则。 |
| 核对完整体验 | [index.html](../../index.html)、[请求处理](../../api/ai.js)、[测试](../../tests) | 页面、状态、样式和模型约束在原应用中维护。直接打开示例无需启动日程站。 |
| 修改已确认的设计 | 下文「更新时复核」和 [设计文档](DESIGN.md) | 追查适用项目和实际接线，核对入口与可见结果，保留未变的选择。 |

**这两部分的验证范围不同。** 日程网站仍使用原来的 views.js 和 index.html。core.js 是从布局与编辑规则提取、针对新项目增加数据适配和确认接口的独立实现。阅读清单用预设的布局指令验证可迁移性。它没有自带模型、图表绘制、持久化或日程业务，不能用示例的通过情况推断另一产品的真实理解率。

## 新项目接入顺序

1. 先明确使用者要完成什么。能直接回答就给结论，普通查询沿用原列表。只有筛选、比较、假设、选择、表单能减少操作时才引入相应组件。
2. 复制 core.js 到目标项目。普通网页从脚本加载后使用 `createIntelligentUI`，Node 使用 `require("./core.js")`。按 demo.js 注册项目自己的组件和统计维度。注册表只由项目代码提供。保留目标项目的语言、布局、无障碍和权限约定。
3. 给 `open` 提供可重读的有序记录函数。先按用户、空间、权限和有效状态筛选，再交给组件。记录具有唯一稳定的 id，操作还要有 version。两个字段支持非空字符串和安全整数，0 有效。渲染函数按只读使用记录，文字使用 textContent。
4. 接模型时，在项目自己的服务端解析和校验意图。只把允许的 rows 或 edit 数组交给组件。查询条件、标题、数字、时间窗、引用和写操作另行按该项目原文及真实数据核验。无效布局保持上次有效结果或原清单。示例的按钮就是编辑请求的输入位置。
5. 确认动作由宿主接管。预览展示身份对应的名称和变化前后值，确认再核对权限、版本及请求是否重复。用真实写入回执重读，失败时保留待确认状态。并发写入最终由存储层保证原子性。
6. 在项目交接登记采用版本、路径、改动、验证范围和可执行回退方式。仅把某个版本放在电脑上不算接入。

## 接口速查

| 接口 | 约定 |
|---|---|
| `createIntelligentUI({components, axes, exclusive, maxParts, maxEdits, history})` | components 是名称到渲染函数的映射。axes 把记录映射为非空字符串或整数。exclusive 给出互斥名称对。默认最多 12 块，每次 10 个编辑动作，保留 12 步布局撤销。数值来自本项目控制复杂度的选择，可调整。 |
| `kit.layout(rows)`、`kit.edit(rows, ops)` | 成功返回新的二维数组，未知、重复、超限、互斥或结构不合法返回 null。每行一至两块。六种操作见设计文档。 |
| `kit.open(rows, read)` | 创建当前任务的独立会话。每次可从 read 重取当前允许访问的记录。切换账户或任务时丢弃原会话和待确认项。 |
| `view.visible()`、`view.buckets(axis)`、`view.filter(axis,value)` | 从当前范围取记录，按维度计数。不同维度取交集，传 null 解除该维度。无权访问的记录不得先进入 read。 |
| `view.rows()`、`view.change(ops)`、`view.undo()` | 读取副本、原子修改和布局撤销。只有成功的修改入历史。布局撤销不撤销业务写入。 |
| `view.render(host)` | 渲染函数接收 section 和包含 items、facets、buckets 的上下文，生成完毕后替换内容。交互后主动重画。事件、焦点和键盘交给宿主。 |
| `view.propose(ids)` | 按可见顺序返回冻结的 targets，只有 id 与 version。cancel 作废，confirm(save) 重新核对版本与范围，save 须明确返回 true。失败可在仍有效时重试，保存中和重复提交被拦截。取消不能中断已交给宿主的写入。 |

## 验收与复核

在仓库根目录运行。第一行无需浏览器。第二行用已安装的 playwright-core 和 Chromium、WebKit，Windows 可使用 SC_WEBKIT 指向已有的 WebKit。第三行检查归档内容。均不使用付费模型。

```sh
node --test tests/intelligent-ui.test.cjs tests/views.test.cjs tests/language.test.cjs tests/tasks.test.cjs tests/goals.test.cjs
node reusable/intelligent-ui/demo.browser.cjs
node reusable/intelligent-ui/audit.cjs
```

目标项目的实际接入还要跑它自己的端到端测试。测试的前置依赖、可选项和付费边界见 [原应用说明](../../README.md)。请保留测试跳过记录。

## 更新时复核

1. 记录用户新反馈、旧行为、应有结果和适用范围。查主题、旧措辞、别名、导出名、存储键和引用路径。若旧例与新选择冲突，先在旧版复现。
2. 现行源码、移植版、示例、测试、项目状态、经验入口、官方记忆修正和已登记使用方一起核对。多个项目可有不同规则，确认共性再传播。历史证据保留日期，过时结论退出当前指引。权限不足处写明待核实位置。
3. 先跑对照测试和原失败路径，再跑界面与保存回读。执行 audit.cjs。它按 UTF-8、统一 LF 对照 baseline.json，任何文件不同都会列出。index.html 非 AI 部分改变也会提示，请判断影响。文件相同只能证明快照一致。
4. 完成人工复核后，`node reusable/intelligent-ui/audit.cjs --candidate` 只打印候选清单。检查每项变化及新增依赖，确认后更新基线并重验。禁止为了通过检查无条件重建基线。修改已引入项目也要实际验收，必要时回到上次通过的版本。
5. 从新会话入口反查一次。核对旧说法不再指导实施，链接可打开，文档命令能运行。重发交付包时保留版本标识并用独立目录解包验证。

## 使用登记

| 项目 | 角色与来源 | 验证入口 |
|---|---|---|
| Schedule-Cards | 业务原实现，views.js、dialogue.js、schedule-ai.js、index.html 和 api/ai.js | tests 下的日程与界面测试 |
| 阅读清单 | 本目录的非日程演示，加载 core.js | demo.browser.cjs |
| 提醒事项 | 只在 goals.test.cjs 中可选读取既有模型模块生成合成数据，验证日期、范围和金额计算。没有接入网站。 | SC_REMINDERS_MODEL 指向可用模块时运行 |
