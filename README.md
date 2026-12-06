# xD2 Preview

轻量的 VS Code D2 图表预览扩展。扩展使用随包提供的 D2.js WebAssembly 引擎，在 Webview 中离线渲染 `.d2` 文件，不依赖外部 CDN，也不要求单独安装 D2 CLI。

需要 VS Code 1.106 或更高版本。

## 支持的文件

- `.d2` 文件
- VS Code 的 `d2` 语言模式

## 打开预览

在 D2 文件中，可从命令面板、编辑器标题栏、编辑器上下文菜单或资源管理器菜单打开预览：

- **xD2 Preview: Open Preview**：在当前编辑器组打开。
- **xD2 Preview: Open Preview to the Side**：在旁边的编辑器组打开。
- **xD2 Preview: Open Preview in Side Panel**：在 xD2 Preview 侧栏打开。

默认快捷键：

- `Ctrl+Shift+V`（macOS：`Cmd+Shift+V`）：打开预览。
- `Ctrl+K V`（macOS：`Cmd+K V`）：在旁边打开预览。

编辑器预览按源文件复用，文件修改后自动更新。侧栏默认跟随活动的 D2 文件；锁定后保持当前文件。侧栏标题栏提供锁定或解锁、刷新以及将预览弹出到编辑器标签页的操作。源文件被删除后，会清空预览并移除相关操作。

## 更新扩展

在命令面板运行 **xD2: Check for Updates** 可立即检查稳定版。默认情况下，扩展启动 15 秒后会自动检查，每 24 小时最多一次。可通过 `d2Preview.update.enabled` 关闭更新检查，或通过 `d2Preview.update.autoCheck` 关闭自动检查。发现新版本后可查看发布说明、稍后处理或忽略该版本；低于最低受支持版本时会要求升级。选择 **Upgrade Now** 后，xD2 会下载 VSIX、验证 SHA-256，并交由 VS Code 安装。

推送稳定语义版本标签（例如 `v0.0.3`）会触发 GitHub Actions 构建 VSIX、生成校验和并创建 GitHub Release，随后将更新清单部署到 GitHub Pages。仓库的 Pages 构建来源需设为 **GitHub Actions**；可设置仓库变量 `XD2_MINIMUM_SUPPORTED_VERSION` 指定最低受支持版本，默认值为 `0.0.0`。

## 预览操作

- 图表画布背景与渲染后的 D2 主题保持一致；手动选择深色主题时，图表周围画布也会使用对应的深色背景。
- 工具栏支持默认开启的拖动、适应窗口、重置、缩小和放大；“更多”菜单提供导出操作。
- 导出支持 SVG 和 PNG，通过 VS Code 保存对话框选择文件位置。
- 鼠标滚轮缩放默认关闭；“更多”菜单显示当前开启/关闭状态，可在其中切换，也可设置 `d2.preview.scrollZoom`。灵敏度可通过 `d2.preview.scrollZoomStep` 配置，范围为 `0.005`–`0.1`，默认 `0.02`（每个滚轮事件约缩放 0.7%）；调小会更慢。
- “更多”菜单可为当前 D2 文件单独选择浅色或深色 D2 主题、布局引擎和草图模式；选择保存在当前工作区，不会影响同一文件夹内的其他 D2 预览。主题按浅色、深色分组，一级菜单会显示当前值，显式选择会高亮标记，不会随 VS Code 外观自动切换。选择“diagram”会恢复跟随图表源码设置。
- 编辑源文件时会保留当前缩放和平移位置；连续输入会合并为一次渲染。
- D2 语法错误会显示在可滚动的错误面板中，错误状态会先重置旧图表视口。
- D2 图表的主题、布局、草图、动画和样式由 D2 源码配置控制，预览遵循 D2.js 渲染结果。
- 点击图表链接会交给 VS Code 打开。链接支持 `http`、`https`、`mailto`、`tel` 和 `vscode` 协议；其他协议不会在预览中激活。
- 工作区内的相对 `.d2` 导入会随主文件一并解析；被导入的 D2 文件修改、创建或删除后，已打开的预览会刷新。

## 示例

[`demo/`](demo/) 按 D2 语法和预览功能整理了示例，并在 [`demo/README.md`](demo/README.md) 维护覆盖清单、故意错误样例及当前预览边界。

## 引擎与离线支持

图表语言和引擎由 [D2 上游项目](https://github.com/d2lang/d2)维护。本扩展使用上游的 [D2.js](https://www.d2lang.com/tour/d2js/) 浏览器运行时，通过 [`@d2lang/d2`](https://www.npmjs.com/package/@d2lang/d2) 在 Webview 中调用 WebAssembly 引擎；当前项目固定使用 `0.3.0`。升级引擎时请检查 [D2 发布说明](https://github.com/d2lang/d2/releases)及 D2.js 文档，并确认预览、导入和导出行为与新版本兼容。

WebAssembly 引擎、Worker 和运行时代码随扩展打包，预览不调用 CDN，离线可用，也不要求单独安装 D2 CLI。D2.js 的许可证为 MPL-2.0；许可证和第三方声明包含在 VSIX 的 `out/licenses/` 目录。

## 开发

项目使用 `package.json` 中固定的 pnpm 版本。

- `pnpm build`：构建扩展与 D2 Webview 资源。
- `pnpm start`：构建扩展，并在扩展开发窗口中打开 `demo/` 示例工作区。
- `pnpm check:all`：运行 ESLint、Prettier 和 TypeScript 检查。
- `pnpm watch`：监听扩展入口；Webview 源码或资源变更后重新运行 `pnpm build`。
- 在 VS Code 中按 F5，然后打开 `.d2` 文件进行手动调试。
