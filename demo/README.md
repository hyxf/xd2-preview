# D2 Preview 示例集

本目录按 D2 语法能力与扩展预览能力维护示例。打开任意 `.d2` 文件后，可用命令面板运行 **xD2 Preview: Open Preview**；带有相对导入的示例请从本目录内打开主文件。

## 示例目录

| 示例 | 覆盖内容 |
| --- | --- |
| [01-basic.d2](01-basic.d2) | 节点、连接、标签、注释 |
| [03-shapes.d2](03-shapes.d2) | 常见形状和 D2 特殊形状 |
| [04-containers-grid.d2](04-containers-grid.d2) | 嵌套容器、容器标签、网格 |
| [05-connections.d2](05-connections.d2) | 连接方向、链式连接、连接标签、箭头和线型 |
| [06-styles-classes.d2](06-styles-classes.d2) | 样式、颜色、填充图案、类和批量样式 |
| [07-variables.d2](07-variables.d2) | 变量、替换、D2 配置变量 |
| [08-sequence.d2](08-sequence.d2) | 时序图、参与者、消息、分组、自消息和备注 |
| [09-sql-erd.d2](09-sql-erd.d2) | SQL 表、字段类型、约束和外键关系 |
| [10-links-tooltips.d2](10-links-tooltips.d2) | 链接和悬停提示 |
| [11-text-code.d2](11-text-code.d2) | Markdown 文本和代码形状 |
| [02-imports/main.d2](02-imports/main.d2) | 相对导入及被导入文件变化后的预览刷新 |
| [13-preview-options.d2](13-preview-options.d2) | 主题、布局引擎、草图模式的源码设置与预览菜单覆盖 |
| [14-animation.d2](14-animation.d2) | 形状动画和沿连接移动的内置图标 |
| [15-uml-classes.d2](15-uml-classes.d2) | UML 类、字段、方法和可见性 |
| [16-legend-globs.d2](16-legend-globs.d2) | 图例、通配符选择器和批量样式 |
| [99-invalid-syntax.d2](99-invalid-syntax.d2) | 故意包含语法错误，用于查看错误面板 |

## Mermaid 示例

- [17-mermaid-architecture.mmd](17-mermaid-architecture.mmd) 是独立的 Mermaid 流程图源码示例。当前扩展只预览 `.d2` 文件，因此该文件作为 Mermaid 语法参考，不会由 xD2 Preview 渲染。

## 示例与当前预览的边界

- `shape: image`、外部图标和本地图片依赖额外图像资源；目前预览消息只收集 D2 导入文件，未将图片资源打包进 Webview，因此暂不把它们列为可运行示例。
- D2 的 layers、scenarios、steps 可定义多画板内容；当前预览渲染默认画板，尚无画板切换器，因此暂不作为扩展预览示例承诺。
- PNG/SVG 导出、拖动、适应窗口、缩放、侧栏锁定等属于扩展交互，不是 D2 源码语法；在预览工具栏或侧栏标题栏体验。

新增示例时，请将它登记在上表，保持示例文件自包含（导入示例除外），并优先使用不依赖网络的内容。

## D2 语法参考

- [D2 Tour](https://d2lang.com/tour/)
- [Shapes and connections](https://d2lang.com/tour/shapes/)、[containers](https://d2lang.com/tour/containers/)、[layouts](https://d2lang.com/tour/layouts/)
- [Styles](https://d2lang.com/tour/style/)、[classes](https://d2lang.com/tour/classes/)、[legend](https://d2lang.com/tour/legend/)
- [Sequence diagrams](https://d2lang.com/tour/sequence-diagrams/)、[SQL tables](https://d2lang.com/tour/sql-tables/)、[UML classes](https://d2lang.com/tour/uml-classes/)
- [Imports](https://d2lang.com/tour/imports/)、[variables](https://d2lang.com/tour/vars/)、[animation](https://d2lang.com/tour/animation/)
