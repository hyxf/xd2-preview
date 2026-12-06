import * as vscode from 'vscode';
import PreviewProvider, { SIDE_PANEL_VIEW_ID } from './preview-provider';

export function activate(context: vscode.ExtensionContext): void {
  const previewProvider = new PreviewProvider(context);
  const viewOptions = { webviewOptions: { retainContextWhenHidden: true } };

  context.subscriptions.push(
    vscode.window.registerWebviewViewProvider(
      SIDE_PANEL_VIEW_ID,
      previewProvider,
      viewOptions,
    ),
    vscode.commands.registerCommand(
      'xd2-preview.openPreview',
      (uri?: vscode.Uri) => previewProvider.openPreview(uri, false),
    ),
    vscode.commands.registerCommand(
      'xd2-preview.openPreviewToTheSide',
      (uri?: vscode.Uri) => previewProvider.openPreview(uri, true),
    ),
    vscode.commands.registerCommand(
      'xd2-preview.openPreviewInSidePanel',
      (uri?: vscode.Uri) => previewProvider.openPreviewInSidePanel(uri),
    ),
    vscode.commands.registerCommand(
      'xd2-preview.toggleSidePanelPreviewLock',
      () => previewProvider.toggleSidePanelLock(),
    ),
    vscode.commands.registerCommand('xd2-preview.lockSidePanelPreview', () =>
      previewProvider.setSidePanelLock(true),
    ),
    vscode.commands.registerCommand('xd2-preview.unlockSidePanelPreview', () =>
      previewProvider.setSidePanelLock(false),
    ),
    vscode.commands.registerCommand('xd2-preview.refreshSidePanelPreview', () =>
      previewProvider.refreshSidePanel(),
    ),
    vscode.commands.registerCommand(
      'xd2-preview.popOutSidePanelPreviewToEditor',
      () => previewProvider.popOutSidePanelPreview(),
    ),
    vscode.workspace.onDidChangeTextDocument((event) =>
      previewProvider.updateDocument(event.document),
    ),
    vscode.workspace.onDidCreateFiles((event) =>
      previewProvider.onFilesCreated(event.files),
    ),
    vscode.workspace.onDidDeleteFiles((event) =>
      previewProvider.onFilesDeleted(event.files),
    ),
    vscode.workspace.onDidRenameFiles((event) =>
      previewProvider.onFilesRenamed(event.files),
    ),
    vscode.window.onDidChangeActiveTextEditor((editor) =>
      previewProvider.onActiveEditorChanged(editor),
    ),
    vscode.workspace.onDidChangeConfiguration((event) => {
      if (
        event.affectsConfiguration('d2.preview.scrollZoom') ||
        event.affectsConfiguration('d2.preview.scrollZoomStep')
      ) {
        previewProvider.updateScrollZoom();
      }
      const optionSections = [
        'd2.preview.theme',
        'd2.preview.layout',
        'd2.preview.sketch',
      ].filter((section) => event.affectsConfiguration(section));
      if (optionSections.length > 0) {
        previewProvider.updatePreviewOptions((sourceUri) =>
          optionSections.some((section) =>
            event.affectsConfiguration(section, sourceUri),
          ),
        );
      }
    }),
  );
}
