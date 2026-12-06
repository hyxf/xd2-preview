import { D2 } from '@d2lang/d2';
import Panzoom from '@panzoom/panzoom';
import themeCatalog from './theme-catalog.json';

window.addEventListener('DOMContentLoaded', () => {
  const vscode = acquireVsCodeApi();
  const viewport = document.getElementById('viewport');
  const diagram = document.getElementById('diagram');
  const zoomLabel = document.getElementById('zoom-label');
  const panButton = document.getElementById('pan');
  const moreButton = document.getElementById('more-toggle');
  const moreMenu = document.getElementById('more-menu');
  const exportButton = document.getElementById('export');
  const exportMenu = document.getElementById('export-menu');
  const exportLabel = document.createElement('span');
  exportLabel.textContent = '导出';
  const exportArrow = document.createElement('span');
  exportArrow.className = 'theme-arrow';
  exportButton.replaceChildren(exportArrow, exportLabel);
  const scrollZoomButton = document.getElementById('scroll-zoom-toggle');
  const scrollZoomMenu = document.getElementById('scroll-zoom-menu');
  const scrollZoomArrow = document.createElement('span');
  scrollZoomArrow.className = 'theme-arrow';
  const scrollZoomLabel = document.createElement('span');
  scrollZoomLabel.className = 'theme-label';
  scrollZoomLabel.textContent = '滚轮缩放';
  const scrollZoomValue = document.createElement('span');
  scrollZoomValue.className = 'menu-value';
  scrollZoomButton.replaceChildren(
    scrollZoomArrow,
    scrollZoomLabel,
    scrollZoomValue,
  );
  // D2.js creates its self-contained worker from a Blob by default. A worker
  // loaded through asWebviewUri would have a different origin from the webview.
  const d2 = new D2();
  const optionMenus = [];
  const optionToggles = [];
  for (const [option, label] of [
    ['theme', '主题'],
    ['layout', '布局'],
    ['sketch', '草图'],
  ]) {
    const item = document.createElement('div');
    item.className = 'more-item';
    const toggle = document.createElement('button');
    toggle.className = 'option-toggle';
    const toggleLabel = document.createElement('span');
    toggleLabel.className = 'theme-label';
    toggleLabel.textContent = label;
    const valueLabel = document.createElement('span');
    valueLabel.className = 'menu-value';
    valueLabel.dataset.optionValue = option;
    const arrow = document.createElement('span');
    arrow.className = 'theme-arrow';
    toggle.append(arrow, toggleLabel, valueLabel);
    toggle.dataset.optionToggle = option;
    const menu = document.createElement('div');
    menu.className = 'option-menu';
    menu.dataset.optionMenu = option;
    menu.hidden = true;
    item.append(toggle, menu);
    moreMenu.insertBefore(item, scrollZoomButton.closest('.more-item'));
    optionMenus.push(menu);
    optionToggles.push(toggle);
  }
  const fitButton = document.createElement('button');
  fitButton.id = 'fit';
  fitButton.title = '适应窗口';
  fitButton.setAttribute('aria-label', fitButton.title);
  fitButton.innerHTML =
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 3H3v5m13-5h5v5M3 16v5h5m13-5v5h-5M8 8l-5-5m13 5 5-5M8 16l-5 5m13-5 5 5"/></svg>';
  document.querySelector('#reset').before(fitButton);

  let renderInput = '';
  let sourceUri = '';
  let sourceRevision;
  let scrollZoomEnabled = viewport.dataset.scrollZoom === 'true';
  let wheelZoomStep = Number(viewport.dataset.scrollZoomStep);
  if (!Number.isFinite(wheelZoomStep) || wheelZoomStep <= 0) {
    wheelZoomStep = 0.02;
  }
  let panEnabled = true;
  let panzoom;
  let renderVersion = 0;
  let renderTimer;
  let renderOptions = {};
  let hasRendered = false;
  document.body.dataset.panEnabled = 'true';
  document.body.dataset.panDragging = 'false';

  const updateZoom = () => {
    zoomLabel.textContent = `${Math.round((panzoom?.getScale() || 1) * 100)}%`;
  };
  const closeSubmenus = () => {
    optionMenus.forEach((menu) => (menu.hidden = true));
    optionToggles.forEach((button) =>
      button.setAttribute('aria-expanded', 'false'),
    );
    scrollZoomMenu.hidden = true;
    exportMenu.hidden = true;
    scrollZoomButton.setAttribute('aria-expanded', 'false');
    exportButton.setAttribute('aria-expanded', 'false');
  };
  const resetView = () => {
    panzoom?.reset({ animate: false });
    updateZoom();
  };
  const fitView = () => {
    const svg = diagram.querySelector('svg');
    if (!svg || !panzoom) return;
    const bounds = svg.getBoundingClientRect();
    if (!bounds.width || !bounds.height) return;
    // getBoundingClientRect() includes Panzoom's current transform.
    const currentScale = panzoom.getScale() || 1;
    const scale = Math.max(
      0.05,
      Math.min(
        (viewport.clientWidth - 40) / (bounds.width / currentScale),
        (viewport.clientHeight - 40) / (bounds.height / currentScale),
        1,
      ),
    );
    panzoom.zoom(scale, { animate: false });
    panzoom.pan(0, 0, { animate: false });
    updateZoom();
  };
  const initializePanzoom = () => {
    if (panzoom) return;
    panzoom = Panzoom(diagram, {
      minScale: 0.05,
      maxScale: 5,
      startScale: 1,
      disablePan: false,
      cursor: 'default',
      canvas: true,
      handleStartEvent: (event) => {
        if (!panEnabled || event.target.closest('.view-controls'))
          event.preventDefault();
      },
    });
    viewport.addEventListener(
      'wheel',
      (event) => {
        if (scrollZoomEnabled)
          panzoom.zoomWithWheel(event, { step: wheelZoomStep });
      },
      { passive: false },
    );
    diagram.addEventListener('panzoomchange', updateZoom);
    diagram.addEventListener('panzoomstart', () => {
      document.body.dataset.panDragging = 'true';
    });
    diagram.addEventListener('panzoomend', () => {
      document.body.dataset.panDragging = 'false';
    });
  };

  const safeSvgNode = (svgText) => {
    const parsed = new DOMParser().parseFromString(svgText, 'image/svg+xml');
    if (
      parsed.querySelector('parsererror') ||
      parsed.documentElement.localName !== 'svg'
    ) {
      throw new Error('D2 返回了无效的 SVG。');
    }
    for (const element of parsed.querySelectorAll(
      'script, foreignObject, iframe, object, embed',
    ))
      element.remove();
    for (const element of parsed.querySelectorAll('*')) {
      for (const attribute of [...element.attributes]) {
        if (/^on/i.test(attribute.name))
          element.removeAttribute(attribute.name);
        if (/^(?:href|xlink:href)$/i.test(attribute.name)) {
          const normalizedHref = attribute.value.replace(
            /[\u0000-\u0020\u007f]/g,
            '',
          );
          const scheme = normalizedHref
            .match(/^([a-z][a-z\d+.-]*):/i)?.[1]
            ?.toLowerCase();
          const safeSchemes = new Set([
            'http',
            'https',
            'mailto',
            'tel',
            'vscode',
          ]);
          if (!normalizedHref.startsWith('#') && !safeSchemes.has(scheme)) {
            element.removeAttribute(attribute.name);
          }
        }
      }
    }
    return document.importNode(parsed.documentElement, true);
  };

  const render = async () => {
    const version = ++renderVersion;
    try {
      const compiled = await d2.compile(renderInput, {
        ...renderOptions,
      });
      if (version !== renderVersion) return;
      const svgText = await d2.render(compiled.diagram, {
        ...compiled.renderOptions,
        center: true,
        salt: `preview-${version}`,
      });
      if (version !== renderVersion) return;
      const svg = safeSvgNode(svgText);
      const svgBackground = svg
        .querySelector('rect.fill-N7')
        ?.getAttribute('fill');
      document.body.style.setProperty(
        '--preview-background',
        svgBackground && CSS.supports('color', svgBackground)
          ? svgBackground
          : '#fff',
      );
      svg.setAttribute('role', 'img');
      svg.setAttribute('aria-label', 'D2 diagram');
      diagram.replaceChildren(svg);
      document.body.dataset.empty = 'false';
      initializePanzoom();
      if (panzoom) panzoom.setOptions({ disablePan: !panEnabled });
      if (!hasRendered) fitView();
      hasRendered = true;
      renderOptionMenus();
      updateZoom();
    } catch (error) {
      if (version !== renderVersion) return;
      panzoom?.reset({ animate: false });
      diagram.replaceChildren();
      const panel = document.createElement('pre');
      panel.className = 'render-error';
      panel.setAttribute('role', 'alert');
      panel.textContent =
        error instanceof Error ? error.message : String(error);
      diagram.append(panel);
      document.body.dataset.empty = 'false';
      updateZoom();
    }
  };
  const scheduleRender = () => {
    clearTimeout(renderTimer);
    renderTimer = setTimeout(() => void render(), 120);
  };

  const showScrollZoom = () => {
    scrollZoomValue.textContent = scrollZoomEnabled ? '开启' : '关闭';
    scrollZoomMenu.replaceChildren();
    for (const [enabled, label] of [
      [true, '开启'],
      [false, '关闭'],
    ]) {
      const option = document.createElement('button');
      option.textContent = label;
      option.classList.toggle('selected', enabled === scrollZoomEnabled);
      option.addEventListener('click', () => {
        scrollZoomEnabled = enabled;
        viewport.dataset.scrollZoom = String(enabled);
        showScrollZoom();
        vscode.postMessage({ command: 'setScrollZoom', enabled });
        scrollZoomMenu.hidden = true;
        scrollZoomButton.setAttribute('aria-expanded', 'false');
      });
      scrollZoomMenu.append(option);
    }
  };

  const previewChoices = {
    theme: themeCatalog.map(({ label, id, group }) => [label, id, group]),
    layout: [
      ['diagram', 'diagram'],
      ['dagre', 'dagre'],
      ['elk', 'elk'],
      ['tala', 'tala'],
    ],
    sketch: [
      ['diagram', null],
      ['off', false],
      ['on', true],
    ],
  };
  const renderOptionMenus = () => {
    for (const menu of optionMenus) {
      const option = menu.dataset.optionMenu;
      const toggle = optionToggles.find(
        (button) => button.dataset.optionToggle === option,
      );
      const valueKey = option === 'theme' ? 'themeID' : option;
      const value =
        renderOptions[valueKey] ?? (option === 'layout' ? 'diagram' : null);
      const choices = previewChoices[option] ?? [];
      const selectedLabel = choices.find(([, choice]) => choice === value)?.[0];
      const displayValue =
        option === 'sketch' && typeof value === 'boolean'
          ? value
            ? '开启'
            : '关闭'
          : selectedLabel === 'diagram' || selectedLabel === undefined
            ? '跟随图表'
            : selectedLabel;
      const explicitlySelected =
        (option === 'theme' && value !== null) ||
        (option === 'layout' && value !== 'diagram') ||
        (option === 'sketch' && typeof value === 'boolean');
      const valueNode = document.querySelector(
        `[data-option-value="${option}"]`,
      );
      if (valueNode) valueNode.textContent = displayValue;
      toggle?.classList.toggle('has-selection', explicitlySelected);
      const toggleText =
        toggle?.querySelector('.theme-label')?.textContent ?? option;
      toggle?.setAttribute('title', `${toggleText}：${displayValue}`);
      menu.replaceChildren();
      let currentGroup;
      for (const [label, choice, group] of choices) {
        if (group && group !== currentGroup) {
          const groupNode = document.createElement('div');
          groupNode.className = 'option-group';
          const groupLabel = document.createElement('span');
          groupLabel.textContent = group;
          groupNode.append(groupLabel);
          menu.append(groupNode);
          currentGroup = group;
        }
        const button = document.createElement('button');
        button.textContent = label;
        button.classList.toggle('selected', value === choice);
        button.addEventListener('click', () => {
          vscode.postMessage({
            command: 'setPreviewOption',
            option,
            value: choice,
            sourceUri,
            sourceRevision,
          });
          menu.hidden = true;
          toggle?.setAttribute('aria-expanded', 'false');
        });
        menu.append(button);
      }
    }
  };
  renderOptionMenus();
  showScrollZoom();

  panButton.addEventListener('click', () => {
    panEnabled = !panEnabled;
    document.body.dataset.panEnabled = String(panEnabled);
    panButton.setAttribute('aria-pressed', String(panEnabled));
    panButton.title = panEnabled ? '关闭拖动' : '开启拖动';
    panButton.setAttribute('aria-label', panButton.title);
    panzoom?.setOptions({ disablePan: !panEnabled });
  });
  document.getElementById('reset').addEventListener('click', resetView);
  document.getElementById('fit').addEventListener('click', fitView);
  document
    .getElementById('zoom-in')
    .addEventListener('click', () => panzoom?.zoomIn());
  document
    .getElementById('zoom-out')
    .addEventListener('click', () => panzoom?.zoomOut());
  scrollZoomButton.addEventListener('click', () => {
    const open = scrollZoomMenu.hidden;
    closeSubmenus();
    scrollZoomMenu.hidden = !open;
    scrollZoomButton.setAttribute('aria-expanded', String(open));
  });
  exportButton.addEventListener('click', () => {
    const open = exportMenu.hidden;
    closeSubmenus();
    exportMenu.hidden = !open;
    exportButton.setAttribute('aria-expanded', String(open));
  });
  moreButton.addEventListener('click', () => {
    const open = moreMenu.hidden;
    if (!open) closeSubmenus();
    moreMenu.hidden = !open;
    moreButton.setAttribute('aria-expanded', String(!moreMenu.hidden));
  });
  optionToggles.forEach((button) => {
    button.addEventListener('click', () => {
      const menu = document.querySelector(
        `[data-option-menu="${button.dataset.optionToggle}"]`,
      );
      if (!menu) return;
      const open = menu.hidden;
      closeSubmenus();
      menu.hidden = !open;
      button.setAttribute('aria-expanded', String(open));
    });
  });
  diagram.addEventListener('click', (event) => {
    const link = event.target.closest('a[href]');
    const href = link?.getAttribute('href') ?? link?.getAttribute('xlink:href');
    if (!href || href.startsWith('#')) return;
    event.preventDefault();
    vscode.postMessage({
      command: 'openLink',
      href,
      sourceUri,
      sourceRevision,
    });
  });
  document.addEventListener('click', (event) => {
    if (!event.target.closest('.more-control')) {
      moreMenu.hidden = true;
      closeSubmenus();
      moreButton.setAttribute('aria-expanded', 'false');
    }
  });

  exportMenu.addEventListener('click', async (event) => {
    const format = event.target.closest('[data-format]')?.dataset.format;
    const svg = diagram.querySelector('svg');
    if (!format || !svg) return;
    exportMenu.hidden = true;
    const exportSourceUri = sourceUri;
    const exportSourceRevision = sourceRevision;
    try {
      const xml = new XMLSerializer().serializeToString(svg.cloneNode(true));
      let data;
      if (format === 'svg') {
        data = btoa(unescape(encodeURIComponent(xml)));
      } else if (format === 'png') {
        const image = new Image();
        const url = URL.createObjectURL(
          new Blob([xml], { type: 'image/svg+xml;charset=utf-8' }),
        );
        try {
          await new Promise((resolve, reject) => {
            image.onload = resolve;
            image.onerror = () =>
              reject(new Error('无法将 D2 图表转换为 PNG。'));
            image.src = url;
          });
          const box = svg.getBBox();
          const canvas = document.createElement('canvas');
          canvas.width = Math.max(1, Math.ceil(box.width || image.width)) * 2;
          canvas.height =
            Math.max(1, Math.ceil(box.height || image.height)) * 2;
          const context = canvas.getContext('2d');
          if (!context) throw new Error('当前 Webview 不支持 Canvas 导出。');
          context.fillStyle = getComputedStyle(document.body).backgroundColor;
          context.fillRect(0, 0, canvas.width, canvas.height);
          context.drawImage(image, 0, 0, canvas.width, canvas.height);
          data = canvas.toDataURL('image/png').split(',')[1];
        } finally {
          URL.revokeObjectURL(url);
        }
      }
      vscode.postMessage({
        command: 'exportImage',
        format,
        data,
        sourceUri: exportSourceUri,
        sourceRevision: exportSourceRevision,
      });
    } catch (error) {
      vscode.postMessage({
        command: 'exportError',
        message: error instanceof Error ? error.message : String(error),
        sourceUri: exportSourceUri,
        sourceRevision: exportSourceRevision,
      });
    }
  });

  const clearSource = () => {
    renderInput = '';
    sourceUri = '';
    sourceRevision = undefined;
    hasRendered = false;
    clearTimeout(renderTimer);
    ++renderVersion;
    panzoom?.reset({ animate: false });
    document.body.dataset.empty = 'true';
    document.body.style.setProperty('--preview-background', '#fff');
    const emptyState = document.createElement('section');
    emptyState.className = 'empty-state';
    emptyState.setAttribute('role', 'status');
    const title = document.createElement('strong');
    title.textContent = '没有打开的 D2 文件';
    const guidance = document.createElement('p');
    guidance.textContent = '打开或创建一个 .d2 文件，预览会自动显示图表。';
    emptyState.append(title, guidance);
    diagram.replaceChildren(emptyState);
  };

  const showLoading = () => {
    hasRendered = false;
    clearTimeout(renderTimer);
    ++renderVersion;
    panzoom?.reset({ animate: false });
    updateZoom();
    const status = document.createElement('div');
    status.className = 'render-status';
    status.setAttribute('role', 'status');
    status.textContent = '正在加载 D2 文件…';
    diagram.replaceChildren(status);
  };

  window.addEventListener('message', (event) => {
    if (event.data?.command === 'clearSource') {
      clearSource();
    } else if (
      event.data?.command === 'beginSync' &&
      typeof event.data.sourceUri === 'string'
    ) {
      const sourceChanged = sourceUri !== event.data.sourceUri;
      sourceUri = event.data.sourceUri;
      sourceRevision = event.data.sourceRevision;
      if (sourceChanged) showLoading();
    } else if (
      event.data?.command === 'updateScrollZoom' &&
      (typeof event.data.enabled === 'boolean' ||
        typeof event.data.step === 'number')
    ) {
      if (typeof event.data.enabled === 'boolean') {
        scrollZoomEnabled = event.data.enabled;
        viewport.dataset.scrollZoom = String(scrollZoomEnabled);
        showScrollZoom();
      }
      if (
        typeof event.data.step === 'number' &&
        Number.isFinite(event.data.step) &&
        event.data.step >= 0.005 &&
        event.data.step <= 0.1
      ) {
        wheelZoomStep = event.data.step;
      }
    } else if (
      event.data?.command === 'updateOptions' &&
      event.data.sourceUri === sourceUri &&
      event.data.sourceRevision === sourceRevision
    ) {
      renderOptions = event.data.options ?? {};
      renderOptionMenus();
      ++renderVersion;
      scheduleRender();
    } else if (
      ['syncState', 'updateSource'].includes(event.data?.command) &&
      (typeof event.data.input === 'string' ||
        (event.data.input &&
          typeof event.data.input.inputPath === 'string' &&
          event.data.input.fs &&
          typeof event.data.input.fs === 'object'))
    ) {
      const nextSourceUri = event.data.sourceUri;
      if (sourceUri && sourceUri !== nextSourceUri) {
        hasRendered = false;
        ++renderVersion;
        panzoom?.reset({ animate: false });
        updateZoom();
      }
      sourceUri = nextSourceUri;
      sourceRevision = event.data.sourceRevision;
      renderInput = event.data.input;
      renderOptions = event.data.options ?? {};
      renderOptionMenus();
      document.body.dataset.empty = 'false';
      scheduleRender();
    }
  });

  vscode.postMessage({ command: 'ready' });
});
