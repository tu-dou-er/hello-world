/* Youku visual editor layer. The original Sip application remains the rendering engine. */
(() => {
  'use strict';
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const TYPES = new Set(['text', 'image', 'html', 'divider', 'spacer']);
  const KEY = 'youkuModules';
  const LAYOUT_KEY = 'youkuLayouts';
  let saveTimer = 0, dirty = false, applying = false, savePromise = null, saveRevision = 0;
  let undoStack = [], redoStack = [];
  let activeDevice = 'desktop';
  let dragState = null;
  let guideLayer = null;
  const selectedModules = new Set();

  const api = async (path, options = {}) => {
    const response = await fetch(path, {
      ...options,
      headers: { 'content-type': 'application/json', ...(options.headers || {}) }
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || `请求失败 (${response.status})`);
    return data;
  };
  const snapshot = () => {
    const result = {};
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      result[key] = localStorage.getItem(key);
    }
    return JSON.stringify(result);
  };
  const capture = () => {
    if (applying) return;
    const current = snapshot();
    if (undoStack.at(-1) !== current) undoStack.push(current);
    if (undoStack.length > 50) undoStack.shift();
    redoStack = [];
    updateHistoryButtons();
  };
  const withLocalTransaction = callback => {
    const wasApplying = applying;
    applying = true;
    try { return callback(); }
    finally { applying = wasApplying; }
  };
  const status = document.createElement('span');
  status.className = 'youku-save-state';
  status.textContent = '正在载入编辑器…';

  const toolbar = document.createElement('div');
  toolbar.className = 'youku-toolbar';
  toolbar.innerHTML = `
    <div class="youku-toolbar-brand"><b>YOUKU</b><span>可视化编辑</span></div>
    <div class="youku-toolbar-actions">
      <span class="youku-device-label">布局</span>
      <button data-device="desktop" class="active">桌面</button>
      <button data-device="tablet">平板</button>
      <button data-device="mobile">手机</button>
      <span class="youku-toolbar-separator"></span>
      <button data-action="global-settings" class="youku-global-settings">⚙ 全局设置</button><button data-action="library" class="youku-library-trigger">＋ 模块库</button>
      <span class="youku-selection-state" aria-live="polite">已选 0</span>
      <button data-action="batch-duplicate" disabled>批量复制</button><button data-action="batch-lock" disabled>批量锁定</button><button data-action="batch-unlock" disabled>批量解锁</button><button data-action="batch-delete" disabled>批量删除</button><button data-action="group" disabled>组合</button><button data-action="ungroup" disabled>取消组合</button><button data-action="align-left" disabled>左对齐</button><button data-action="align-top" disabled>顶对齐</button><button data-action="distribute-x" disabled>水平等间距</button><button data-action="distribute-y" disabled>垂直等间距</button><button data-action="equal-width" disabled>统一宽度</button><button data-action="equal-height" disabled>统一高度</button><button data-action="clear-selection" disabled>清空选择</button>
      <button data-add="text">＋ 文本</button><button data-add="image">＋ 图片</button>
      <button data-add="html">＋ HTML</button><button data-add="divider">＋ 分隔线</button>
      <button data-add="spacer">＋ 空白容器</button>
      <span class="youku-toolbar-separator"></span>
      <button data-action="undo" title="撤销 Ctrl+Z">↶ 撤销</button>
      <button data-action="redo" title="重做 Ctrl+Y">↷ 重做</button>
      <button data-action="export">导出备份</button><button data-action="import">导入备份</button>
      <button data-action="publish" class="publish">发布首页</button><button data-action="logout">退出</button>
    </div>`;
  document.body.prepend(toolbar);
  toolbar.querySelector('.youku-toolbar-actions').prepend(status);
  const css = document.createElement('link'); css.rel = 'stylesheet'; css.href = '/editor.css'; document.head.append(css);

  const readModules = () => {
    try { const data = JSON.parse(localStorage.getItem(KEY) || '[]'); return Array.isArray(data) ? data : []; }
    catch { return []; }
  };
  const writeModules = data => localStorage.setItem(KEY, JSON.stringify(data));
  const readLayouts = () => {
    try { return JSON.parse(localStorage.getItem(LAYOUT_KEY) || '{}') || {}; }
    catch { return {}; }
  };
  const writeLayouts = value => localStorage.setItem(LAYOUT_KEY, JSON.stringify(value));
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const clamp = (n, min, max) => Math.max(min, Math.min(max, Number(n) || min));
  const id = () => `ym-${crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2)}`;
  const columns = () => activeDevice === 'desktop' ? 12 : activeDevice === 'tablet' ? 8 : 4;
  const layoutFor = (moduleId) => readLayouts()?.[activeDevice]?.[moduleId] || {};
  const setLayout = (moduleId, patch) => {
    const all = readLayouts(); all[activeDevice] ||= {}; all[activeDevice][moduleId] = { ...(all[activeDevice][moduleId] || {}), ...patch }; writeLayouts(all);
  };
  const queueSave = () => {
    saveRevision++;
    dirty = true; status.textContent = '有未保存更改 · 自动保存中';
    clearTimeout(saveTimer); saveTimer = setTimeout(saveDraft, 700);
  };
  // Capture changes made by Sip's original settings code as well as editor controls.
  if (!window.__youkuStorageHooks) {
    window.__youkuStorageHooks = true;
    const nativeSet = Storage.prototype.setItem, nativeRemove = Storage.prototype.removeItem, nativeClear = Storage.prototype.clear;
    Storage.prototype.setItem = function(key, value) {
      if (this === localStorage && !applying) capture();
      nativeSet.call(this, key, value);
      if (this === localStorage && !applying) queueSave();
    };
    Storage.prototype.removeItem = function(key) {
      if (this === localStorage && !applying) capture();
      nativeRemove.call(this, key);
      if (this === localStorage && !applying) queueSave();
    };
    Storage.prototype.clear = function() {
      if (this === localStorage && !applying) capture();
      nativeClear.call(this);
      if (this === localStorage && !applying) queueSave();
    };
  }
  const saveDraft = () => {
    clearTimeout(saveTimer);
    // Serialize writes and re-read localStorage after an in-flight save if the
    // user changed anything meanwhile. This prevents an older request from
    // finishing last and overwriting a newer draft on the server.
    if (savePromise) return savePromise;
    savePromise = (async () => {
      try {
        while (true) {
          const revision = saveRevision;
          const state = {};
          for (let i = 0; i < localStorage.length; i++) {
            const key = localStorage.key(i); state[key] = localStorage.getItem(key);
          }
          await api('/api/admin/state', { method: 'PUT', body: JSON.stringify(state) });
          if (revision === saveRevision) {
            dirty = false; status.textContent = '草稿已保存'; return true;
          }
          status.textContent = '检测到新更改 · 正在继续保存';
        }
      } catch (error) {
        dirty = true; status.textContent = `保存失败：${error.message}`; return false;
      }
    })().finally(() => { savePromise = null; });
    return savePromise;
  };

  const ensureCustomHost = () => $('#links-grid');
  const moduleMarkup = module => {
    let content = '';
    if (module.type === 'text') content = `<div class="custom-text">${esc(module.content).replace(/\n/g, '<br>')}</div>`;
    if (module.type === 'image') {
      const url = /^https:\/\//i.test(module.url || '') ? module.url : '';
      content = url ? `<img src="${esc(url)}" alt="${esc(module.alt || '')}" loading="lazy">` : '<p>请在模块设置中填写 HTTPS 图片地址</p>';
    }
    if (module.type === 'html') content = `<iframe sandbox="allow-scripts allow-forms" referrerpolicy="no-referrer" title="自定义 HTML" srcdoc="${esc(module.content || '')}"></iframe>`;
    if (module.type === 'divider') content = '<hr>';
    if (module.type === 'spacer') content = '<div class="custom-spacer"></div>';
    return content;
  };
  const getVisibleModules = () => readModules().filter(m => !m.hidden);

  const decorateElement = (element, moduleId, label, custom = false) => {
    if (element.querySelector(':scope > .youku-module-tools')) return;
    element.dataset.youkuId = moduleId;
    element.classList.add('youku-editable-module');
    const tools = document.createElement('div'); tools.className = 'youku-module-tools';
    tools.innerHTML = `<span class="youku-module-name">${esc(label)}</span><span class="youku-module-actions">
      <button type="button" data-select aria-pressed="false" title="加入多选；可批量对齐与统一宽度">□ 选择</button>
      <button type="button" data-move title="拖动模块；也可聚焦后用方向键微调" aria-label="移动模块">⠿ 拖动</button>
      <button type="button" data-resize title="调整宽度">↔ 宽度</button>
      <button type="button" data-vresize title="调整高度">↕ 高度</button>
      <button type="button" data-settings>⚙ 设置</button>
      <button type="button" data-duplicate>复制</button>
      <button type="button" data-hide>隐藏</button>
      <button type="button" data-lock>锁定</button>
      ${custom ? '<button type="button" data-delete>删除</button>' : ''}
    </span>`;
    element.prepend(tools);
    const layout = layoutFor(moduleId);
    const span = clamp(layout.span || (custom ? 4 : (activeDevice === 'mobile' ? columns() : Math.ceil(columns() / 2))), 1, columns());
    element.style.gridColumn = `span ${span}`;
    if (layout.order !== undefined) element.style.order = String(layout.order);
    element.classList.toggle('youku-hidden-module', !!layout.hidden);
    if (layout.hidden) tools.querySelector('[data-hide]').textContent = '显示';
    if (layout.locked) { element.classList.add('youku-locked'); tools.querySelector('[data-lock]').textContent = '解锁'; }
    const selectButton = tools.querySelector('[data-select]');
    selectButton.setAttribute('aria-pressed', String(selectedModules.has(moduleId)));
    selectButton.textContent = selectedModules.has(moduleId) ? '☑ 已选择' : '□ 选择';
    selectButton.onclick = () => { if (selectedModules.has(moduleId)) selectedModules.delete(moduleId); else selectedModules.add(moduleId); updateSelectionUI(); decorateSelection(); };
    tools.querySelector('[data-settings]').onclick = () => { if (element.classList.contains('youku-locked')) return; custom ? editCustom(moduleId) : editCategory(moduleId); };
    tools.querySelector('[data-duplicate]')?.addEventListener('click', () => { if (element.classList.contains('youku-locked')) return; custom ? duplicateCustom(moduleId) : duplicateCategory(moduleId); });
    tools.querySelector('[data-hide]').onclick = () => { if (element.classList.contains('youku-locked')) return; capture(); const hidden = !element.classList.contains('youku-hidden-module'); setLayout(moduleId, { hidden }); element.classList.toggle('youku-hidden-module', hidden); tools.querySelector('[data-hide]').textContent = hidden ? '显示' : '隐藏'; queueSave(); };
    tools.querySelector('[data-lock]').onclick = () => { const locked = !element.classList.contains('youku-locked'); element.classList.toggle('youku-locked', locked); tools.querySelector('[data-lock]').textContent = locked ? '解锁' : '锁定'; setLayout(moduleId, { locked }); queueSave(); };
    tools.querySelector('[data-delete]')?.addEventListener('click', () => { if (element.classList.contains('youku-locked')) return; if (!confirm('删除这个自定义模块？')) return; capture(); writeModules(readModules().filter(m => m.id !== moduleId)); renderCustom(); queueSave(); });
    const moveHandle = tools.querySelector('[data-move]');
    moveHandle.addEventListener('pointerdown', event => beginMove(event, element, moduleId));
    moveHandle.addEventListener('keydown', event => {
      if (!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(event.key)) return;
      if (element.classList.contains('youku-locked')) return;
      event.preventDefault(); capture();
      const positions = inferPositions(), selected = positions.find(item => item.id === moduleId);
      if (!selected) return;
      const step = event.shiftKey ? 3 : 1;
      const requested = selectedModules.has(moduleId) && selectedModules.size > 1 ? [...selectedModules] : [moduleId];
      const movingIds = expandMovingSelection(requested, positions);
      if (!movingIds || !movingIds.has(moduleId)) return;
      let dx = 0, dy = 0;
      if (event.key === 'ArrowLeft') dx = -step;
      if (event.key === 'ArrowRight') dx = step;
      if (event.key === 'ArrowUp') dy = -step;
      if (event.key === 'ArrowDown') dy = step;
      const movingItems = positions.filter(item => movingIds.has(item.id));
      const minDx = Math.max(...movingItems.map(item => -item.x));
      const maxDx = Math.min(...movingItems.map(item => columns()-item.x-item.w));
      const minDy = Math.max(...movingItems.map(item => -item.y));
      const dxFinal = clamp(dx,minDx,maxDx), dyFinal = Math.max(dy,minDy);
      movingItems.forEach(item => { item.x += dxFinal; item.y += dyFinal; });
      const resolved = resolveCollisions(positions, movingIds);
      withLocalTransaction(() => resolved.forEach(item => setLayout(item.id, { x:item.x, y:item.y, span:item.w, rowSpan:item.h })));
      resolved.forEach(item => paintPosition(item.el, item));
      queueSave();
    });
    tools.querySelector('[data-resize]').addEventListener('pointerdown', event => beginResize(event, element, moduleId, 'width'));
    tools.querySelector('[data-vresize]').addEventListener('pointerdown', event => beginResize(event, element, moduleId, 'height'));
  };

  function renderCustom() {
    const host = ensureCustomHost(); if (!host) return;
    $$('.youku-custom-module', host).forEach(node => node.remove());
    const list = readModules();
    list.forEach((module, index) => {
      if (!TYPES.has(module.type)) return;
      const card = document.createElement('article'); card.className = 'youku-custom-module';
      card.innerHTML = `${module.title ? `<h3 class="custom-module-title">${esc(module.title)}</h3>` : ''}<div class="youku-module-content">${moduleMarkup(module)}</div>`;
      const appearance = module.appearance || {};
      if (appearance.background) card.style.backgroundColor = appearance.background;
      if (appearance.color) card.style.color = appearance.color;
      if (appearance.radius !== undefined) card.style.borderRadius = `${clamp(appearance.radius,0,60)}px`;
      if (appearance.padding !== undefined) card.style.padding = `${clamp(appearance.padding,0,80)}px`;
      if (appearance.opacity !== undefined) card.querySelector('.youku-module-content').style.opacity = String(clamp(appearance.opacity,0,1));
      if (appearance.fontSize !== undefined) card.style.fontSize = `${clamp(appearance.fontSize,8,48)}px`;
      if (appearance.align) card.style.textAlign = ['left','center','right'].includes(appearance.align) ? appearance.align : 'left';
      host.append(card); decorateElement(card, module.id, `${module.type.toUpperCase()} 模块`, true);
      card.dataset.moduleIndex = String(index);
    });
  }
  function decorateCategories() {
    $$('.link-group').forEach((element, index) => {
      const categoryId = element.dataset.category;
      if (!categoryId) return;
      decorateElement(element, `category:${categoryId}`, '分类 · ' + (element.querySelector('.group-title')?.textContent?.trim() || `分类 ${index + 1}`));
      const category = typeof categories !== 'undefined' ? categories.find(item => item.id === categoryId) : null;
      const appearance = category?.appearance || {};
      element.style.setProperty('--youku-category-bg', appearance.background || '');
      element.style.setProperty('--youku-category-color', appearance.color || '');
      element.style.setProperty('--youku-category-radius', appearance.radius == null ? '' : `${clamp(appearance.radius, 0, 60)}px`);
      element.style.setProperty('--youku-category-padding', appearance.padding == null ? '' : `${clamp(appearance.padding, 0, 80)}px`);
      const linksGrid = element.querySelector('.links');
      if (linksGrid) linksGrid.style.setProperty('--youku-link-columns', appearance.linkColumns ? String(clamp(appearance.linkColumns, 1, 6)) : '');
    });
  }
  function readPageModules() {
    try { return JSON.parse(localStorage.getItem('youkuPageModules') || '{}') || {}; }
    catch { return {}; }
  }
  function applyPageBlockStyle(element, config = {}) {
    const style = config.appearance || {};
    const deviceStyle = style.devices?.[activeDevice] || {};
    const deviceWidth = deviceStyle.width ?? style.width ?? 100;
    const deviceAlign = deviceStyle.align ?? style.align ?? 'center';
    element.style.setProperty('--youku-page-bg', /^#[0-9a-f]{6}$/i.test(style.background || '') ? style.background : '');
    element.style.setProperty('--youku-page-radius', `${clamp(style.radius ?? 0, 0, 60)}px`);
    element.style.setProperty('--youku-page-padding', `${clamp(style.padding ?? 0, 0, 80)}px`);
    element.style.setProperty('--youku-page-opacity', String(clamp(style.opacity ?? 1, 0.1, 1)));
    element.style.setProperty('--youku-page-border-width', `${clamp(style.borderWidth ?? 0, 0, 8)}px`);
    element.style.setProperty('--youku-page-border-color', /^#[0-9a-f]{6}$/i.test(style.borderColor || '') ? style.borderColor : 'transparent');
    element.style.setProperty('--youku-page-min-height', `${clamp(style.minHeight ?? 0, 0, 600)}px`);
    element.style.setProperty('--youku-page-shadow', ['none','soft','medium','strong'].includes(style.shadow) ? style.shadow : 'none');
    element.style.setProperty('--youku-page-width', `${clamp(deviceWidth, 50, 100)}%`);
    const align = ['left','center','right'].includes(deviceAlign) ? deviceAlign : 'center';
    element.style.setProperty('--youku-page-left', align === 'right' ? 'auto' : align === 'center' ? 'auto' : '0');
    element.style.setProperty('--youku-page-right', align === 'left' ? 'auto' : align === 'center' ? 'auto' : '0');
  }
  const PAGE_ORDER = ['page:header', 'page:search', 'page:content', 'page:footer'];
  function applyPageOrder() {
    const configs = readPageModules();
    const defaults = Object.fromEntries(PAGE_ORDER.map((key, index) => [key, (index + 1) * 10]));
    for (const moduleId of PAGE_ORDER) {
      const selector = moduleId === 'page:header' ? '.header' : moduleId === 'page:search' ? '.search-row' : moduleId === 'page:content' ? '#links-grid' : '.footer';
      const element = $(selector);
      if (element) element.style.order = String(clamp(configs[moduleId]?.order ?? defaults[moduleId], 1, 999));
    }
    const hints = $('.keyboard-hints'); if (hints) hints.style.order = '1000';
  }
  function orderedPageBlocks(configs = readPageModules()) {
    return PAGE_ORDER.map((key, index) => ({ key, order: Number.isFinite(Number(configs[key]?.order)) ? Number(configs[key].order) : (index + 1) * 10 }))
      .sort((a, b) => a.order - b.order);
  }
  function commitPageOrder(ordered, configs = readPageModules(), save = true) {
    ordered.forEach((item, i) => { configs[item.key] ||= {}; configs[item.key].order = (i + 1) * 10; });
    localStorage.setItem('youkuPageModules', JSON.stringify(configs));
    applyPageOrder();
    if (save) queueSave();
  }
  function movePageBlock(moduleId, direction) {
    const configs = readPageModules(), ordered = orderedPageBlocks(configs);
    const index = ordered.findIndex(item => item.key === moduleId), target = index + direction;
    if (index < 0 || target < 0 || target >= ordered.length) return;
    capture();
    [ordered[index], ordered[target]] = [ordered[target], ordered[index]];
    commitPageOrder(ordered, configs);
  }
  function beginPageReorder(event, moduleId, element) {
    if (event.button !== 0) return;
    event.preventDefault(); capture();
    const configs = readPageModules();
    let ordered = orderedPageBlocks(configs), changed = false;
    element.classList.add('youku-page-dragging');
    const getTargets = () => ordered.map(item => ({ ...item, element: document.querySelector(`[data-youku-page-module="${item.key}"]`) })).filter(item => item.element);
    const onMove = moveEvent => {
      const targets = getTargets();
      const currentIndex = ordered.findIndex(item => item.key === moduleId);
      let targetIndex = targets.findIndex(item => moveEvent.clientY < item.element.getBoundingClientRect().top + item.element.getBoundingClientRect().height / 2);
      if (targetIndex < 0) targetIndex = targets.length - 1;
      if (currentIndex < 0 || targetIndex < 0 || currentIndex === targetIndex) return;
      const [picked] = ordered.splice(currentIndex, 1);
      ordered.splice(targetIndex, 0, picked);
      ordered.forEach((item, index) => { configs[item.key] ||= {}; configs[item.key].order = (index + 1) * 10; });
      ordered.forEach(item => { const node = document.querySelector(`[data-youku-page-module="${item.key}"]`); if (node) node.style.order = String(configs[item.key].order); });
      changed = true;
    };
    const onUp = () => {
      document.removeEventListener('pointermove', onMove);
      document.removeEventListener('pointerup', onUp);
      document.removeEventListener('pointercancel', onUp);
      element.classList.remove('youku-page-dragging');
      if (changed) commitPageOrder(ordered, configs);
    };
    document.addEventListener('pointermove', onMove);
    document.addEventListener('pointerup', onUp, { once: true });
    document.addEventListener('pointercancel', onUp, { once: true });
  }
  function decoratePageBlocks() {
    const blocks = [
      ['.header', 'page:header', '页头模块', 'general'],
      ['.search-row', 'page:search', '搜索模块', 'search'],
      ['#links-grid', 'page:content', '分类内容区', 'categories'],
      ['.footer', 'page:footer', '页脚组件', 'widgets']
    ];
    const configs = readPageModules();
    for (const [selector, moduleId, label, tab] of blocks) {
      const element = $(selector); if (!element) continue;
      element.dataset.youkuPageModule = moduleId;
      const config = configs[moduleId] || {};
      element.classList.toggle('youku-page-module-hidden', !!config.hidden);
      applyPageBlockStyle(element, config);
      let tools = element.querySelector(':scope > .youku-block-tools');
      if (!tools) {
        tools = document.createElement('div'); tools.className = 'youku-block-tools';
        tools.innerHTML = `<span>${label}</span><span class="youku-page-order-tools"><button type="button" data-page-drag title="按住拖动，调整页面区域顺序">⠿ 拖动排序</button><button type="button" data-page-up title="整体区域上移">↑</button><button type="button" data-page-down title="整体区域下移">↓</button></span><button type="button" data-page-settings>⚙ 模块设置</button>`;
        element.prepend(tools);
      }
      tools.querySelector('[data-page-drag]').onpointerdown = event => beginPageReorder(event, moduleId, element);
      tools.querySelector('[data-page-up]').onclick = () => movePageBlock(moduleId, -1);
      tools.querySelector('[data-page-down]').onclick = () => movePageBlock(moduleId, 1);
      tools.querySelector('[data-page-settings]').onclick = () => editPageBlock(moduleId, label, tab);
    }
    applyPageOrder();
  }
  function editPageBlock(moduleId, label, tab) {
    const configs = readPageModules(), current = configs[moduleId] || {}, appearance = current.appearance || {};
    let modal = $('#youku-module-editor');
    if (!modal) { modal = document.createElement('div'); modal.id = 'youku-module-editor'; modal.className = 'youku-editor-modal'; document.body.append(modal); }
    const color = /^#[0-9a-f]{6}$/i.test(appearance.background || '') ? appearance.background : '#343443';
    modal.innerHTML = `<div class="youku-editor-dialog"><div class="youku-editor-head"><div><b>${esc(label)}设置</b><small>独立控制显示与外观；Sip 原版高级功能保持不变</small></div><button type="button" data-close>×</button></div><form>
      <label class="youku-page-toggle"><input type="checkbox" name="visible" ${current.hidden ? '' : 'checked'}> 在访客首页显示此模块</label>
      <details class="youku-appearance-settings" open><summary>模块外观</summary><div class="youku-style-grid">
        <label>背景颜色<input name="background" type="color" value="${color}"></label>
        <label>圆角（px）<input name="radius" type="number" min="0" max="60" value="${clamp(appearance.radius ?? 0,0,60)}"></label>
        <label>内边距（px）<input name="padding" type="number" min="0" max="80" value="${clamp(appearance.padding ?? 0,0,80)}"></label>
        <label>不透明度<input name="opacity" type="number" min="0.1" max="1" step="0.05" value="${clamp(appearance.opacity ?? 1,0.1,1)}"></label>
        <label>边框颜色<input name="borderColor" type="color" value="${/^#[0-9a-f]{6}$/i.test(appearance.borderColor || '') ? appearance.borderColor : '#777788'}"></label>
        <label>边框宽度（px）<input name="borderWidth" type="number" min="0" max="8" value="${clamp(appearance.borderWidth ?? 0,0,8)}"></label>
        <label>最小高度（px）<input name="minHeight" type="number" min="0" max="600" value="${clamp(appearance.minHeight ?? 0,0,600)}"></label>
        <label>阴影<select name="shadow"><option value="none">无</option><option value="soft">柔和</option><option value="medium">中等</option><option value="strong">明显</option></select></label>
        <label>桌面宽度（%）<input name="widthDesktop" type="number" min="50" max="100" value="${clamp(appearance.devices?.desktop?.width ?? appearance.width ?? 100,50,100)}"></label>
        <label>平板宽度（%）<input name="widthTablet" type="number" min="50" max="100" value="${clamp(appearance.devices?.tablet?.width ?? appearance.width ?? 100,50,100)}"></label>
        <label>手机宽度（%）<input name="widthMobile" type="number" min="50" max="100" value="${clamp(appearance.devices?.mobile?.width ?? 100,50,100)}"></label>
        <label>水平位置<select name="align"><option value="left">靠左</option><option value="center">居中</option><option value="right">靠右</option></select></label>
      </div></details>
      <div class="youku-editor-actions"><button type="button" data-original>打开 Sip 原版详细设置</button><span></span><button type="button" data-close>取消</button><button type="submit" class="primary">保存模块</button></div>
    </form></div>`;
    modal.classList.add('open');
    const align = $('[name="align"]', modal); if (align) align.value = ['left','center','right'].includes(appearance.align) ? appearance.align : 'center';
    const shadow = $('[name="shadow"]', modal); if (shadow) shadow.value = ['none','soft','medium','strong'].includes(appearance.shadow) ? appearance.shadow : 'none';
    $$('[data-close]', modal).forEach(button => button.onclick = () => modal.classList.remove('open'));
    $('[data-original]', modal).onclick = () => { modal.classList.remove('open'); openOriginalSettings(tab); };
    $('form', modal).onsubmit = event => {
      event.preventDefault(); capture(); const data = new FormData(event.currentTarget);
      configs[moduleId] = { hidden: !data.has('visible'), appearance: {
        background: String(data.get('background') || '#343443'), radius: clamp(data.get('radius'),0,60),
        padding: clamp(data.get('padding'),0,80), opacity: clamp(data.get('opacity'),0.1,1),
        borderColor: String(data.get('borderColor') || '#777788'), borderWidth: clamp(data.get('borderWidth'),0,8),
        minHeight: clamp(data.get('minHeight'),0,600), shadow: ['none','soft','medium','strong'].includes(data.get('shadow')) ? data.get('shadow') : 'none',
        width: clamp(data.get('widthDesktop'),50,100), align: ['left','center','right'].includes(data.get('align')) ? data.get('align') : 'center',
        devices: { desktop: { width: clamp(data.get('widthDesktop'),50,100) }, tablet: { width: clamp(data.get('widthTablet'),50,100) }, mobile: { width: clamp(data.get('widthMobile'),50,100) } }
      }};
      localStorage.setItem('youkuPageModules', JSON.stringify(configs));
      const element = $(`[data-youku-page-module="${moduleId}"]`);
      if (element) { element.classList.toggle('youku-page-module-hidden', configs[moduleId].hidden); applyPageBlockStyle(element, configs[moduleId]); }
      modal.classList.remove('open'); queueSave();
    };
  }
  function updateSelectionUI() {
    const count = selectedModules.size;
    const label = $('.youku-selection-state'); if (label) label.textContent = `已选 ${count}`;
    ['align-left','align-top','distribute-x','distribute-y','equal-width','equal-height','group','batch-duplicate','batch-lock','batch-unlock','batch-delete','ungroup','clear-selection'].forEach(action => {
      const button = $(`[data-action="${action}"]`); if (!button) return;
      if (action === 'clear-selection') button.disabled = count === 0;
      else if (action === 'group') button.disabled = count < 2;
      else if (action === 'batch-duplicate' || action === 'batch-delete') button.disabled = count < 1;
      else if (action === 'ungroup') button.disabled = count === 0 || !selectionHasGroup();
      else if (action === 'batch-lock') button.disabled = count === 0 || selectionAllLocked();
      else if (action === 'batch-unlock') button.disabled = count === 0 || selectionAllUnlocked();
      else button.disabled = count < 2;
    });
  }
  function selectedLayoutEntries() {
    const layouts = readLayouts()?.[activeDevice] || {};
    return [...selectedModules].map(moduleId => ({ id: moduleId, layout: layouts[moduleId] || {} }));
  }
  function selectionHasGroup() { return selectedLayoutEntries().some(item => item.layout.groupId); }
  function selectionAllLocked() { const items = selectedLayoutEntries(); return items.length > 0 && items.every(item => !!item.layout.locked); }
  function selectionAllUnlocked() { const items = selectedLayoutEntries(); return items.length > 0 && items.every(item => !item.layout.locked); }
  function expandMovingSelection(seedIds, positions, layouts = readLayouts()?.[activeDevice] || {}) {
    const ids = new Set(seedIds);
    let changed = true;
    while (changed) {
      changed = false;
      for (const moduleId of [...ids]) {
        const groupId = layouts[moduleId]?.groupId;
        if (!groupId) continue;
        for (const item of positions) {
          if (layouts[item.id]?.groupId === groupId && !ids.has(item.id)) { ids.add(item.id); changed = true; }
        }
      }
    }
    const items = positions.filter(item => ids.has(item.id));
    if (items.some(item => item.el.classList.contains('youku-locked'))) return null;
    return new Set(items.map(item => item.id));
  }
  function decorateSelection() {
    $$('.youku-editable-module').forEach(element => {
      const chosen = selectedModules.has(element.dataset.youkuId);
      element.classList.toggle('youku-selected-module', chosen);
      const button = element.querySelector('[data-select]');
      if (button) { button.setAttribute('aria-pressed', String(chosen)); button.textContent = chosen ? '☑ 已选择' : '□ 选择'; }
    });
    updateSelectionUI();
  }
  function applySelectionAction(action) {
    const positions = inferPositions().filter(item => selectedModules.has(item.id) && !item.el.classList.contains('youku-locked'));
    if (positions.length < 2) return;
    capture();
    withLocalTransaction(() => {
    const minX = Math.min(...positions.map(item => item.x));
    const minY = Math.min(...positions.map(item => item.y));
    const commonWidth = Math.min(columns(), Math.max(...positions.map(item => item.w)));
    const commonHeight = Math.max(...positions.map(item => item.h));
    const byX = [...positions].sort((a,b) => a.x-b.x || a.y-b.y);
    const byY = [...positions].sort((a,b) => a.y-b.y || a.x-b.x);
    if (action === 'distribute-x' && positions.length > 2) {
      const first=byX[0], last=byX.at(-1), occupied=byX.reduce((sum,item)=>sum+item.w,0);
      const gap=(last.x+last.w-first.x-occupied)/(byX.length-1); let cursor=first.x;
      byX.forEach(item=>{item.x=Math.round(cursor);cursor+=item.w+gap;});
    }
    if (action === 'distribute-y' && positions.length > 2) {
      const first=byY[0], last=byY.at(-1), occupied=byY.reduce((sum,item)=>sum+item.h,0);
      const gap=(last.y+last.h-first.y-occupied)/(byY.length-1); let cursor=first.y;
      byY.forEach(item=>{item.y=Math.round(cursor);cursor+=item.h+gap;});
    }
    for (const item of positions) {
      if (action === 'align-left') item.x=minX;
      if (action === 'align-top') item.y=minY;
      if (action === 'equal-width') item.w=Math.min(commonWidth, columns()-item.x);
      if (action === 'equal-height') item.h=commonHeight;
      item.x=clamp(item.x,0,columns()-item.w); item.y=Math.max(0,item.y);
      setLayout(item.id,{x:item.x,y:item.y,span:item.w,rowSpan:item.h});
    }
    const resolved = resolveCollisions(inferPositions(), positions[0].id);
    resolved.forEach(item => { setLayout(item.id, { x:item.x, y:item.y, span:item.w, rowSpan:item.h }); paintPosition(item.el, item); });
    });
    queueSave();
  }
  function applyBatchAction(action) {
    const chosen = [...selectedModules];
    if (!chosen.length) return;
    if (action === 'batch-delete' && !confirm(`确定删除选中的 ${chosen.length} 个模块？此操作会同时移除分类及其链接。`)) return;
    capture();
    withLocalTransaction(() => {
    const layouts = readLayouts();
    const current = layouts[activeDevice] ||= {};
    if (action === 'group') {
      if (chosen.length < 2) return;
      const groupId = `yg-${crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2)}`;
      for (const device of ['desktop','tablet','mobile']) {
        layouts[device] ||= {};
        const previousGroups = new Set(chosen.map(moduleId => layouts[device][moduleId]?.groupId).filter(Boolean));
        Object.values(layouts[device]).forEach(entry => { if (previousGroups.has(entry.groupId)) delete entry.groupId; });
        chosen.forEach(moduleId => { layouts[device][moduleId] = { ...(layouts[device][moduleId] || {}), groupId }; });
      }
      writeLayouts(layouts); status.textContent = `已组合 ${chosen.length} 个模块`;
    } else if (action === 'ungroup') {
      const groupIds = new Set();
      for (const device of ['desktop','tablet','mobile']) {
        layouts[device] ||= {};
        chosen.forEach(moduleId => { const groupId = layouts[device][moduleId]?.groupId; if (groupId) groupIds.add(groupId); });
      }
      for (const device of ['desktop','tablet','mobile']) {
        Object.values(layouts[device]).forEach(entry => { if (groupIds.has(entry.groupId)) delete entry.groupId; });
      }
      writeLayouts(layouts);
    } else if (action === 'batch-lock' || action === 'batch-unlock') {
      const locked = action === 'batch-lock';
      chosen.forEach(moduleId => { current[moduleId] = { ...(current[moduleId] || {}), locked }; });
      writeLayouts(layouts);
    } else if (action === 'batch-duplicate') {
      const modules = readModules();
      const copies = [];
      for (const moduleId of chosen) {
        if (moduleId.startsWith('category:') && typeof categories !== 'undefined' && typeof links !== 'undefined') {
          const categoryId = moduleId.slice('category:'.length), source = categories.find(item => item.id === categoryId);
          if (!source) continue;
          const newId = `cat-${Math.random().toString(36).slice(2,9)}`;
          categories.push({ ...source, id:newId, name:`${source.name}（副本）` });
          links[newId] = JSON.parse(JSON.stringify(links[categoryId] || []));
          copies.push({ sourceId:moduleId, newId:`category:${newId}` });
        } else {
          const source = modules.find(item => item.id === moduleId); if (!source) continue;
          const copy = { ...source, id:id(), title:`${source.title || '模块'}（副本）` };
          modules.push(copy); copies.push({ sourceId:moduleId, newId:copy.id });
        }
      }
      writeModules(modules);
      if (typeof categories !== 'undefined' && typeof saveCategories === 'function') saveCategories(categories);
      if (typeof links !== 'undefined') localStorage.setItem('links', JSON.stringify(links));
      for (const device of ['desktop','tablet','mobile']) {
        layouts[device] ||= {};
        const deviceColumns = device === 'desktop' ? 12 : device === 'tablet' ? 8 : 4;
        const copiedGroups = new Map();
        copies.forEach(({sourceId,newId}) => {
          const source = layouts[device][sourceId] || {};
          const span = clamp(source.span || 1,1,deviceColumns);
          const copyLayout = { ...source, x:clamp((source.x || 0)+1,0,deviceColumns-span), y:Math.max(0,(source.y || 0)+1), locked:false };
          if (source.groupId) {
            if (!copiedGroups.has(source.groupId)) copiedGroups.set(source.groupId, `yg-${crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2)}`);
            copyLayout.groupId = copiedGroups.get(source.groupId);
          } else delete copyLayout.groupId;
          layouts[device][newId] = copyLayout;
        });
      }
      writeLayouts(layouts);
    } else if (action === 'batch-delete') {
      const customIds = new Set(chosen.filter(value => !value.startsWith('category:')));
      writeModules(readModules().filter(module => !customIds.has(module.id)));
      const categoryIds = new Set(chosen.filter(value => value.startsWith('category:')).map(value => value.slice('category:'.length)));
      if (categoryIds.size && typeof categories !== 'undefined') {
        categories = categories.filter(category => !categoryIds.has(category.id));
        if (typeof links !== 'undefined') { categoryIds.forEach(categoryId => delete links[categoryId]); localStorage.setItem('links', JSON.stringify(links)); }
        if (typeof saveCategories === 'function') saveCategories(categories);
      }
      for (const device of ['desktop','tablet','mobile']) { layouts[device] ||= {}; chosen.forEach(moduleId => delete layouts[device][moduleId]); }
      writeLayouts(layouts);
    }
    });
    selectedModules.clear();
    if (action === 'batch-duplicate' || action === 'batch-delete') {
      if (typeof renderLinksGrid === 'function') renderLinksGrid();
      renderCustom();
    }
    decorate();
    if (action === 'batch-duplicate') {
      const positions = resolveCollisions(inferPositions());
      withLocalTransaction(() => positions.forEach(item => setLayout(item.id,{x:item.x,y:item.y,span:item.w,rowSpan:item.h})));
      positions.forEach(item => paintPosition(item.el,item));
    }
    queueSave();
  }
  function decorate() { decorateCategories(); renderCustom(); decoratePageBlocks(); applyDeviceLayout(); decorateSelection(); }

  const GRID_GAP = 18, GRID_ROW = 108;
  const getGridItems = () => $$('.youku-editable-module', $('#links-grid')).filter(el => !el.hidden);
  const positionOf = (el) => {
    const l = layoutFor(el.dataset.youkuId);
    return { x: Number.isInteger(l.x) ? l.x : null, y: Number.isInteger(l.y) ? l.y : null,
      w: clamp(l.span || (el.classList.contains('youku-custom-module') ? Math.min(4, columns()) : Math.ceil(columns()/2)),1,columns()),
      h: clamp(l.rowSpan || 1,1,24) };
  };
  const paintPosition = (el, pos) => {
    el.style.gridColumn = `${pos.x + 1} / span ${pos.w}`;
    el.style.gridRow = `${pos.y + 1} / span ${pos.h}`;
  };
  const intersects = (a,b) => a.x < b.x+b.w && a.x+a.w > b.x && a.y < b.y+b.h && a.y+a.h > b.y;
  function resolveCollisions(items, movingId) {
    // Treat saved groups as rigid units. `movingId` may be an ID or a Set
    // containing every item in a multi-selection (including expanded groups).
    const movingIds = movingId instanceof Set ? movingId : new Set(movingId ? [movingId] : []);
    const layouts = readLayouts()?.[activeDevice] || {};
    const units = new Map();
    for (const item of items) {
      const groupId = layouts[item.id]?.groupId;
      const unitId = movingIds.has(item.id) ? 'moving-selection' : groupId ? `group:${groupId}` : `item:${item.id}`;
      if (!units.has(unitId)) units.set(unitId, { id: unitId, members: [], moving: false, locked: false, y: Infinity, x: Infinity });
      const unit = units.get(unitId);
      unit.members.push(item);
      unit.moving ||= movingIds.has(item.id);
      unit.locked ||= item.el.classList.contains('youku-locked');
      unit.y = Math.min(unit.y, item.y);
      unit.x = Math.min(unit.x, item.x);
    }
    const ordered = [...units.values()].sort((a,b) => Number(b.locked)-Number(a.locked) || Number(b.moving)-Number(a.moving) || a.y-b.y || a.x-b.x);
    const placed = [];
    for (const unit of ordered) {
      // Shift a rigid unit as a whole when its bounding box crosses the grid;
      // never clamp individual members, which would distort group geometry.
      const left = Math.min(...unit.members.map(item => item.x));
      const right = Math.max(...unit.members.map(item => item.x + item.w));
      const shiftX = left < 0 ? -left : right > columns() ? columns() - right : 0;
      const top = Math.min(...unit.members.map(item => item.y));
      const shiftY = top < 0 ? -top : 0;
      if (!unit.locked) unit.members.forEach(item => { item.x += shiftX; item.y += shiftY; });
      let guard = 0;
      const collides = () => unit.members.some(member => placed.some(other => intersects(member,other)));
      while (!unit.locked && collides() && guard++ < 500) unit.members.forEach(member => { member.y++; });
      placed.push(...unit.members);
    }
    return placed;
  }
  function inferPositions() {
    const grid = $('#links-grid'), rect = grid.getBoundingClientRect();
    const gap = parseFloat(getComputedStyle(grid).columnGap) || GRID_GAP;
    const unit = (grid.clientWidth-gap*(columns()-1))/columns();
    const rowPitch = GRID_ROW + (parseFloat(getComputedStyle(grid).rowGap) || GRID_GAP);
    const items = getGridItems().map(el => {
      const r=el.getBoundingClientRect(), pos=positionOf(el);
      const x=pos.x===null ? clamp(Math.round((r.left-rect.left)/(unit+gap)),0,columns()-pos.w) : pos.x;
      const y=pos.y===null ? Math.max(0,Math.round((r.top-rect.top)/rowPitch)) : pos.y;
      const h=pos.h===1 ? clamp(Math.ceil((el.scrollHeight+GRID_GAP)/rowPitch),1,24) : pos.h;
      return {id:el.dataset.youkuId,el,x,y,w:pos.w,h};
    });
    return resolveCollisions(items);
  }
  function applyDeviceLayout() {
    const grid = $('#links-grid'); if (!grid) return;
    const count = columns();
    grid.style.setProperty('--youku-admin-columns', count);
    grid.classList.add('youku-layout-grid');
    ensureGuideLayer();
    $$('.youku-editable-module', grid).forEach(el => {
      const layout = layoutFor(el.dataset.youkuId);
      const span = clamp(layout.span || (el.classList.contains('youku-custom-module') ? Math.min(4,count) : Math.ceil(count/2)),1,count);
      el.style.gridColumn = Number.isInteger(layout.x) ? `${clamp(layout.x,0,count-span)+1} / span ${span}` : `span ${span}`;
      const measuredRows = clamp(Math.ceil((el.scrollHeight + 18) / (GRID_ROW + (parseFloat(getComputedStyle(grid).rowGap) || GRID_GAP))), 1, 24);
      const rowSpan = clamp(layout.rowSpan || measuredRows, 1, 24);
      el.style.gridRow = Number.isInteger(layout.y) ? `${Math.max(0,layout.y)+1} / span ${rowSpan}` : `auto / span ${rowSpan}`;
      el.style.order = layout.order === undefined ? '' : String(layout.order);
      el.classList.toggle('youku-hidden-module', !!layout.hidden);
      el.classList.toggle('youku-locked', !!layout.locked);
      const hideButton = el.querySelector('[data-hide]'), lockButton = el.querySelector('[data-lock]');
      if (hideButton) hideButton.textContent = layout.hidden ? '显示' : '隐藏';
      if (lockButton) lockButton.textContent = layout.locked ? '解锁' : '锁定';
    });
    $$('.youku-toolbar [data-device]').forEach(button => button.classList.toggle('active', button.dataset.device === activeDevice));
    document.body.dataset.youkuDevice = activeDevice;
    decoratePageBlocks();
  }
  function beginMove(event, element, moduleId) {
    if (element.classList.contains('youku-locked')) return;
    const grid=$('#links-grid'), rect=element.getBoundingClientRect();
    const positions=inferPositions();
    const item=positions.find(p=>p.id===moduleId);
    if (!grid || !item) return;
    const requested = selectedModules.has(moduleId) && selectedModules.size > 1 ? [...selectedModules] : [moduleId];
    const moveIds = expandMovingSelection(requested, positions);
    if (!moveIds || !moveIds.has(moduleId)) return;
    event.preventDefault(); capture();
    dragState={type:'move',id:moduleId,element,positions,basePositions:positions.map(item=>({...item})),moveIds:[...moveIds],offsetX:event.clientX-rect.left,offsetY:event.clientY-rect.top,
      gridRect:grid.getBoundingClientRect(),unit:(grid.clientWidth-(parseFloat(getComputedStyle(grid).columnGap)||GRID_GAP)*(columns()-1))/columns(),
      gap:parseFloat(getComputedStyle(grid).columnGap)||GRID_GAP,rowPitch:GRID_ROW+(parseFloat(getComputedStyle(grid).rowGap)||GRID_GAP),
      startX:item?.x||0,startY:item?.y||0};
    element.classList.add('youku-moving');
    document.addEventListener('pointerup',endPointer,{once:true}); document.addEventListener('pointercancel',endPointer,{once:true}); document.addEventListener('pointermove',movePointer);
  }
  function beginResize(event, element, moduleId, axis) {
    if (element.classList.contains('youku-locked')) return;
    event.preventDefault(); capture();
    const positions=inferPositions(), item=positions.find(p=>p.id===moduleId);
    dragState={type:'resize',axis,id:moduleId,element,positions,basePositions:positions.map(item=>({...item})),x:event.clientX,y:event.clientY,
      startSpan:item?.w||1,startRowSpan:item?.h||1,width:element.getBoundingClientRect().width,height:element.getBoundingClientRect().height};
    element.classList.add('youku-resizing');
    document.addEventListener('pointerup',endPointer,{once:true}); document.addEventListener('pointercancel',endPointer,{once:true}); document.addEventListener('pointermove',movePointer);
  }
  function ensureGuideLayer() {
    const grid = $('#links-grid'); if (!grid) return null;
    if (!guideLayer || !guideLayer.isConnected) {
      guideLayer = document.createElement('div'); guideLayer.className = 'youku-alignment-guides';
      guideLayer.setAttribute('aria-hidden', 'true'); grid.append(guideLayer);
    }
    return guideLayer;
  }
  function clearGuides() { if (guideLayer) guideLayer.replaceChildren(); }
  function showGuides(items, movingId) {
    const layer = ensureGuideLayer(); if (!layer) return;
    layer.replaceChildren();
    const moving = items.find(item => item.id === movingId); if (!moving) return;
    const vertical = new Set(), horizontal = new Set();
    for (const other of items) {
      if (other.id === movingId) continue;
      for (const edge of [other.x, other.x + other.w]) {
        if (moving.x === edge || moving.x + moving.w === edge) vertical.add(edge);
      }
      for (const edge of [other.y, other.y + other.h]) {
        if (moving.y === edge || moving.y + moving.h === edge) horizontal.add(edge);
      }
    }
    const count = columns();
    for (const x of vertical) {
      const line = document.createElement('i'); line.className = 'youku-guide-vertical';
      line.style.left = `${x / count * 100}%`; layer.append(line);
    }
    for (const y of horizontal) {
      const line = document.createElement('i'); line.className = 'youku-guide-horizontal';
      const grid = $('#links-grid'); const pitch = 108 + (parseFloat(getComputedStyle(grid).rowGap) || GRID_GAP);
      line.style.top = `${y * pitch}px`; layer.append(line);
    }
  }
  function previewPositions(items,movingId) {
    const resolved=resolveCollisions(items, dragState?.type === 'move' ? new Set(dragState.moveIds) : movingId);
    resolved.forEach(item=>paintPosition(item.el,item));
    showGuides(resolved,movingId);
  }
  function snapToNeighbors(item, items) {
    const tolerance = 0.38;
    let bestX = null, bestY = null, dx = tolerance + 1, dy = tolerance + 1;
    for (const other of items) {
      if (other.id === item.id) continue;
      const xCandidates = [other.x, other.x + other.w, other.x - item.w, other.x + other.w - item.w];
      const yCandidates = [other.y, other.y + other.h, other.y - item.h, other.y + other.h - item.h];
      for (const candidate of xCandidates) {
        const distance = Math.abs(candidate - item.x);
        if (distance < dx) { dx = distance; bestX = candidate; }
      }
      for (const candidate of yCandidates) {
        const distance = Math.abs(candidate - item.y);
        if (distance < dy) { dy = distance; bestY = candidate; }
      }
    }
    if (bestX !== null && dx <= tolerance) item.x = clamp(bestX, 0, columns() - item.w);
    if (bestY !== null && dy <= tolerance) item.y = Math.max(0, bestY);
  }
  function movePointer(event) {
    if(!dragState)return;
    const state=dragState; state.positions=state.basePositions.map(item=>({...item}));
    const item=state.positions.find(p=>p.id===state.id); if(!item)return;
    if(state.type==='resize') {
      if(state.axis==='width') {
        const grid=$('#links-grid'),gap=parseFloat(getComputedStyle(grid).columnGap)||GRID_GAP;
        const unit=(grid.clientWidth-gap*(columns()-1))/columns();
        item.w=clamp(Math.round((state.width+event.clientX-state.x+gap)/(unit+gap)),1,columns()-item.x);
      } else item.h=clamp(Math.round((state.height+event.clientY-state.y+GRID_GAP)/(GRID_ROW+GRID_GAP)),1,24);
    } else {
      const requestedX=Math.round((event.clientX-state.gridRect.left-state.offsetX)/(state.unit+state.gap));
      const requestedY=Math.round((event.clientY-state.gridRect.top-state.offsetY)/state.rowPitch);
      const movingIds=new Set(state.moveIds || [state.id]);
      const movingItems=state.positions.filter(p=>movingIds.has(p.id));
      const minDx=Math.max(...movingItems.map(p=>-p.x));
      const maxDx=Math.min(...movingItems.map(p=>columns()-p.x-p.w));
      const minDy=Math.max(...movingItems.map(p=>-p.y));
      const dx=clamp(requestedX-item.x,minDx,maxDx);
      const dy=Math.max(requestedY-item.y,minDy);
      for (const moving of movingItems) { moving.x+=dx; moving.y+=dy; }
      const movedAnchorX=item.x, movedAnchorY=item.y;
      snapToNeighbors(item, state.positions.filter(p=>!movingIds.has(p.id)));
      const snappedDx=clamp(item.x-movedAnchorX,minDx-dx,maxDx-dx);
      const snappedDy=Math.max(item.y-movedAnchorY,minDy-dy);
      if (snappedDx || snappedDy) for (const moving of movingItems) { moving.x+=snappedDx; moving.y+=snappedDy; }
    }
    previewPositions(state.positions,state.id);
  }
  function endPointer() {
    document.removeEventListener('pointermove',movePointer); document.removeEventListener('pointercancel',endPointer); if(!dragState)return;
    const state=dragState; state.element.classList.remove('youku-moving','youku-resizing');
    clearGuides();
    const final=resolveCollisions(state.positions,state.type === 'move' ? new Set(state.moveIds) : state.id);
    withLocalTransaction(() => final.forEach(item=>setLayout(item.id,{x:item.x,y:item.y,span:item.w,rowSpan:item.h})));
    final.forEach(item=>paintPosition(item.el,item));
    dragState=null; queueSave();
  }

  function openModuleLibrary() {
    let modal = $('#youku-module-library');
    if (!modal) { modal = document.createElement('div'); modal.id = 'youku-module-library'; modal.className = 'youku-editor-modal'; document.body.append(modal); }
    modal.innerHTML = `<div class="youku-editor-dialog youku-library-dialog">
      <div class="youku-editor-head"><div><b>模块库</b><small>添加自定义内容，或管理原版 Sip 功能</small></div><button type="button" data-close aria-label="关闭">×</button></div>
      <section class="youku-library-section"><h3>自定义模块</h3><div class="youku-library-grid">
        <button type="button" data-library-add="text"><b>文</b><span>文本模块</span><small>标题、说明、公告和普通文字</small></button>
        <button type="button" data-library-add="image"><b>▧</b><span>图片模块</span><small>通过 HTTPS 地址添加图片</small></button>
        <button type="button" data-library-add="html"><b>‹/›</b><span>HTML 模块</span><small>隔离 iframe 中显示自定义 HTML</small></button>
        <button type="button" data-library-add="divider"><b>―</b><span>分隔线</span><small>用于分隔不同内容区域</small></button>
        <button type="button" data-library-add="spacer"><b>↕</b><span>空白容器</span><small>为页面布局预留空间</small></button>
      </div></section>
      <section class="youku-library-section"><h3>原版 Sip 模块与功能</h3><div class="youku-library-grid">
        <button type="button" data-library-tab="general"><b>⌂</b><span>页头与品牌</span><small>原版名称、标识和常规设置</small></button>
        <button type="button" data-library-tab="search"><b>⌕</b><span>搜索模块</span><small>原版搜索引擎与搜索栏设置</small></button>
        <button type="button" data-library-tab="widgets"><b>☼</b><span>天气与名言</span><small>原版页脚组件与小部件设置</small></button>
        <button type="button" data-library-tab="categories"><b>▦</b><span>分类与网站</span><small>原版分类、链接和图标管理</small></button>
        <button type="button" data-library-tab="appearance"><b>◐</b><span>主题与外观</span><small>原版配色、背景、字体和效果</small></button>
      </div></section>
      <p class="youku-library-note">原版模块会继续使用 Sip 自带的渲染和设置功能；添加自定义模块不会替换原版模块。</p>
    </div>`;
    modal.classList.add('open');
    $('[data-close]', modal).onclick = () => modal.classList.remove('open');
    modal.onclick = event => {
      if (event.target === modal) { modal.classList.remove('open'); return; }
      const add = event.target.closest('[data-library-add]');
      if (add) { const type = add.dataset.libraryAdd; modal.classList.remove('open'); addCustom(type); return; }
      const tab = event.target.closest('[data-library-tab]');
      if (tab) { const key = tab.dataset.libraryTab; modal.classList.remove('open'); openOriginalSettings(key); }
    };
  }

  function openOriginalSettings(tab) {
    const overlay = $('#settings-overlay');
    if (!overlay) return;
    const heading = $('.settings-header h3', overlay);
    if (heading) heading.innerHTML = '<i class="fa-solid fa-sliders"></i> YOUKU 全局设置';
    overlay.classList.add('youku-managed-settings', 'active');
    const button = $(`.settings-tab[data-tab="${tab}"]`, overlay);
    if (button) button.click();
  }
  function gridPositionFields(moduleId, fallback = { x: 0, y: 0, w: 4, h: 1 }) {
    const current = layoutFor(moduleId);
    const measured = inferPositions().find(item => item.id === moduleId) || fallback;
    return `<div class="youku-style-grid youku-grid-position-fields">
      <label>网格横坐标<input name="x" type="number" min="0" max="${columns()-1}" value="${clamp(current.x ?? measured.x ?? 0,0,columns()-1)}"></label>
      <label>网格纵坐标<input name="y" type="number" min="0" max="200" value="${clamp(current.y ?? measured.y ?? 0,0,200)}"></label>
      <label>模块宽度（列）<input name="span" type="number" min="1" max="${columns()}" value="${clamp(current.span ?? measured.w ?? 4,1,columns())}"></label>
      <label>模块高度（行）<input name="rowSpan" type="number" min="1" max="24" value="${clamp(current.rowSpan ?? measured.h ?? 1,1,24)}"></label>
    </div>`;
  }
  function persistGridPosition(moduleId, data) {
    const positions = inferPositions();
    const selected = positions.find(item => item.id === moduleId);
    if (!selected) return;
    selected.x = clamp(data.get('x'), 0, columns() - 1);
    selected.y = clamp(data.get('y'), 0, 200);
    selected.w = clamp(data.get('span'), 1, columns());
    selected.x = clamp(selected.x, 0, columns() - selected.w);
    selected.h = clamp(data.get('rowSpan'), 1, 24);
    const resolved = resolveCollisions(positions, moduleId);
    withLocalTransaction(() => resolved.forEach(item => setLayout(item.id, { x: item.x, y: item.y, span: item.w, rowSpan: item.h })));
  }

  function editCategory(moduleId) {
    if (typeof categories === 'undefined') return;
    const categoryId = moduleId.slice('category:'.length);
    const category = categories.find(item => item.id === categoryId);
    if (!category) return;
    let modal = $('#youku-module-editor');
    if (!modal) { modal = document.createElement('div'); modal.id = 'youku-module-editor'; modal.className = 'youku-editor-modal'; document.body.append(modal); }
    const appearance = category.appearance || {};
    const initialPosition = inferPositions().find(item => item.id === moduleId) || {x:0,y:0,w:Math.ceil(columns()/2),h:1};
    const colorField = (label, name, value) => `<label>${label}<input name="${name}" type="color" value="${/^#[0-9a-f]{6}$/i.test(value || '') ? value : '#343443'}"></label>`;
    modal.innerHTML = `<div class="youku-editor-dialog"><div class="youku-editor-head"><div><b>分类模块设置</b><small>仅修改当前分类，不影响其他分类</small></div><button type="button" data-close>×</button></div><form>
      <label>分类名称<input name="name" maxlength="40" value="${esc(category.name || '')}" required></label>
      <label>图标类名<input name="icon" value="${esc(category.icon || 'fa-solid fa-folder')}" placeholder="fa-solid fa-folder"></label>
      <details class="youku-appearance-settings" open><summary>分类外观</summary><div class="youku-style-grid">
        ${colorField('背景颜色', 'background', appearance.background || '#343443')}
        ${colorField('文字颜色', 'color', appearance.color || '#eeeeee')}
        <label>圆角（px）<input name="radius" type="number" min="0" max="60" value="${clamp(appearance.radius ?? 14,0,60)}"></label>
        <label>内边距（px）<input name="padding" type="number" min="0" max="80" value="${clamp(appearance.padding ?? 14,0,80)}"></label>
        <label>每行链接数<input name="linkColumns" type="number" min="1" max="6" value="${clamp(appearance.linkColumns ?? 2,1,6)}"></label>
      </div></details><details class="youku-appearance-settings" open><summary>网格位置与尺寸（与自定义模块共用布局）</summary>${gridPositionFields(moduleId, initialPosition)}</details><div class="youku-editor-actions"><button type="button" data-close>取消</button><button type="submit" class="primary">保存分类</button></div></form></div>`;
    modal.classList.add('open');
    $$('[data-close]', modal).forEach(button => button.onclick = () => modal.classList.remove('open'));
    $('form', modal).onsubmit = event => {
      event.preventDefault(); capture(); const data = new FormData(event.currentTarget);
      category.name = String(data.get('name') || '').trim();
      category.icon = String(data.get('icon') || 'fa-solid fa-folder').trim().replace(/[<>]/g, '');
      category.appearance = {
        background: String(data.get('background') || '#343443'), color: String(data.get('color') || '#eeeeee'),
        radius: clamp(data.get('radius'), 0, 60), padding: clamp(data.get('padding'), 0, 80),
        linkColumns: clamp(data.get('linkColumns'), 1, 6)
      };
      persistGridPosition(moduleId, data);
      if (typeof saveCategories === 'function') saveCategories(categories);
      if (typeof renderLinksGrid === 'function') renderLinksGrid();
      decorate(); modal.classList.remove('open'); queueSave();
    };
  }

  function editCustom(moduleId) {
    const list = readModules(), index = list.findIndex(m => m.id === moduleId); if (index < 0) return;
    const module = list[index];
    const initialPosition = inferPositions().find(item => item.id === moduleId) || {x:0,y:0,w:4,h:1};
    let modal = $('#youku-module-editor');
    if (!modal) { modal = document.createElement('div'); modal.id = 'youku-module-editor'; modal.className = 'youku-editor-modal'; document.body.append(modal); }
    const field = (label, key, value, area = false) => `<label>${label}${area ? `<textarea name="${key}" rows="${module.type === 'html' ? 14 : 6}">${esc(value)}</textarea>` : `<input name="${key}" value="${esc(value)}">`}</label>`;
    const appearance = module.appearance || {};
    const colorField = (label, key, value) => `<label>${label}<input name="${key}" type="color" value="${/^#[0-9a-f]{6}$/i.test(value || '') ? value : '#343443'}"></label>`;
    let fields = field('模块标题', 'title', module.title || '');
    if (module.type === 'text' || module.type === 'html') fields += field(module.type === 'html' ? 'HTML 内容（在隔离 iframe 中运行）' : '文本内容', 'content', module.content || '', true);
    if (module.type === 'image') fields += field('图片 HTTPS 地址', 'url', module.url || '') + field('图片说明', 'alt', module.alt || '');
    fields += '<details class="youku-appearance-settings"><summary>外观样式</summary><div class="youku-style-grid">' + colorField('背景颜色', 'styleBg', appearance.background || '#343443') + colorField('文字颜色', 'styleColor', appearance.color || '#eeeeee') + field('圆角（px）', 'styleRadius', appearance.radius ?? 14) + field('内边距（px）', 'stylePadding', appearance.padding ?? 14) + field('透明度（0–1）', 'styleOpacity', appearance.opacity ?? 0.45) + field('字体大小（px）', 'styleFontSize', appearance.fontSize ?? 15) + '</div><label>文字对齐<select name="styleAlign"><option value="left">左对齐</option><option value="center">居中</option><option value="right">右对齐</option></select></label></details>';
    modal.innerHTML = `<div class="youku-editor-dialog"><div class="youku-editor-head"><div><b>模块设置</b><small>${module.type.toUpperCase()} 模块</small></div><button type="button" data-close>×</button></div><form>${fields}<details class="youku-appearance-settings" open><summary>网格位置与尺寸（与分类模块共用布局）</summary>${gridPositionFields(moduleId, initialPosition)}</details><div class="youku-editor-actions"><button type="button" data-close>取消</button><button type="submit" class="primary">保存模块</button></div></form></div>`;
    modal.classList.add('open');
    const alignSelect = $('[name="styleAlign"]', modal); if (alignSelect) alignSelect.value = appearance.align || 'left';
    $$('[data-close]', modal).forEach(button => button.onclick = () => modal.classList.remove('open'));
    $('form', modal).onsubmit = event => {
      event.preventDefault(); capture(); const data = new FormData(event.currentTarget);
      const next = { ...module, title: String(data.get('title') || '') };
      if (module.type === 'text' || module.type === 'html') next.content = String(data.get('content') || '');
      if (module.type === 'image') { next.url = String(data.get('url') || '').trim(); next.alt = String(data.get('alt') || ''); if (next.url && !/^https:\/\//i.test(next.url)) { alert('图片地址必须使用 HTTPS。'); return; } }
      next.appearance = { background: String(data.get('styleBg') || '#343443'), color: String(data.get('styleColor') || '#eeeeee'), radius: clamp(data.get('styleRadius'), 0, 60), padding: clamp(data.get('stylePadding'), 0, 80), opacity: clamp(data.get('styleOpacity'), 0, 1), fontSize: clamp(data.get('styleFontSize'), 8, 48), align: ['left','center','right'].includes(data.get('styleAlign')) ? data.get('styleAlign') : 'left' };
      list[index] = next; writeModules(list); persistGridPosition(moduleId, data);
      modal.classList.remove('open'); renderCustom(); applyDeviceLayout(); queueSave();
    };
  }
  function addCustom(type) {
    if (!TYPES.has(type)) return;
    capture(); const list = readModules(); const module = { id: id(), type, title: '', content: '', url: '', alt: '' };
    list.push(module); writeModules(list); renderCustom(); editCustom(module.id); queueSave();
  }
  function duplicateCustom(moduleId) {
    capture(); const list = readModules(), index = list.findIndex(m => m.id === moduleId); if (index < 0) return;
    const copy = { ...list[index], id: id(), title: `${list[index].title || '模块'}（副本）` };
    list.splice(index + 1, 0, copy); writeModules(list); renderCustom(); queueSave();
  }
  function duplicateCategory(moduleId) {
    const categoryId = moduleId.slice('category:'.length);
    if (typeof categories === 'undefined' || typeof links === 'undefined') return;
    const source = categories.find(c => c.id === categoryId); if (!source) return;
    capture(); const copy = { ...source, id: `cat-${Math.random().toString(36).slice(2, 9)}`, name: `${source.name}（副本）` };
    categories.push(copy); links[copy.id] = JSON.parse(JSON.stringify(links[categoryId] || []));
    saveCategories(categories); localStorage.setItem('links', JSON.stringify(links));
    if (typeof renderLinksGrid === 'function') renderLinksGrid(); decorate(); queueSave();
  }
  function updateHistoryButtons() {
    const undo = $('[data-action="undo"]'), redo = $('[data-action="redo"]');
    if (undo) undo.disabled = !undoStack.length; if (redo) redo.disabled = !redoStack.length;
  }
  async function restoreHistory(from, to) {
    if (!from.length) return;
    to.push(snapshot()); const state = JSON.parse(from.pop()); applying = true;
    localStorage.clear(); Object.entries(state).forEach(([key, value]) => localStorage.setItem(key, value));
    applying = false;
    // Sip keeps its live settings/categories/links in memory. Refresh that
    // runtime state after restoring storage so undo/redo updates the page too.
    window.dispatchEvent(new Event('youku:restore-settings'));
    dirty = true; decorate(); updateHistoryButtons(); await saveDraft();
  }

  window.addEventListener('youku:open-settings', () => openOriginalSettings('general'));

  toolbar.addEventListener('click', async event => {
    if (event.target.closest('[data-action=\"global-settings\"]')) { openOriginalSettings('general'); return; }
    const button = event.target.closest('button'); if (!button) return;
    if (button.dataset.add) { addCustom(button.dataset.add); return; }
    if (button.dataset.device) { activeDevice = button.dataset.device; applyDeviceLayout(); return; }
    const action = button.dataset.action;
    if (action === 'library') { openModuleLibrary(); return; }
    if (action === 'clear-selection') { selectedModules.clear(); decorateSelection(); return; }
    if (['align-left','align-top','distribute-x','distribute-y','equal-width','equal-height'].includes(action)) { applySelectionAction(action); return; }
    if (['group','ungroup','batch-duplicate','batch-lock','batch-unlock','batch-delete'].includes(action)) { applyBatchAction(action); return; }
    if (action === 'undo') return restoreHistory(undoStack, redoStack);
    if (action === 'redo') return restoreHistory(redoStack, undoStack);
    if (action === 'publish') {
      if (dirty && !await saveDraft()) return alert('草稿保存失败，暂时不能发布。');
      try { await api('/api/admin/publish', { method: 'POST', body: '{}' }); status.textContent = '已发布 · 访客首页已更新'; alert('发布成功！'); }
      catch (error) { alert(`发布失败：${error.message}`); }
    }
    if (action === 'logout') {
      if (!confirm('确定退出管理模式？')) return;
      if (dirty && !await saveDraft()) return alert('草稿尚未保存，暂时不能退出。');
      await api('/api/admin/logout', { method: 'POST', body: '{}' }); location.href = '/';
    }
    if (action === 'export') {
      const data = snapshot(); const blob = new Blob([data], { type: 'application/json' });
      const objectUrl = URL.createObjectURL(blob);
      const link = document.createElement('a'); link.href = objectUrl;
      link.download = `youku-startpage-${new Date().toISOString().slice(0,10)}.json`;
      link.hidden = true; document.body.append(link); link.click(); link.remove();
      // Some browsers start the download asynchronously; revoke after the
      // navigation/download handoff rather than in the same event task.
      setTimeout(() => URL.revokeObjectURL(objectUrl), 30000);
    }
    if (action === 'import') {
      const input = document.createElement('input'); input.type = 'file'; input.accept = 'application/json,.json';
      input.onchange = async () => {
        const file = input.files?.[0]; if (!file) return;
        let previous = null;
        try {
          if (file.size > 2 * 1024 * 1024) throw new Error('备份文件超过 2 MB，请检查文件是否正确。');
          const parsed = JSON.parse(await file.text());
          if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('备份格式不正确。');
          const allowed = new Set([
            'backgroundBlur','backgroundImage','backgroundSize','categories','colorMode','colorScheme','customColors','density',
            'enabledEngines','favicon','font','footerCenter','footerLeft','footerPinBottom','footerRight','greetings','headerLeft',
            'headerRight','iconOnlyMode','keyboardHintsPosition','leftSettings','linkBehavior','links','locale','openWeatherApiKey',
            'preferredColumns','preferredEngine','quotes','showCategories','showCredits','showKeyboardHints','showQuotes',
            'showSearchBar','showSeconds','socialLinks','tabTitle','tempUnit','theme','timeFormat','userName','weatherLocation',
            'youkuModules','youkuLayouts','youkuPageModules'
          ]);
          const jsonKeys = new Set(['categories','links','customColors','enabledEngines','leftSettings','socialLinks','youkuModules','youkuLayouts','youkuPageModules']);
          const next = {};
          let total = 0, ignored = 0;
          for (const [key, value] of Object.entries(parsed)) {
            if (!allowed.has(key)) { ignored++; continue; }
            if (typeof value !== 'string') throw new Error(`备份项目「${key}」格式不正确。`);
            total += key.length + value.length;
            if (value.length > 1500000 || total > 1800000) throw new Error('备份数据过大，无法安全导入。');
            if (jsonKeys.has(key)) {
              let decoded;
              try { decoded = JSON.parse(value); } catch { throw new Error(`备份项目「${key}」不是有效 JSON。`); }
              if (key === 'categories' && (!Array.isArray(decoded) || decoded.length > 200 || decoded.some(item => !item || typeof item !== 'object' || typeof item.id !== 'string' || !item.id || item.id.length > 100 || typeof item.name !== 'string' || item.name.length > 100 || typeof item.icon !== 'string' || item.icon.length > 160) || new Set(decoded.map(item => item.id)).size !== decoded.length)) throw new Error('分类数据格式不正确（分类 ID 必须唯一）。');
              if (key === 'links' && (!decoded || typeof decoded !== 'object' || Array.isArray(decoded) || Object.keys(decoded).length > 200 || Object.values(decoded).some(items => !Array.isArray(items) || items.length > 500 || items.some(item => !item || typeof item !== 'object' || typeof item.name !== 'string' || item.name.length > 160 || typeof item.url !== 'string' || item.url.length > 2048 || !/^https?:\/\//i.test(item.url.trim()))))) throw new Error('网站链接数据格式不正确：链接地址必须以 HTTP 或 HTTPS 开头。');
              if (key === 'socialLinks' && (!Array.isArray(decoded) || decoded.length > 100 || decoded.some(item => !item || typeof item !== 'object' || typeof item.name !== 'string' || typeof item.url !== 'string' || item.url.length > 2048 || !/^https?:\/\//i.test(item.url.trim())))) throw new Error('社交链接数据格式不正确：链接地址必须以 HTTP 或 HTTPS 开头。');
              if (key === 'youkuModules' && (!Array.isArray(decoded) || decoded.length > 300 || decoded.some(item => !item || typeof item !== 'object' || !TYPES.has(item.type) || typeof item.id !== 'string' || !item.id || item.id.length > 100 || ['title','content','url','alt'].some(field => item[field] !== undefined && typeof item[field] !== 'string') || String(item.title || '').length > 200 || String(item.content || '').length > 500000 || String(item.url || '').length > 2048 || String(item.alt || '').length > 500 || (item.type === 'image' && item.url && !/^https:\/\//i.test(item.url.trim()))) || new Set(decoded.map(item => item.id)).size !== decoded.length)) throw new Error('自定义模块数据格式不正确（模块 ID 必须唯一，图片必须使用 HTTPS）。');
              if (key === 'youkuLayouts' && (!decoded || typeof decoded !== 'object' || Array.isArray(decoded) || Object.keys(decoded).some(device => !['desktop','tablet','mobile'].includes(device) || !decoded[device] || typeof decoded[device] !== 'object' || Array.isArray(decoded[device]) || Object.keys(decoded[device]).length > 1000 || Object.entries(decoded[device]).some(([moduleId, layout]) => !moduleId || moduleId.length > 120 || !layout || typeof layout !== 'object' || Array.isArray(layout) || ['x','y','span','rowSpan'].some(field => layout[field] !== undefined && (!Number.isFinite(Number(layout[field])) || Math.abs(Number(layout[field])) > 10000)) || (layout.groupId !== undefined && (typeof layout.groupId !== 'string' || layout.groupId.length > 100)) || ['hidden','locked'].some(field => layout[field] !== undefined && typeof layout[field] !== 'boolean'))))) throw new Error('模块布局数据格式不正确。');
              if (key === 'youkuPageModules' && (!decoded || typeof decoded !== 'object' || Array.isArray(decoded) || Object.keys(decoded).some(moduleId => !['page:header','page:search','page:content','page:footer'].includes(moduleId) || !decoded[moduleId] || typeof decoded[moduleId] !== 'object' || Array.isArray(decoded[moduleId])))) throw new Error('页面模块数据格式不正确。');
            }
            next[key] = value;
          }
          if (!Object.keys(next).length) throw new Error('文件中没有可识别的 Sip / Youku 设置数据。');
          const summary = `将导入 ${Object.keys(next).length} 项设置${ignored ? `，忽略 ${ignored} 项不支持的数据` : ''}。
现有草稿中的同名设置会被覆盖，其他本地数据保留。

是否继续？`;
          if (!confirm(summary)) return;
          previous = snapshot(); capture(); applying = true;
          for (const key of Object.keys(next)) localStorage.setItem(key, next[key]);
          applying = false;
          window.dispatchEvent(new Event('youku:restore-settings'));
          decorate(); queueSave();
        } catch (error) {
          applying = false;
          if (previous !== null) {
            try {
              const rollback = JSON.parse(previous); applying = true;
              for (let index = localStorage.length - 1; index >= 0; index--) {
                const key = localStorage.key(index);
                if (!Object.prototype.hasOwnProperty.call(rollback, key)) localStorage.removeItem(key);
              }
              for (const [key, value] of Object.entries(rollback)) localStorage.setItem(key, value);
            } catch { /* retain the original state as far as the browser permits */ }
            finally { applying = false; }
          }
          alert(`导入失败：${error.message}`);
        }
      };
      input.click();
    }
  });

  document.addEventListener('keydown', event => {
    if (event.key === 'Escape') {
      const opened = $$('.youku-editor-modal.open');
      if (opened.length) { opened.at(-1).classList.remove('open'); event.preventDefault(); return; }
    }
    const editingField = event.target.matches('input,textarea,select,[contenteditable="true"]');
    if (editingField && !(event.ctrlKey || event.metaKey)) return;
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') { event.preventDefault(); restoreHistory(event.shiftKey ? redoStack : undoStack, event.shiftKey ? undoStack : redoStack); }
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'y') { event.preventDefault(); restoreHistory(redoStack, undoStack); }
  });
  document.addEventListener('input', event => { if (event.target.closest('#settings-overlay')) queueSave(); });
  document.addEventListener('change', event => { if (event.target.closest('#settings-overlay')) queueSave(); });
  let observedCount = 0;
  const observer = new MutationObserver(() => {
    const grid = $('#links-grid'); if (!grid) return;
    const count = grid.querySelectorAll('.link-group').length;
    if (count !== observedCount) { observedCount = count; decorateCategories(); renderCustom(); applyDeviceLayout(); }
  });
  const grid = $('#links-grid'); if (grid) { observedCount = grid.querySelectorAll('.link-group').length; observer.observe(grid, { childList: true }); }
  const settingsFab = $('#settings-fab'), settingsBtn = $('#settings-btn');
  [settingsFab, settingsBtn].forEach(button => { if (button) button.style.display = 'none'; });
  decorate(); status.textContent = '草稿已载入';
  window.addEventListener('beforeunload', event => { if (dirty) { event.preventDefault(); event.returnValue = ''; } });
})();
