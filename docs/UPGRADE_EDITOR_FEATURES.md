# Aster 编辑器平稳升级执行单 · 1.150.0

> **实施状态（2026-12-11）**：四项编辑器改进已实现并通过目标测试；根 `product.json` 的基座版本已改为 `1.150.0`。实际运行结果见第 9 节。

## 交接给执行 agent

在 Aster 仓库根目录执行本文件。起点为 `24bb091330b77856859e6acdda44031798cd8931`，实际工作区若已有后续提交，先用 `git status --short --branch` 和 `git diff` 核对下列文件，保留已有工作。依次完成四项编辑器改进：文件内查找序号、默认链接识别、移动行后保留选区、反转行顺序。最后修改基座版本。按此顺序组织五个可独立回退的补丁。交付本地变更和实测结果。布局、快捷键、主题、Orbit、终端、工具链和扩展 API 均沿用当前实现。

本次实现的文件清单如下。前八个是本次需要参考的全部上游文件，最后一个是 Aster 自己的配置。

```text
src/vs/editor/contrib/find/browser/findDecorations.ts
src/vs/editor/contrib/find/test/browser/findModel.test.ts
src/vs/editor/common/languages/linkComputer.ts
src/vs/editor/test/common/modes/linkComputer.test.ts
src/vs/editor/contrib/linesOperations/browser/moveLinesCommand.ts
src/vs/editor/contrib/linesOperations/test/browser/moveLinesCommand.test.ts
src/vs/editor/contrib/linesOperations/browser/linesOperations.ts
src/vs/editor/contrib/linesOperations/test/browser/linesOperations.test.ts
product.json
```

## 1. 获取八份参考源码

上游 `microsoft/vscode` 的本地标签 `vscode-1.150.0` 对应提交 `c1c08d4bc39acf595a956a93846b9cd257d466af`。只读上述八个 TypeScript 文件。以下脚本在 Bash 中运行，优先读取本地已有对象，缺少时经本机 Clash 获取固定提交的单文件，每份均校验 Git blob。`GIT_NO_LAZY_FETCH` 用于防止部分克隆自动联网。所在机器用 `scutil --proxy` 查到的 Clash HTTP 代理为 `127.0.0.1:7897`，八份文件均可从本地标签按下列哈希读取。其他机器先核对本机 Clash 的 HTTP 或 mixed 端口，再设置 `CLASH_HTTP_PROXY`。代理出错时保留错误，修复端口后重试。所有上游网络访问均按此方式，范围限于下列 URL，不执行 clone、fetch、pull 或下载源码压缩包。

```bash
set -euo pipefail
rev=c1c08d4bc39acf595a956a93846b9cd257d466af
proxy=${CLASH_HTTP_PROXY:-http://127.0.0.1:7897}
refdir=$(mktemp -d)
while read -r blob path; do
  dest="$refdir/$path"
  mkdir -p "$(dirname "$dest")"
  if ! GIT_NO_LAZY_FETCH=1 git cat-file blob "$blob" > "$dest" 2>/dev/null; then
    curl -q --proxy "$proxy" --noproxy '' --proto '=https' \
      --fail --silent --show-error --connect-timeout 5 --max-time 30 \
      "https://raw.githubusercontent.com/microsoft/vscode/$rev/$path" -o "$dest"
  fi
  test "$(git hash-object --no-filters "$dest")" = "$blob"
done <<'FILES'
6ce266c699eaed7966ff7a792cd9761b7d72c727 src/vs/editor/contrib/find/browser/findDecorations.ts
95194d921e00a42cc806a1800cc28cf1c513974b src/vs/editor/contrib/find/test/browser/findModel.test.ts
52b184cba9e612bfca4e4141976a61682b9929cb src/vs/editor/common/languages/linkComputer.ts
7f887a4a0ca8efa65a6f02bcadc69114555042ee src/vs/editor/test/common/modes/linkComputer.test.ts
63e736652b0b3724a54edfd3d4d71e81894c801a src/vs/editor/contrib/linesOperations/browser/moveLinesCommand.ts
d7d8ce6ee0e3c6a2af576ac6f628e3de384141d8 src/vs/editor/contrib/linesOperations/test/browser/moveLinesCommand.test.ts
8e69736c87b960fe13c23fadfb4abbfba47ccde7 src/vs/editor/contrib/linesOperations/browser/linesOperations.ts
b599882be99be53e0a2ce4b7d24baa9575a6752f src/vs/editor/contrib/linesOperations/test/browser/linesOperations.test.ts
FILES
printf '已校验的参考文件在 %s\n' "$refdir"
```

参考文件只用于对照。实现以本地类型、测试初始化和已有命名为准。

## 2. 修复文件内查找超过 1,000 个结果时的当前序号

**对应改动。** 打开 `findDecorations.ts` 的 `FindDecorations.getCurrentMatchesPosition`。该方法遍历当前范围内的 decorations，现有条件识别 `_FIND_MATCH_DECORATION` 和 `_CURRENT_FIND_MATCH_DECORATION`。在同一条件中加入 `candidateOpts === FindDecorations._FIND_MATCH_NO_OVERVIEW_DECORATION`，仍走原有的 `_getDecorationIndex(candidate.id)`。同一文件在匹配数大于 1,000 时已经使用这个无概览尺标记的类型。保留该阈值、渲染策略和查找框交互。

**先加回归用例。** 从参考文件 `findModel.test.ts` 取含 `issue #288515` 的测试，放入本地 `FindModel` suite，复用本地 `disposables`。构造 1,001 行 `hello`，选中第 900 行第 1 至 6 列，创建搜索状态并搜索 `hello`。断言 `matchesCount === 1001` 且 `matchesPosition === 900`。先在旧实现运行，留存实际结果，再改判断并运行同一测试。整段替换测试文件会混入上游测试框架变更。

**验收。** 用 1,000 行和 1,001 行分别验证初始匹配序号。编辑器内从第 900 项切到下一项再返回，应依次显示 `900 → 901 → 900`，选区随结果移动。打开双栏编辑和已有侧栏，核对查找框仍出现在原编辑器内。

## 3. 修复默认链接识别器把 JSDoc 标签拼入 URL

**对应改动。** 在 `linkComputer.ts` 的 `getClassifier()` 中，把裸 `|` 加到 `FORCE_TERMINATION_CHARACTERS`。在 `LinkComputer.computeLinks()` 的字符分支中移除 `case CharCode.Pipe` 的特殊判断，让它走上述分类器。两处必须配套，原有分支会覆盖新的分类结果。保留星号、中括号、空格和中文标点的现有逻辑。

**先加回归用例。** 从参考文件 `linkComputer.test.ts` 取 `issue #225513` 的 `assertLink` 测试，使用本地 helper 核对 URL 和命中范围。已隔离实测 `{@link https://example.org/a|Label}` 在旧实现中识别为 `https://example.org/a|Label`，在上游实现中识别为 `https://example.org/a`。同样留存改动前后测试结果。

**验收与已知差异。** 纯文本中的裸 `|` 也会结束默认链接，实际 URL 路径中的竖线应写为 `%7C`。用 `https://example.org/a%7Cb` 验证整个地址可点击，用 `https://example.org/a。` 验证句号排除在外。先用纯文本验证默认提供器，再在 TS 文件的 JSDoc 中核对 Cmd/Ctrl+点击的目标。TS 扩展如有不同结果，记录实际提供者和行为，避免把扩展的问题算入默认识别器的测试结果。

## 4. 移动行后保留选区（功能 3）

**改动点。** 在 `moveLinesCommand.ts` 的 `MoveLinesCommand.computeCursorState` 中，将第二个独立 `if` 改成 `else if`。第一条分支 `_moveEndPositionDown` 把选区终点恢复到下一行首列；第二条分支 `_moveEndLineSelectionShrink` 把终点设在第 2 列。两项标记可能同时成立，应让第一条分支优先。移植范围限于这个判断，沿用本地 `getEditOperations` 和缩进规则。

**回归用例。** 从 `moveLinesCommand.test.ts` 取 `issue #117255: moving lines preserves a selection ending at the next line` 和 `moving lines preserves a selection ending within removed indentation` 两例。第一例在 `['foo;', '', 'foo: {', '}']` 上将选区 `(1,1) → (3,1)` 下移，预期变为 `(2,5) → (4,1)`；反向选择应为 `(4,1) → (2,5)`。上移后分别恢复原始文本、锚点和活动端。第二例的终点在被移除的缩进内，仍须走原有收缩分支，期望选区 `(1,1) → (2,2)`。

**桌面验收。** 用现有上移、下移命令分别验证自动缩进、正反向选择和两个互不重叠的多光标选区。移动后输入临时文本，只应替换高亮范围；撤销输入后再撤销移动，核对原始内容。

## 5. 添加反转行顺序命令（功能 4）

**改动点。** 在 `linesOperations.ts` 移植并导出 `ReverseLinesAction`，在现有行操作注册区调用 `registerEditorAction(ReverseLinesAction)`。使用上游 ID `editor.action.reverseLines`、本地化键 `lines.reverseLines` 和 `EditorContextKeys.writable`，入口为现有命令面板。沿用本地 `EditorAction` 支持的选项，省略上游 `canTriggerInlineEdits`。用一次 `editor.executeEdits` 提交所有编辑及结果选区，沿用相邻命令前后各一次 `pushUndoStop()` 的方式。

**操作范围。** 与上游一致，只有一个光标或单个选区只占一行时，命令会反转**整份文件**，即使只选了几个字。跨行选区反转覆盖的整行，终点恰在下一行第 1 列时排除该行。多个分离选区分别反转各自范围。保留末尾换行和原有 EOL，让光标及选区端点跟随原来的文本行。

**回归用例。** 将参考 `linesOperations.test.ts` 的 `ReverseLinesAction` suite 及所需 import 移入本地测试，复用 `withTestCodeEditor` 和 `executeAction`。覆盖整文件、部分行、多选区、光标重定位及文件末尾空行。另查两个边界：空文档或只有一行时直接返回，避免对第 0 行取列号；多个选区按整行扩展后若范围重叠，执行前先识别冲突，本次操作整体保持原文和选区，避免提交重叠编辑。为这两个边界加针对性断言。

**桌面验收。** 在 CRLF 文件 `A / B / C / D` 中从 B 行中间选到 D 行首，执行后应为 `A / C / B / D`，末尾换行状态一致；撤销一次恢复原文和原选区，重做一次得到同一结果。用命令面板验证单行局部选择会反转整份文件，并确认只读编辑器的命令入口不可执行。

## 6. 编译与回归

使用 `.nvmrc` 指定的 Node 20.18.2 和本仓库现有 npm 流程。优先使用匹配当前工作树的依赖。干净环境按仓库流程安装依赖并先执行 `npm run buildreact` 生成首次编译所需资源。若依赖安装或测试环境准备涉及访问 VS Code 上游，沿用本机 Clash 代理。安装包或浏览器可使用已有缓存。以下命令从仓库根目录运行，针对性用例先在旧源码编译后运行，再在相应实现改完并重新编译后运行。

```bash
nvm use
npm run compile-client
npm run test-browser -- --browser chromium --run src/vs/editor/contrib/find/test/browser/findModel.test.ts
npm run test-browser -- --browser chromium --run src/vs/editor/test/common/modes/linkComputer.test.ts
npm run test-browser -- --browser chromium --run src/vs/editor/contrib/linesOperations/test/browser/moveLinesCommand.test.ts
npm run test-browser -- --browser chromium --run src/vs/editor/contrib/linesOperations/test/browser/linesOperations.test.ts
```

记录四套测试的通过数和失败名称。以同一份临时工作区及配置副本做人工回归，检查分屏、聊天历史显隐、字符串内补全、保存和撤销。只在源码检查通过而桌面环境不可用时，交接报告中分别标记已验证和待验证的项目。

## 7. 最后一项改动，将 Aster 基座版本设为 `1.150.0`

在四项编辑器补丁完成并通过目标测试后，单独修改根 `product.json` 的 `version`，从 `"1.95.0"` 改为 `"1.150.0"`。本轮版本断言为 `product.version === '1.150.0'`、`product.orbitVersion === '1.1.1'`、`package.version === '1.1.1'`。若接手分支已发布新的 Aster 版本，后两项使用开工时记录的值。桌面、Web 和 Remote 打包流程已分别在 `build/gulpfile.vscode.js`、`build/gulpfile.vscode.web.js` 和 `build/gulpfile.reh.js` 读取 `product.version`，非 stable 质量渠道可附带既有后缀。`src/vs/platform/product/common/product.ts` 中的 `1.95.0-dev` 属于无产品注入的 Code OSS Web 开发兜底，正式 Aster 包验收应走有产品配置的入口。

```bash
node -e "const a=require('node:assert/strict'), p=require('./product.json'), k=require('./package.json'); a.equal(p.version,'1.150.0'); a.equal(p.orbitVersion,'1.1.1'); a.equal(k.version,'1.1.1')"
```

**改号的兼容性影响。** Aster 的扩展市场按 `productService.version` 筛选版本，扩展扫描器使用它校验 `engines.vscode`，扩展宿主将相同值作为 `vscode.version` 传给扩展。改号会放行部分过去被拦住的扩展版本，其中使用较新 API 的扩展可能在激活或执行命令时失败。本轮代码仍为 1.99.0 派生实现加上本执行单中的四项改进。发布记录应写明移植的功能范围。

**改号验收。** 完全重启开发实例，在预览桌面包中检查 `resources/app/product.json`（macOS 为 `.app/Contents/Resources/app/product.json`）和“关于”中的基座版本。使用隔离的用户目录和扩展目录，按以下顺序验证。

1. 在改号前后分别运行一个已有、已知能工作的扩展命令，记录扩展 ID、版本、激活状态和日志。使用扩展开发宿主中的最小探针读取 `vscode.version`，stable 包应为 `1.150.0`。
2. 选一个用户实际使用且可能获得更高版本的扩展，记录改号前后市场选择的版本、该版本的 `engines.vscode`、激活结果和一个核心命令的实测结果。只看到安装成功还不足以证明该扩展可用。
3. 若现有用户扩展升级后出现 `undefined` API 或 activation error，记录扩展 ID、确切版本和触发命令。预览包停止晋级，单独回退改号补丁并重验。需要恢复先前扩展版本时，在预览配置副本中恢复，已更新的扩展不会随二进制回退自动降级。四个编辑器补丁可独立保留。

## 9. 实施记录

执行基线 `24bb091330b77856859e6acdda44031798cd8931`，最终交付 9 个改动文件（8 个编辑器实现/测试文件，1 个 `product.json`）。

| 项目 | 结果 |
| --- | --- |
| 查找序号回归 | 改动前 `899 !== 900`；改动后 `findModel.test.ts` 44 passing |
| 链接识别回归 | 改动前范围包含 `\|LinkText`；改动后 `linkComputer.test.ts` 14 passing |
| 移动行回归 | 改动前终点列为 2；改动后 `moveLinesCommand.test.ts` 15 passing |
| 反转行与守卫 | `linesOperations.test.ts` 55 passing（含空文档、重叠扩展选区两个守卫用例） |
| Node 测试 | `npm run test-node`：5205 passing，113 pending |
| Lint | 8 个改动文件 0 error，8 个既有 `code-import-patterns` warning |
| 客户端编译 | `npm run compile-client`：0 errors；`out/main.js` 已生成 |
| 完整构建 | `npm run compile`：0 errors，客户端、扩展与 React 产物全部生成 |
| 版本断言 | `product.version = 1.150.0`、`orbitVersion = 1.1.1`、`package.version = 1.1.1` |
| 本地启动 | Aster Dev 窗口正常打开，编辑区、聊天、Agents、终端布局保持原样；无扩展激活失败，仅有 Electron `DEP0168` 弃用警告 |

完整构建首次失败的原因是新工作树只链接了扩展根目录依赖，`json-language-features/server` 等嵌套 `node_modules` 缺失，语言服务器类型被解析为 `any`。补齐扩展根目录及嵌套依赖、`.vscode/extensions` 开发依赖后，`npm run compile` 0 errors。该修复属于本地开发环境准备，未改动任何扩展源码。

## 10. 交付给发起人

附上五项补丁的差异或提交号、实际基线 SHA、八个参考文件的哈希、四套目标测试的运行结果、人工冒烟平台，以及最终包的基座和 Aster 版本。列出有实测结果的扩展及任何未完成的验证。提交前用 `git diff --check` 和 `git diff --name-only` 核对未暂存文件，对已暂存变更使用 `--cached`，对已提交补丁使用开工时的 SHA 与 `HEAD` 比较。
