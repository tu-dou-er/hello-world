/* Published custom modules and responsive module layout. */
(() => {
  'use strict';
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const read = key => { try { return JSON.parse(localStorage.getItem(key) || '{}') || {}; } catch { return {}; } };
  const modules = read('youkuModules'), layouts = read('youkuLayouts');
  const pageModules = read('youkuPageModules');
  const pageDevice = matchMedia('(max-width:560px)').matches ? 'mobile' : matchMedia('(max-width:900px)').matches ? 'tablet' : 'desktop';
  const pageOrder = ['page:header', 'page:search', 'page:content', 'page:footer'];
  const pageSelectors = { 'page:header': '.header', 'page:search': '.search-row', 'page:content': '#links-grid', 'page:footer': '.footer' };
  pageOrder.forEach((moduleId, index) => {
    const element = document.querySelector(pageSelectors[moduleId]);
    if (element) element.style.order = String(Math.max(1, Math.min(999, Number(pageModules[moduleId]?.order) || (index + 1) * 10)));
  });
  const keyboardHints = document.querySelector('.keyboard-hints'); if (keyboardHints) keyboardHints.style.order = '1000';
  for (const [moduleId, config] of Object.entries(pageModules)) {
    const selector = moduleId === 'page:header' ? '.header' : moduleId === 'page:search' ? '.search-row' : moduleId === 'page:content' ? '#links-grid' : moduleId === 'page:footer' ? '.footer' : '';
    const element = selector && document.querySelector(selector);
    if (element) {
      element.hidden = !!config.hidden;
      const style = config.appearance || {};
      if (/^#[0-9a-f]{6}$/i.test(style.background || '')) element.style.backgroundColor = style.background;
      if (Number.isFinite(Number(style.radius))) element.style.borderRadius = `${Math.max(0,Math.min(60,Number(style.radius)))}px`;
      if (Number.isFinite(Number(style.padding))) element.style.padding = `${Math.max(0,Math.min(80,Number(style.padding)))}px`;
      if (Number.isFinite(Number(style.opacity))) element.style.opacity = String(Math.max(0.1,Math.min(1,Number(style.opacity))));
      if (Number.isFinite(Number(style.borderWidth))) element.style.borderWidth = `${Math.max(0,Math.min(8,Number(style.borderWidth)))}px`;
      if (/^#[0-9a-f]{6}$/i.test(style.borderColor || '')) element.style.borderColor = style.borderColor;
      if (Number.isFinite(Number(style.minHeight))) element.style.minHeight = `${Math.max(0,Math.min(600,Number(style.minHeight)))}px`;
      element.style.boxShadow = ({none:'none',soft:'0 4px 18px rgba(0,0,0,.12)',medium:'0 8px 28px rgba(0,0,0,.2)',strong:'0 14px 40px rgba(0,0,0,.32)'})[style.shadow] || '';
      const responsive = style.devices?.[pageDevice] || {};
      const width = responsive.width ?? style.width;
      const align = responsive.align ?? style.align;
      if (Number.isFinite(Number(width))) element.style.width = `${Math.max(50,Math.min(100,Number(width)))}%`;
      if (['left','center','right'].includes(align)) element.style.marginLeft = align === 'left' ? '0' : 'auto';
      if (['left','center','right'].includes(align)) element.style.marginRight = align === 'right' ? '0' : 'auto';
    }
  }
  const grid = document.querySelector('#links-grid'); if (!grid) return;
  const getDevice = () => matchMedia('(max-width:560px)').matches ? 'mobile' : matchMedia('(max-width:900px)').matches ? 'tablet' : 'desktop';
  const applyLayout = () => {
    const device = getDevice(), current = layouts[device] || layouts.desktop || {};
    const hasLayout = Object.keys(current).length > 0;
    grid.classList.toggle('youku-published-layout', hasLayout);
    if (hasLayout) grid.style.setProperty('--youku-published-columns', device === 'desktop' ? 12 : device === 'tablet' ? 8 : 4);
    grid.querySelectorAll('.link-group').forEach(element => {
      const config = current[`category:${element.dataset.category}`] || {};
      const cols = device === 'desktop' ? 12 : device === 'tablet' ? 8 : 4;
      const span=Math.max(1,Math.min(cols,Number(config.span)||(device==='mobile'?cols:Math.ceil(cols/2))));
      element.style.gridColumn = Number.isInteger(config.x) ? `${Math.max(0,Math.min(cols-span,config.x))+1} / span ${span}` : `span ${span}`;
      const rowSpan = Math.max(1,Math.min(24,Number(config.rowSpan)||Math.ceil((element.scrollHeight+18)/126)));
      element.style.gridRow = Number.isInteger(config.y) ? `${Math.max(0,config.y)+1} / span ${rowSpan}` : `auto / span ${rowSpan}`;
      element.hidden = !!config.hidden; element.style.order = config.order === undefined ? '' : String(config.order);
    });
    grid.querySelectorAll('.youku-custom-module').forEach(element => {
      const config = current[element.dataset.moduleId] || {};
      const cols = device === 'desktop' ? 12 : device === 'tablet' ? 8 : 4;
      const span=Math.max(1,Math.min(cols,Number(config.span)||Math.min(4,cols)));
      element.style.gridColumn = Number.isInteger(config.x) ? `${Math.max(0,Math.min(cols-span,config.x))+1} / span ${span}` : `span ${span}`;
      const rowSpan = Math.max(1,Math.min(24,Number(config.rowSpan)||Math.ceil((element.scrollHeight+18)/126)));
      element.style.gridRow = Number.isInteger(config.y) ? `${Math.max(0,config.y)+1} / span ${rowSpan}` : `auto / span ${rowSpan}`;
      element.hidden = !!config.hidden; element.style.order = config.order === undefined ? '' : String(config.order);
    });
  };
  if (Array.isArray(modules)) modules.forEach(module => {
    if (!module || module.hidden) return;
    let content = '';
    if (module.type === 'text') content = `<div class="custom-text">${esc(module.content).replace(/\n/g, '<br>')}</div>`;
    if (module.type === 'image' && /^https:\/\//i.test(module.url || '')) content = `<img src="${esc(module.url)}" alt="${esc(module.alt || '')}" loading="lazy">`;
    if (module.type === 'html') content = `<iframe sandbox="allow-scripts allow-forms" referrerpolicy="no-referrer" title="自定义 HTML" srcdoc="${esc(module.content || '')}"></iframe>`;
    if (module.type === 'divider') content = '<hr>';
    if (module.type === 'spacer') content = '<div class="custom-spacer"></div>';
    if (!content && !['spacer','divider'].includes(module.type)) return;
    const card = document.createElement('article'); card.className = 'youku-custom-module'; card.dataset.moduleId = module.id;
    card.innerHTML = `${module.title ? `<h3 class="custom-module-title">${esc(module.title)}</h3>` : ''}<div class="youku-module-content">${content}</div>`;
    const appearance = module.appearance || {};
    if (/^#[0-9a-f]{6}$/i.test(appearance.background || '')) card.style.backgroundColor = appearance.background;
    if (/^#[0-9a-f]{6}$/i.test(appearance.color || '')) card.style.color = appearance.color;
    if (Number.isFinite(Number(appearance.radius))) card.style.borderRadius = `${Math.max(0,Math.min(60,Number(appearance.radius)))}px`;
    if (Number.isFinite(Number(appearance.padding))) card.style.padding = `${Math.max(0,Math.min(80,Number(appearance.padding)))}px`;
    if (Number.isFinite(Number(appearance.opacity))) card.querySelector('.youku-module-content').style.opacity = String(Math.max(0,Math.min(1,Number(appearance.opacity))));
    if (Number.isFinite(Number(appearance.fontSize))) card.style.fontSize = `${Math.max(8,Math.min(48,Number(appearance.fontSize)))}px`;
    if (['left','center','right'].includes(appearance.align)) card.style.textAlign = appearance.align;
    grid.append(card);
  });
  applyLayout();
  let resizeTimer = 0;
  addEventListener('resize', () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(applyLayout, 100); }, { passive: true });
})();
