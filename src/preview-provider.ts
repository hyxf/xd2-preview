import * as vscode from 'vscode';
import themeCatalog from '../media/webview/theme-catalog.json';

export const SIDE_PANEL_VIEW_ID = 'xd2-preview.sidePanelView';
const LOCKED_CONTEXT = 'xd2-preview.sidePanelLocked';
const HAS_SOURCE_CONTEXT = 'xd2-preview.sidePanelHasSource';

function isD2Document(document: vscode.TextDocument): boolean {
  return document.languageId === 'd2' || /\.d2$/i.test(document.fileName);
}

type WebviewTarget = vscode.WebviewPanel | vscode.WebviewView;

type RenderInput = {
  input: { inputPath: string; fs: Record<string, string> } | string;
  dependencies: string[];
};

type PreviewOverride = {
  theme?: number | null;
  layout?: 'diagram' | 'dagre' | 'elk' | 'tala';
  sketch?: boolean | null;
};

const PREVIEW_OVERRIDES_KEY = 'd2.previewOverrides';

function uriMatchesFileOrDirectory(
  uri: vscode.Uri,
  paths: readonly vscode.Uri[],
): boolean {
  return paths.some((path) => {
    if (path.scheme !== uri.scheme || path.authority !== uri.authority) {
      return false;
    }
    const basePath = path.path.replace(/\/+$/, '') || '/';
    return (
      uri.path === basePath ||
      uri.path.startsWith(`${basePath === '/' ? '' : basePath}/`)
    );
  });
}

function scrollZoomEnabled(): boolean {
  return vscode.workspace
    .getConfiguration('d2.preview')
    .get<boolean>('scrollZoom', false);
}

function scrollZoomStep(): number {
  const step = vscode.workspace
    .getConfiguration('d2.preview')
    .get<number>('scrollZoomStep', 0.02);
  return Number.isFinite(step) && step >= 0.005 && step <= 0.1 ? step : 0.02;
}

function previewOptions(
  sourceUri: vscode.Uri,
  override: PreviewOverride | undefined,
): {
  layout?: 'dagre' | 'elk' | 'tala';
  themeID?: number;
  sketch?: boolean;
} {
  const config = vscode.workspace.getConfiguration('d2.preview', sourceUri);
  const layout = override?.layout ?? config.get<string>('layout', 'diagram');
  const themeID =
    override && 'theme' in override
      ? override.theme
      : config.get<number | null>('theme', null);
  const sketch =
    override && 'sketch' in override
      ? override.sketch
      : config.get<boolean | null>('sketch', null);
  return {
    ...(layout === 'dagre' || layout === 'elk' || layout === 'tala'
      ? { layout }
      : {}),
    ...(typeof themeID === 'number' ? { themeID } : {}),
    ...(typeof sketch === 'boolean' ? { sketch } : {}),
  };
}

export default class PreviewProvider implements vscode.WebviewViewProvider {
  private readonly panels = new Map<string, vscode.WebviewPanel>();
  private readonly initializedWebviews = new WeakSet<object>();
  private readonly syncRevisions = new WeakMap<object, number>();
  private readonly renderDependencies = new WeakMap<object, Set<string>>();
  private previewOverrides: Record<string, PreviewOverride>;
  private previewOverrideWrite: Promise<void> = Promise.resolve();
  private sidePanel: vscode.WebviewView | undefined;
  private sidePanelSource: vscode.Uri | undefined;
  private sidePanelLocked = false;

  constructor(private readonly context: vscode.ExtensionContext) {
    this.previewOverrides = context.workspaceState.get<
      Record<string, PreviewOverride>
    >(PREVIEW_OVERRIDES_KEY, {});
  }

  public async openPreview(
    uri: vscode.Uri | undefined,
    beside: boolean,
  ): Promise<void> {
    const sourceUri = uri ?? vscode.window.activeTextEditor?.document.uri;
    if (!sourceUri) {
      return;
    }
    const document = await vscode.workspace.openTextDocument(sourceUri);
    if (!isD2Document(document)) {
      return;
    }

    const key = sourceUri.toString();
    let panel = this.panels.get(key);
    if (panel) {
      panel.reveal(
        beside ? vscode.ViewColumn.Beside : vscode.ViewColumn.Active,
      );
    } else {
      panel = vscode.window.createWebviewPanel(
        'xd2-preview.preview',
        `${sourceUri.path.split('/').filter(Boolean).pop() || 'D2'} Preview`,
        beside ? vscode.ViewColumn.Beside : vscode.ViewColumn.Active,
        {
          enableScripts: true,
          localResourceRoots: [this.context.extensionUri],
        },
      );
      this.panels.set(key, panel);
      const createdPanel = panel;
      panel.onDidDispose(() => {
        const currentSourceUri = this.sourceUriForPanel(createdPanel);
        if (
          currentSourceUri &&
          this.panels.get(currentSourceUri.toString()) === createdPanel
        ) {
          this.panels.delete(currentSourceUri.toString());
        }
      });
      panel.webview.onDidReceiveMessage((message: unknown) => {
        const currentSourceUri = this.sourceUriForPanel(createdPanel);
        if (!currentSourceUri) {
          return;
        }
        if ((message as { command?: unknown } | null)?.command === 'ready') {
          void this.syncPanel(createdPanel, currentSourceUri);
        } else if (
          (message as { command?: unknown } | null)?.command ===
            'setScrollZoom' ||
          this.isCurrentWebviewMessage(createdPanel, currentSourceUri, message)
        ) {
          void this.handleMessage(currentSourceUri, message);
        }
      });
    }
    this.render(panel, document);
  }

  public async openPreviewInSidePanel(uri?: vscode.Uri): Promise<void> {
    const sourceUri = uri ?? vscode.window.activeTextEditor?.document.uri;
    if (!sourceUri) {
      return;
    }
    const document = await vscode.workspace.openTextDocument(sourceUri);
    if (!isD2Document(document)) {
      return;
    }
    if (!this.sidePanelLocked || !this.sidePanelSource) {
      this.sidePanelSource = sourceUri;
    }
    await this.updateSidePanelContext();
    await vscode.commands.executeCommand(`${SIDE_PANEL_VIEW_ID}.focus`);
    if (this.sidePanel) {
      const panelDocument = await vscode.workspace.openTextDocument(
        this.sidePanelSource ?? sourceUri,
      );
      this.render(this.sidePanel, panelDocument);
    }
  }

  public resolveWebviewView(view: vscode.WebviewView): void {
    this.sidePanel = view;
    view.webview.options = {
      enableScripts: true,
      localResourceRoots: [this.context.extensionUri],
    };
    view.webview.onDidReceiveMessage((message: unknown) => {
      if ((message as { command?: unknown } | null)?.command === 'ready') {
        if (this.sidePanelSource) {
          void this.syncSidePanel(this.sidePanelSource);
        } else {
          void view.webview.postMessage({ command: 'clearSource' });
        }
        return;
      }
      const sourceUri = this.sidePanelSource;
      if (
        sourceUri &&
        ((message as { command?: unknown } | null)?.command ===
          'setScrollZoom' ||
          this.isCurrentWebviewMessage(view, sourceUri, message))
      ) {
        void this.handleMessage(sourceUri, message);
      }
    });
    view.onDidChangeVisibility(() => {
      if (view.visible) {
        void this.refreshSidePanel();
      }
    });
    view.onDidDispose(() => {
      if (this.sidePanel === view) {
        this.sidePanel = undefined;
      }
    });
    const activeDocument = vscode.window.activeTextEditor?.document;
    if (
      !this.sidePanelSource &&
      activeDocument &&
      isD2Document(activeDocument)
    ) {
      this.sidePanelSource = activeDocument.uri;
    }
    if (this.sidePanelSource) {
      void this.refreshSidePanel();
    } else {
      this.showSidePanelEmptyState(view);
    }
    void this.updateSidePanelContext();
  }

  public updateDocument(document: vscode.TextDocument): void {
    if (!isD2Document(document)) {
      return;
    }
    const changedUri = document.uri.toString();
    for (const [source, panel] of this.panels) {
      const dependencies = this.renderDependencies.get(panel.webview);
      if (source === changedUri || dependencies?.has(changedUri)) {
        void this.syncPanel(panel, vscode.Uri.parse(source));
      }
    }
    const sidePanelDependencies = this.sidePanel
      ? this.renderDependencies.get(this.sidePanel.webview)
      : undefined;
    if (
      this.sidePanelSource &&
      this.sidePanel &&
      (this.sidePanelSource.toString() === changedUri ||
        sidePanelDependencies?.has(changedUri))
    ) {
      void this.syncSidePanel(this.sidePanelSource);
    }
  }

  public async onFilesCreated(files: readonly vscode.Uri[]): Promise<void> {
    for (const [source, panel] of this.panels) {
      const dependencies = this.renderDependencies.get(panel.webview);
      if (
        dependencies &&
        [...dependencies].some((dependency) =>
          uriMatchesFileOrDirectory(vscode.Uri.parse(dependency), files),
        )
      ) {
        void this.syncPanel(panel, vscode.Uri.parse(source));
      }
    }
    if (!this.sidePanelSource || !this.sidePanel) {
      return;
    }
    const dependencies = this.renderDependencies.get(this.sidePanel.webview);
    if (
      dependencies &&
      [...dependencies].some((dependency) =>
        uriMatchesFileOrDirectory(vscode.Uri.parse(dependency), files),
      )
    ) {
      await this.syncSidePanel(this.sidePanelSource);
    }
  }

  public updateScrollZoom(): void {
    const enabled = scrollZoomEnabled();
    const step = scrollZoomStep();
    for (const panel of this.panels.values()) {
      void panel.webview.postMessage({
        command: 'updateScrollZoom',
        enabled,
        step,
      });
    }
    if (this.sidePanel) {
      void this.sidePanel.webview.postMessage({
        command: 'updateScrollZoom',
        enabled,
        step,
      });
    }
  }

  public updatePreviewOptions(
    shouldUpdate?: (sourceUri: vscode.Uri) => boolean,
  ): void {
    for (const [source, panel] of this.panels) {
      const sourceUri = vscode.Uri.parse(source);
      if (!shouldUpdate || shouldUpdate(sourceUri)) {
        this.postPreviewOptions(panel, sourceUri);
      }
    }
    if (
      this.sidePanelSource &&
      this.sidePanel &&
      (!shouldUpdate || shouldUpdate(this.sidePanelSource))
    ) {
      this.postPreviewOptions(this.sidePanel, this.sidePanelSource);
    }
  }

  public async onFilesRenamed(
    files: readonly { oldUri: vscode.Uri; newUri: vscode.Uri }[],
  ): Promise<void> {
    const renamedOverrides: Record<string, PreviewOverride> = {};
    for (const [source, override] of Object.entries(this.previewOverrides)) {
      const sourceUri = vscode.Uri.parse(source);
      const renamedUri = this.uriAfterRename(sourceUri, files) ?? sourceUri;
      renamedOverrides[renamedUri.toString()] = override;
    }
    const previousOverrideKeys = Object.keys(this.previewOverrides);
    const renamedOverrideKeys = Object.keys(renamedOverrides);
    if (
      previousOverrideKeys.length !== renamedOverrideKeys.length ||
      renamedOverrideKeys.some(
        (source) =>
          !Object.prototype.hasOwnProperty.call(this.previewOverrides, source),
      )
    ) {
      this.previewOverrides = renamedOverrides;
      try {
        await this.persistPreviewOverrides(renamedOverrides);
      } catch (error) {
        void vscode.window.showErrorMessage(
          `无法迁移重命名文件的预览设置：${String(error)}`,
        );
      }
    }

    for (const [source, panel] of [...this.panels]) {
      const sourceUri = vscode.Uri.parse(source);
      const renamedUri = this.uriAfterRename(sourceUri, files);
      if (renamedUri) {
        this.panels.delete(source);
        const conflictingPanel = this.panels.get(renamedUri.toString());
        if (conflictingPanel && conflictingPanel !== panel) {
          this.panels.delete(renamedUri.toString());
          conflictingPanel.dispose();
        }
        this.panels.set(renamedUri.toString(), panel);
        panel.title = `${renamedUri.path.split('/').filter(Boolean).pop() || 'D2'} Preview`;
        void this.syncPanel(panel, renamedUri);
        continue;
      }
      const dependencies = this.renderDependencies.get(panel.webview);
      if (
        dependencies &&
        [...dependencies].some((dependency) =>
          this.uriAfterRename(vscode.Uri.parse(dependency), files),
        )
      ) {
        void this.syncPanel(panel, sourceUri);
      }
    }

    if (!this.sidePanelSource) {
      return;
    }
    const sourceUri = this.sidePanelSource;
    const renamedSourceUri = this.uriAfterRename(sourceUri, files);
    if (renamedSourceUri) {
      this.sidePanelSource = renamedSourceUri;
      await this.updateSidePanelContext();
      await this.syncSidePanel(renamedSourceUri);
      return;
    }
    const dependencies = this.sidePanel
      ? this.renderDependencies.get(this.sidePanel.webview)
      : undefined;
    if (
      dependencies &&
      [...dependencies].some((dependency) =>
        this.uriAfterRename(vscode.Uri.parse(dependency), files),
      )
    ) {
      await this.syncSidePanel(sourceUri);
    }
  }

  public async onActiveEditorChanged(
    editor: vscode.TextEditor | undefined,
  ): Promise<void> {
    if (this.sidePanelLocked) {
      return;
    }
    if (!editor || !isD2Document(editor.document)) {
      const sourceUri = this.sidePanelSource;
      if (sourceUri) {
        await this.clearSidePanelSource(sourceUri);
      } else if (this.sidePanel) {
        this.showSidePanelEmptyState(this.sidePanel);
      }
      return;
    }
    this.sidePanelSource = editor.document.uri;
    await this.updateSidePanelContext();
    if (this.sidePanelSource?.toString() === editor.document.uri.toString()) {
      this.renderSidePanel(editor.document);
    }
  }

  public async onFilesDeleted(files: readonly vscode.Uri[]): Promise<void> {
    const remainingOverrides = Object.fromEntries(
      Object.entries(this.previewOverrides).filter(
        ([source]) =>
          !uriMatchesFileOrDirectory(vscode.Uri.parse(source), files),
      ),
    );
    if (
      Object.keys(remainingOverrides).length !==
      Object.keys(this.previewOverrides).length
    ) {
      this.previewOverrides = remainingOverrides;
      try {
        await this.persistPreviewOverrides(remainingOverrides);
      } catch (error) {
        void vscode.window.showErrorMessage(
          `无法清理已删除文件的预览设置：${String(error)}`,
        );
      }
    }
    const sourceUri = this.sidePanelSource;
    for (const [source, panel] of this.panels) {
      const panelSource = vscode.Uri.parse(source);
      if (uriMatchesFileOrDirectory(panelSource, files)) {
        this.syncRevisions.set(
          panel.webview,
          (this.syncRevisions.get(panel.webview) ?? 0) + 1,
        );
        this.renderDependencies.delete(panel.webview);
        this.panels.delete(source);
        panel.dispose();
        continue;
      }
      const dependencies = this.renderDependencies.get(panel.webview);
      if (
        dependencies &&
        [...dependencies].some((dependency) =>
          uriMatchesFileOrDirectory(vscode.Uri.parse(dependency), files),
        )
      ) {
        void this.syncPanel(panel, panelSource);
      }
    }
    if (sourceUri && uriMatchesFileOrDirectory(sourceUri, files)) {
      this.sidePanelLocked = false;
      await this.clearSidePanelSource(sourceUri);
      return;
    }
    if (sourceUri && this.sidePanel) {
      const dependencies = this.renderDependencies.get(this.sidePanel.webview);
      if (
        dependencies &&
        [...dependencies].some((dependency) =>
          uriMatchesFileOrDirectory(vscode.Uri.parse(dependency), files),
        )
      ) {
        await this.syncSidePanel(sourceUri);
      }
    }
  }

  public async setSidePanelLock(locked: boolean): Promise<void> {
    if (locked && !this.sidePanelSource) {
      return;
    }
    this.sidePanelLocked = locked;
    await this.updateSidePanelContext();
    if (!locked) {
      await this.onActiveEditorChanged(vscode.window.activeTextEditor);
    }
  }

  public toggleSidePanelLock(): Promise<void> {
    return this.setSidePanelLock(!this.sidePanelLocked);
  }

  public async refreshSidePanel(): Promise<void> {
    if (!this.sidePanelSource || !this.sidePanel) {
      return;
    }
    const sourceUri = this.sidePanelSource;
    const view = this.sidePanel;
    try {
      const document = await vscode.workspace.openTextDocument(sourceUri);
      if (
        this.sidePanelSource?.toString() !== sourceUri.toString() ||
        this.sidePanel !== view
      ) {
        return;
      }
      if (isD2Document(document)) {
        this.renderSidePanel(document);
      } else {
        await this.clearSidePanelSource(sourceUri);
      }
    } catch {
      await this.clearSidePanelSource(sourceUri);
    }
  }

  public async popOutSidePanelPreview(): Promise<void> {
    const sourceUri = this.sidePanelSource;
    if (!sourceUri) {
      return;
    }
    try {
      await this.openPreview(sourceUri, true);
    } catch {
      await this.clearSidePanelSource(sourceUri);
    }
  }

  private renderSidePanel(document: vscode.TextDocument): void {
    if (this.sidePanel) {
      this.render(this.sidePanel, document);
    }
  }

  private showSidePanelEmptyState(view: vscode.WebviewView): void {
    if (this.initializedWebviews.has(view.webview)) {
      void view.webview.postMessage({ command: 'clearSource' });
      return;
    }
    const style = view.webview.asWebviewUri(
      vscode.Uri.joinPath(
        this.context.extensionUri,
        'out',
        'webview',
        'preview.css',
      ),
    );
    const dark =
      vscode.window.activeColorTheme.kind === vscode.ColorThemeKind.Dark ||
      vscode.window.activeColorTheme.kind ===
        vscode.ColorThemeKind.HighContrast;
    view.webview.html = `<!DOCTYPE html><html><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src ${view.webview.cspSource}; font-src ${view.webview.cspSource} data:;"><link rel="stylesheet" href="${style}"></head><body data-theme="${dark ? 'dark' : 'light'}" data-empty="true"><main id="viewport"><div id="diagram"><section class="empty-state" role="status"><strong>没有打开的 D2 文件</strong><p>打开或创建一个 .d2 文件，预览会自动显示图表。</p></section></div></main></body></html>`;
  }

  private async syncPanel(
    panel: vscode.WebviewPanel,
    sourceUri: vscode.Uri,
  ): Promise<void> {
    try {
      const document = await vscode.workspace.openTextDocument(sourceUri);
      if (this.panels.get(sourceUri.toString()) !== panel) {
        return;
      }
      await this.syncTarget(panel, document);
    } catch {
      /* The source may have been deleted while hidden. */
    }
  }

  private async syncSidePanel(sourceUri: vscode.Uri): Promise<void> {
    try {
      const document = await vscode.workspace.openTextDocument(sourceUri);
      if (this.sidePanelSource?.toString() !== sourceUri.toString()) {
        return;
      }
      if (this.sidePanel) {
        await this.syncTarget(this.sidePanel, document);
      }
    } catch {
      await this.clearSidePanelSource(sourceUri);
    }
  }

  private render(target: WebviewTarget, document: vscode.TextDocument): void {
    if (this.initializedWebviews.has(target.webview)) {
      void this.syncTarget(target, document);
      return;
    }
    this.initializedWebviews.add(target.webview);
    const asset = (name: string) =>
      target.webview.asWebviewUri(
        vscode.Uri.joinPath(this.context.extensionUri, 'out', 'webview', name),
      );
    const script = asset('d2-preview.js');
    const style = asset('preview.css');
    const nonce = [...Array(32)]
      .map(() => Math.random().toString(36)[2])
      .join('');
    const scrollZoom = scrollZoomEnabled();
    const wheelZoomStep = scrollZoomStep();
    const dark =
      vscode.window.activeColorTheme.kind === vscode.ColorThemeKind.Dark ||
      vscode.window.activeColorTheme.kind ===
        vscode.ColorThemeKind.HighContrast;
    const icon =
      '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 12V6a1.5 1.5 0 0 1 3 0v4-6a1.5 1.5 0 0 1 3 0v6-5a1.5 1.5 0 0 1 3 0v6-3a1.5 1.5 0 0 1 3 0v7c0 4-2 6-6 6h-2c-2 0-3-1-4-3l-3-4c-1-2 1-3 2-2l1 1"/></svg>';
    target.webview.html = `<!DOCTYPE html><html><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data: blob:; style-src ${target.webview.cspSource} 'unsafe-inline'; script-src 'nonce-${nonce}' ${target.webview.cspSource} 'wasm-unsafe-eval'; worker-src blob:; font-src ${target.webview.cspSource} data:;"><link rel="stylesheet" href="${style}"><script nonce="${nonce}" defer src="${script}"></script></head><body data-theme="${dark ? 'dark' : 'light'}"><main id="viewport" data-scroll-zoom="${scrollZoom}" data-scroll-zoom-step="${wheelZoomStep}"><div id="diagram" aria-live="polite"><div class="render-status" role="status">正在渲染 D2 图表…</div></div></main><div class="view-controls"><button id="pan" title="关闭拖动" aria-label="关闭拖动" aria-pressed="true">${icon}</button><button id="reset" title="重置视图" aria-label="重置视图"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 4H5v3m11-3h3v3M5 17v3h3m11-3v3h-3"/></svg></button><button id="zoom-out" title="缩小" aria-label="缩小"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10" cy="10" r="7"/><path d="M5 10h10m1 6 6 6"/></svg></button><button id="zoom-in" title="放大" aria-label="放大"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10" cy="10" r="7"/><path d="M5 10h10m-5-5v10m6 1 6 6"/></svg></button><span id="zoom-label">100%</span><div class="more-control"><button id="more-toggle" title="更多" aria-label="更多" aria-expanded="false"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="5" r="1.7"/><circle cx="12" cy="12" r="1.7"/><circle cx="12" cy="19" r="1.7"/></svg></button><div id="more-menu" hidden><div class="more-item"><button id="scroll-zoom-toggle" title="滚轮缩放" aria-label="滚轮缩放" aria-expanded="false">滚轮缩放</button><div id="scroll-zoom-menu" hidden></div></div><div class="more-item"><button id="export" title="导出图表" aria-label="导出图表" aria-expanded="false">导出⌄</button><div id="export-menu" hidden><button data-format="png">PNG 图片</button><button data-format="svg">SVG 图片</button></div></div></div></div></div></body></html>`;
  }

  private async syncTarget(
    target: WebviewTarget,
    document: vscode.TextDocument,
  ): Promise<void> {
    const revision = (this.syncRevisions.get(target.webview) ?? 0) + 1;
    this.syncRevisions.set(target.webview, revision);
    await target.webview.postMessage({
      command: 'beginSync',
      sourceUri: document.uri.toString(),
      sourceRevision: revision,
    });
    const renderInput = await this.getRenderInput(
      document.uri,
      document.getText(),
    );
    if (this.syncRevisions.get(target.webview) !== revision) {
      return;
    }
    if (
      target === this.sidePanel &&
      this.sidePanelSource?.toString() !== document.uri.toString()
    ) {
      return;
    }
    this.renderDependencies.set(
      target.webview,
      new Set(renderInput.dependencies),
    );
    await target.webview.postMessage({
      command: 'syncState',
      input: renderInput.input,
      options: previewOptions(
        document.uri,
        this.previewOverrides[document.uri.toString()],
      ),
      sourceUri: document.uri.toString(),
      sourceRevision: revision,
    });
  }

  private async getRenderInput(
    sourceUri: vscode.Uri,
    source: string,
  ): Promise<RenderInput> {
    const folder = vscode.workspace.getWorkspaceFolder(sourceUri);
    const relativePath = (uri: vscode.Uri): string => {
      if (
        !folder ||
        uri.scheme !== folder.uri.scheme ||
        uri.authority !== folder.uri.authority
      ) {
        return uri.path.split('/').filter(Boolean).pop() || 'diagram.d2';
      }
      return uri.path.slice(folder.uri.path.replace(/\/$/, '').length + 1);
    };
    const inputPath = relativePath(sourceUri);
    if (!folder) {
      return { input: source, dependencies: [sourceUri.toString()] };
    }

    const files: Record<string, string> = { [inputPath]: source };
    const queue: Array<{ uri: vscode.Uri; text: string }> = [
      { uri: sourceUri, text: source },
    ];
    const visited = new Set([sourceUri.toString()]);
    let totalBytes = new TextEncoder().encode(source).length;
    const importPattern = /@(?:"([^"]+)"|'([^']+)'|([\w./-]+))/g;

    while (queue.length > 0 && visited.size < 128 && totalBytes < 10_000_000) {
      const current = queue.shift();
      if (!current) {
        break;
      }
      importPattern.lastIndex = 0;
      for (const match of current.text.matchAll(importPattern)) {
        if (visited.size >= 128 || totalBytes >= 10_000_000) {
          break;
        }
        let importPath = match[1] ?? match[2] ?? match[3];
        if (!importPath || /\.(?:png|jpe?g|svg|gif|webp)$/i.test(importPath)) {
          continue;
        }
        if (!/\.d2$/i.test(importPath)) {
          importPath += '.d2';
        }
        const importUri = importPath.startsWith('/')
          ? current.uri.with({ path: importPath })
          : vscode.Uri.joinPath(
              current.uri.with({
                path: current.uri.path.replace(/[^/]+$/, ''),
              }),
              importPath,
            );
        const importFolder = vscode.workspace.getWorkspaceFolder(importUri);
        if (
          !importFolder ||
          importFolder.uri.toString() !== folder.uri.toString() ||
          visited.has(importUri.toString())
        ) {
          continue;
        }
        visited.add(importUri.toString());
        try {
          const importedDocument =
            await vscode.workspace.openTextDocument(importUri);
          if (!isD2Document(importedDocument)) {
            continue;
          }
          const importedText = importedDocument.getText();
          const byteLength = new TextEncoder().encode(importedText).length;
          if (totalBytes + byteLength > 10_000_000) {
            continue;
          }
          totalBytes += byteLength;
          const key = relativePath(importUri);
          files[key] = importedText;
          if (importPath.startsWith('/')) {
            files[importUri.path] = importedText;
          }
          queue.push({ uri: importUri, text: importedText });
        } catch {
          // Let D2 report missing imports in its normal diagnostic text.
        }
      }
    }
    return { input: { inputPath, fs: files }, dependencies: [...visited] };
  }

  private async clearSidePanelSource(sourceUri: vscode.Uri): Promise<void> {
    if (this.sidePanelSource?.toString() !== sourceUri.toString()) {
      return;
    }
    this.sidePanelSource = undefined;
    if (this.sidePanel) {
      this.syncRevisions.set(
        this.sidePanel.webview,
        (this.syncRevisions.get(this.sidePanel.webview) ?? 0) + 1,
      );
      this.renderDependencies.delete(this.sidePanel.webview);
    }
    void this.sidePanel?.webview.postMessage({ command: 'clearSource' });
    await this.updateSidePanelContext();
  }

  private async handleMessage(
    sourceUri: vscode.Uri,
    raw: unknown,
  ): Promise<void> {
    const message = raw as {
      command?: unknown;
      enabled?: unknown;
      format?: unknown;
      data?: unknown;
      message?: unknown;
      option?: unknown;
      value?: unknown;
      href?: unknown;
    } | null;
    if (
      message?.command === 'setScrollZoom' &&
      typeof message.enabled === 'boolean'
    ) {
      const configuration = vscode.workspace.getConfiguration('d2.preview');
      const existingValue = configuration.inspect<boolean>('scrollZoom');
      const target =
        existingValue?.workspaceValue !== undefined
          ? vscode.ConfigurationTarget.Workspace
          : vscode.ConfigurationTarget.Global;
      try {
        await configuration.update('scrollZoom', message.enabled, target);
      } catch (error) {
        void vscode.window.showErrorMessage(
          `无法保存滚轮缩放设置：${String(error)}`,
        );
        this.updateScrollZoom();
      }
      return;
    }
    if (message?.command === 'setPreviewOption') {
      const option = message.option;
      const value = message.value;
      const allowed =
        (option === 'layout' &&
          ['diagram', 'dagre', 'elk', 'tala'].includes(String(value))) ||
        (option === 'theme' &&
          themeCatalog.some((theme) => theme.id === value)) ||
        (option === 'sketch' && (value === null || typeof value === 'boolean'));
      if (!allowed) {
        return;
      }
      try {
        const sourceKey = sourceUri.toString();
        const updatedOverrides = {
          ...this.previewOverrides,
          [sourceKey]: {
            ...this.previewOverrides[sourceKey],
            [option]: value,
          },
        } as Record<string, PreviewOverride>;
        this.previewOverrides = updatedOverrides;
        await this.persistPreviewOverrides(updatedOverrides);
        this.updatePreviewOptionsForSource(sourceUri);
      } catch (error) {
        void vscode.window.showErrorMessage(
          `无法保存预览设置：${String(error)}`,
        );
      }
      return;
    }
    if (message?.command === 'openLink' && typeof message.href === 'string') {
      try {
        const href = message.href.trim();
        const uri = vscode.Uri.parse(href);
        if (['http', 'https', 'mailto', 'tel', 'vscode'].includes(uri.scheme)) {
          await vscode.env.openExternal(uri);
        }
      } catch {
        // Ignore malformed links originating from diagram content.
      }
      return;
    }
    if (
      message?.command === 'exportError' &&
      typeof message.message === 'string'
    ) {
      void vscode.window.showErrorMessage(`无法导出图表：${message.message}`);
      return;
    }
    if (
      message?.command !== 'exportImage' ||
      !['png', 'svg'].includes(String(message.format)) ||
      typeof message.data !== 'string'
    ) {
      return;
    }
    const format = message.format as 'png' | 'svg';
    const basename =
      sourceUri.path.split('/').pop()?.replace(/\.d2$/i, '') || 'diagram';
    const destination = await vscode.window.showSaveDialog({
      defaultUri: sourceUri.with({
        path: sourceUri.path.replace(/[^/]+$/, `${basename}.${format}`),
      }),
      filters: { [format.toUpperCase()]: [format] },
      saveLabel: `导出 ${format.toUpperCase()}`,
    });
    if (!destination) {
      return;
    }
    try {
      await vscode.workspace.fs.writeFile(
        destination,
        Buffer.from(message.data, 'base64'),
      );
    } catch (error) {
      void vscode.window.showErrorMessage(`无法导出图表：${String(error)}`);
    }
  }

  private isCurrentWebviewMessage(
    target: WebviewTarget,
    sourceUri: vscode.Uri,
    raw: unknown,
  ): boolean {
    const message = raw as {
      sourceUri?: unknown;
      sourceRevision?: unknown;
    } | null;
    const currentRevision = this.syncRevisions.get(target.webview);
    return (
      typeof currentRevision === 'number' &&
      message?.sourceUri === sourceUri.toString() &&
      message.sourceRevision === currentRevision
    );
  }

  private updatePreviewOptionsForSource(sourceUri: vscode.Uri): void {
    const source = sourceUri.toString();
    const panel = this.panels.get(source);
    if (panel) {
      this.postPreviewOptions(panel, sourceUri);
    }
    if (this.sidePanelSource?.toString() === source && this.sidePanel) {
      this.postPreviewOptions(this.sidePanel, sourceUri);
    }
  }

  private postPreviewOptions(
    target: WebviewTarget,
    sourceUri: vscode.Uri,
  ): void {
    void target.webview.postMessage({
      command: 'updateOptions',
      options: previewOptions(
        sourceUri,
        this.previewOverrides[sourceUri.toString()],
      ),
      sourceUri: sourceUri.toString(),
      sourceRevision: this.syncRevisions.get(target.webview) ?? 0,
    });
  }

  private sourceUriForPanel(
    panel: vscode.WebviewPanel,
  ): vscode.Uri | undefined {
    for (const source of this.panels.keys()) {
      if (this.panels.get(source) === panel) {
        return vscode.Uri.parse(source);
      }
    }
    return undefined;
  }

  private uriAfterRename(
    uri: vscode.Uri,
    files: readonly { oldUri: vscode.Uri; newUri: vscode.Uri }[],
  ): vscode.Uri | undefined {
    for (const { oldUri, newUri } of files) {
      if (oldUri.scheme !== uri.scheme || oldUri.authority !== uri.authority) {
        continue;
      }
      const oldPath = oldUri.path.replace(/\/+$/, '') || '/';
      if (
        uri.path !== oldPath &&
        !uri.path.startsWith(`${oldPath === '/' ? '' : oldPath}/`)
      ) {
        continue;
      }
      const suffix = uri.path.slice(oldPath.length);
      const newPath = newUri.path.replace(/\/+$/, '') || '/';
      return newUri.with({
        path: `${newPath === '/' ? '' : newPath}${suffix}` || '/',
      });
    }
    return undefined;
  }

  private persistPreviewOverrides(
    overrides: Record<string, PreviewOverride>,
  ): Promise<void> {
    this.previewOverrideWrite = this.previewOverrideWrite
      .catch(() => undefined)
      .then(() =>
        this.context.workspaceState.update(PREVIEW_OVERRIDES_KEY, overrides),
      );
    return this.previewOverrideWrite;
  }

  private async updateSidePanelContext(): Promise<void> {
    await vscode.commands.executeCommand(
      'setContext',
      LOCKED_CONTEXT,
      this.sidePanelLocked,
    );
    await vscode.commands.executeCommand(
      'setContext',
      HAS_SOURCE_CONTEXT,
      !!this.sidePanelSource,
    );
  }
}
