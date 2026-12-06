# 代理指引

## 项目目标

这是一个轻量 VS Code D2 `.d2` 预览扩展。使用随扩展打包的 `@d2lang/d2` WebAssembly 引擎在 Webview 中渲染图表；不提供 Markdown 预览，不引入 Markdown 渲染或外部 CDN 运行时。

## 支持范围

- 支持 `.d2` 扩展名和 VS Code `d2` 语言 ID。
- 最低支持 VS Code 1.106；侧栏视图容器为 `secondarySidebar`。
- D2 Web Worker 和 WebAssembly 资源随扩展打包，预览离线可用。
- 图表源码不作为 HTML 注入；D2 生成的 SVG 在放入 DOM 前解析并移除脚本、foreignObject、事件属性和 javascript: 链接；错误文本使用 `textContent` 显示。
- 预览支持 SVG/PNG 导出、默认开启的拖动、适应窗口、缩小、放大、重置，以及由 `d2.preview.scrollZoom` 控制的滚轮缩放。滚轮缩放默认关闭。
- 预览支持通过资源范围设置或“更多”菜单覆盖 D2 主题、布局引擎和草图模式；恢复为 `diagram` 时遵循图表源码。
- 清理后的 SVG 链接由 VS Code 打开，只允许 `http`、`https`、`mailto`、`tel` 和 `vscode` 协议。
- 导出文件通过 VS Code 保存对话框写入。
- 编辑器预览按源 URI 复用，源文档变化时更新对应预览。
- 侧栏预览默认跟随活动 D2 文档；锁定后保持当前源文件。没有源文件时不能锁定。标题栏提供锁定、刷新和弹出到编辑器操作。源文件失效或删除后清理侧栏预览和相关上下文状态。
- 错误面板显示前重置旧图表的缩放和平移；错误信息由可滚动的面板承载。
- 新增或修改用户可见的预览行为时，同步更新 `README.md`。

## 架构

- `src/extension.ts` 导出桌面版扩展入口。
- `src/extension-common.ts` 注册预览命令、Webview 侧栏提供器及文档和活动编辑器事件监听器。
- `src/preview-provider.ts` 管理编辑器预览、侧栏预览、源文档状态、Webview 消息和 HTML。
- `media/webview/d2-entry.js` 是浏览器端入口，负责 D2 渲染、SVG 安全处理、错误显示、导出和缩放交互。
- `media/webview/preview.css` 提供 Webview 样式。
- `scripts/build.js` 打包扩展与 D2 Webview；D2.js 在 Webview 中使用 Blob URL 启动内置 Worker，以满足 Webview 的同源限制。
- `package.json` 声明命令、快捷键、菜单、视图、语言、设置和依赖。

## 开发

- 包管理器使用 `package.json` 中固定的 pnpm 版本。
- 构建：`pnpm build`
- ESLint、Prettier 和 TypeScript 检查：`pnpm check:all`
- 监听扩展入口：`pnpm watch`。Webview 源码或资源变更后重新运行 `pnpm build`。
- 手动调试：在 VS Code 中按 F5，然后打开 `.d2` 文件。
