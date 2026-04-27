'use strict';

// ── 全局状态 ──────────────────────────────────────────────────────────────────
const state = {
  runId:           null,
  content:         null,   // { version_a, version_b, version_c }
  selectedVersion: 'version_a',
  pngs:            [],
  extractedText:   '',
  extractedInfo:   null,
  generating:      false,
  rendering:       false,
};

const VERSION_LABELS = {
  version_a: { label: '焦虑型', color: '#E05252' },
  version_b: { label: '实用型', color: '#4A90D9' },
  version_c: { label: '故事型', color: '#5CB85C' },
};

function getNumByIndex(index) {
  return ['①', '②', '③', '④', '⑤', '⑥'][index] || String(index + 1);
}

function ensureNums() {
  if (!state.content) return;
  Object.values(state.content).forEach(version => {
    (version.pages || []).forEach(page => {
      page.items = (page.items || []).map((item, idx) => ({
        ...item,
        num: item.num || getNumByIndex(idx),
      }));
    });
  });
}

// ── 工具函数 ──────────────────────────────────────────────────────────────────
const $  = id  => document.getElementById(id);
const el = (tag, cls, html) => {
  const e = document.createElement(tag);
  if (cls)  e.className   = cls;
  if (html) e.innerHTML   = html;
  return e;
};

function showProgress(msg) {
  $('progressBar').style.display = 'block';
  $('progressMsg').style.display = 'block';
  $('progressMsg').textContent   = msg;
}
function hideProgress() {
  $('progressBar').style.display = 'none';
  $('progressMsg').style.display = 'none';
}

// SSE helper — parses SSE stream and calls onEvent(event, data)
function listenSSE(url, body, onEvent) {
  return fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  }).then(res => {
    const reader  = res.body.getReader();
    const decoder = new TextDecoder();
    let buf = '';

    function read() {
      return reader.read().then(({ done, value }) => {
        if (done) return;
        buf += decoder.decode(value, { stream: true });
        const chunks = buf.split('\n\n');
        buf = chunks.pop();
        for (const chunk of chunks) {
          const lines  = chunk.split('\n');
          let event = 'message', data = '';
          for (const line of lines) {
            if (line.startsWith('event: ')) event = line.slice(7).trim();
            if (line.startsWith('data: '))  data  = line.slice(6).trim();
          }
          try { onEvent(event, JSON.parse(data)); } catch {}
        }
        return read();
      });
    }
    return read();
  });
}

// ── 历史侧栏 ──────────────────────────────────────────────────────────────────
async function loadRunList() {
  const res  = await fetch('/api/runs');
  const runs = await res.json();
  const list = $('runList');
  list.innerHTML = '';

  if (!runs.length) {
    list.innerHTML = '<div class="sidebar-empty">暂无记录</div>';
    return;
  }
  for (const run of runs) {
    const item = el('div', 'run-item' + (run.id === state.runId ? ' active' : ''));
    item.dataset.id = run.id;

    if (run.thumb) {
      const img = el('img', 'run-thumb');
      img.src = `/img/${run.id}/${run.thumb}`;
      img.alt = '';
      item.appendChild(img);
    } else {
      item.appendChild(el('div', 'run-thumb-placeholder'));
    }

    const info  = el('div', 'run-info');
    const title = el('div', 'run-title', escapeHtml(run.title.slice(0, 18)));
    const meta  = el('div', 'run-meta', `${run.id.slice(0, 10)} · ${run.pngCount}张图`);
    info.appendChild(title);
    info.appendChild(meta);
    item.appendChild(info);

    item.addEventListener('click', () => loadRun(run.id));
    list.appendChild(item);
  }
}

async function loadRun(runId) {
  const res  = await fetch(`/api/run/${runId}`);
  if (!res.ok) return;
  const data = await res.json();

  state.runId   = runId;
  state.content = data.content;
  state.pngs    = data.pngs;
  state.selectedVersion = Object.keys(data.content)[0] || 'version_a';

  renderEditor();
  if (state.pngs.length) renderGallery();

  // Highlight active in sidebar
  document.querySelectorAll('.run-item').forEach(el => el.classList.remove('active'));
  const activeEl = document.querySelector(`.run-item[data-id="${runId}"]`);
  if (activeEl) activeEl.classList.add('active');
}

// ── 直接编辑（不走 AI）────────────────────────────────────────────────────────
function handleManual() {
  const today = new Date().toISOString().slice(0, 10);
  const ts    = Date.now().toString().slice(-6);
  state.runId           = `${today}-web-${ts}`;
  state.selectedVersion = 'version_a';
  state.pngs            = [];
  state.content = {
    version_a: {
      style: '自定义',
      cover_subtitle: '',
      cover_title: '',
      cover_helper: '',
      pages: [
        {
          category_title: '',
          layout: 'tips',
          items: [
            { num: '①', subtitle: '', body: '' },
            { num: '②', subtitle: '', body: '' },
            { num: '③', subtitle: '', body: '' },
          ],
        },
        {
          category_title: '',
          layout: 'tips',
          items: [
            { num: '①', subtitle: '', body: '' },
            { num: '②', subtitle: '', body: '' },
            { num: '③', subtitle: '', body: '' },
          ],
        },
      ],
    },
  };
  $('sectionGallery').style.display = 'none';
  renderEditor();
  $('sectionEditor').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

// ── 生成内容 ──────────────────────────────────────────────────────────────────
function getActiveInput() {
  const mode = document.querySelector('.tab.active')?.dataset.mode || 'prompt';
  let input = '';
  if (mode === 'prompt') input = $('inputPrompt').value.trim();
  if (mode === 'text')   input = $('inputText').value.trim();
  if (mode === 'url')    input = $('inputUrl').value.trim();
  return { mode, input };
}

async function handleGenerate() {
  const { mode, input } = getActiveInput();
  if (!input) {
    alert(mode === 'url' ? '请粘贴链接' : '请输入内容');
    return;
  }

  state.generating = true;
  $('btnGenerate').disabled = true;
  $('btnGenerate').innerHTML = '<span class="spinning">⚙️</span> 生成中...';
  showProgress(mode === 'url' ? '正在抓取页面...' : 'AI 正在生成内容...');
  $('sectionSource').style.display  = 'none';
  $('sectionEditor').style.display  = 'none';
  $('sectionGallery').style.display = 'none';

  try {
    const endpoint = mode === 'url' ? '/api/extract' : '/api/generate';
    await listenSSE(endpoint, { mode, input }, (event, data) => {
      if (event === 'progress') showProgress(data.msg);
      if (event === 'done' && mode === 'url') {
        state.runId = data.runId;
        state.extractedText = data.extractedText || '';
        state.extractedInfo = data;
        renderSourcePreview();
        loadRunList();
      }
      if (event === 'done') {
        if (mode === 'url') return;
        state.runId           = data.runId;
        state.content         = data.content;
        state.pngs            = [];
        state.selectedVersion = Object.keys(data.content)[0] || 'version_a';
        ensureNums();
        renderEditor();
        loadRunList();
      }
      if (event === 'error') {
        alert('生成失败：' + data.message);
      }
    });
  } catch (e) {
    alert('网络错误，请重试');
  } finally {
    state.generating = false;
    $('btnGenerate').disabled = false;
    $('btnGenerate').innerHTML = '<span class="btn-icon-left">✨</span> 生成内容';
    hideProgress();
  }
}

function renderSourcePreview() {
  const info = state.extractedInfo;
  if (!info) return;
  const box = $('sourcePreview');
  const warnCls = info.degraded ? 'warn' : 'ok';
  const statusText = info.degraded
    ? `抓取不完整：${info.reason}`
    : '已抓取到正文素材，请确认无误后再生成。';
  const debugImg = info.debugImage
    ? `<img class="source-image" src="/api/debug-image/${state.runId}/${info.debugImage}" alt="">`
    : '';
  box.innerHTML = `
    <div class="source-status ${warnCls}">${escapeHtml(statusText)}</div>
    <div class="source-meta">平台：${escapeHtml(info.platform || '-')} · Run：${escapeHtml(state.runId || '-')}</div>
    <div class="source-text">${escapeHtml(info.previewText || info.extractedText || '')}</div>
    ${debugImg}
  `;
  $('btnGenerateFromSource').disabled = !!info.degraded;
  $('sectionSource').style.display = 'block';
  $('sectionSource').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

async function handleGenerateFromSource() {
  if (!state.extractedText || !state.runId) return;
  state.generating = true;
  $('btnGenerateFromSource').disabled = true;
  $('btnGenerateFromSource').innerHTML = '<span class="spinning">⚙️</span> 生成中...';
  showProgress('AI 正在基于抓取素材生成内容...');
  $('sectionEditor').style.display = 'none';
  $('sectionGallery').style.display = 'none';
  try {
    await listenSSE('/api/generate', { mode: 'text', input: state.extractedText, runId: state.runId }, (event, data) => {
      if (event === 'progress') showProgress(data.msg);
      if (event === 'done') {
        state.content = data.content;
        state.pngs = [];
        state.selectedVersion = Object.keys(data.content)[0] || 'version_a';
        ensureNums();
        renderEditor();
        loadRunList();
      }
      if (event === 'error') alert('生成失败：' + data.message);
    });
  } catch (e) {
    alert('网络错误，请重试');
  } finally {
    state.generating = false;
    $('btnGenerateFromSource').disabled = !!(state.extractedInfo && state.extractedInfo.degraded);
    $('btnGenerateFromSource').innerHTML = '✨ 基于该素材生成';
    hideProgress();
  }
}

function handleUseManualFromSource() {
  handleManual();
  const current = state.content && state.content.version_a && state.content.version_a.pages && state.content.version_a.pages[0];
  if (current) {
    current.category_title = '基于抓取素材整理';
    current.items[0].body = state.extractedText || '';
  }
}

// ── 渲染图片 ──────────────────────────────────────────────────────────────────
async function handleRender() {
  if (!state.runId || !state.content) return;

  state.rendering = true;
  $('btnRender').disabled = true;
  $('btnRender').innerHTML = '<span class="spinning">⚙️</span> 截图中...';
  showProgress('正在生成图片（约20秒）...');

  // Collect current editor values into state.content
  collectEditorValues();
  ensureNums();

  try {
    await listenSSE('/api/render', {
      runId:      state.runId,
      content:    state.content,
      versionKey: state.selectedVersion,
    }, (event, data) => {
      if (event === 'progress') showProgress(data.msg);
      if (event === 'done') {
        state.pngs = data.pngs;
        renderGallery();
        loadRunList();
      }
      if (event === 'error') {
        alert('渲染失败：' + data.message);
      }
    });
  } catch (e) {
    alert('网络错误，请重试');
  } finally {
    state.rendering = false;
    $('btnRender').disabled = false;
    $('btnRender').innerHTML = '<span class="btn-icon-left">🖼</span> 生成图片';
    hideProgress();
  }
}

// ── 编辑器 ────────────────────────────────────────────────────────────────────
function renderEditor() {
  $('sectionEditor').style.display  = 'block';
  $('sectionGallery').style.display = 'none';

  // Version tabs
  const tabsEl = $('versionTabs');
  tabsEl.innerHTML = '';
  for (const [vkey, meta] of Object.entries(VERSION_LABELS)) {
    if (!state.content[vkey]) continue;
    const btn = el('button', 'vtab' + (vkey === state.selectedVersion ? ' active' : ''));
    btn.textContent  = meta.label;
    btn.dataset.vkey = vkey;
    btn.style.setProperty('--vtab-color', meta.color);
    btn.addEventListener('click', () => {
      collectEditorValues();
      state.selectedVersion = vkey;
      renderEditor();
    });
    tabsEl.appendChild(btn);
  }

  renderVersionEditor(state.content[state.selectedVersion], state.selectedVersion);
}

function renderVersionEditor(v, vkey) {
  const body = $('editorBody');
  body.innerHTML = '';
  if (!v) return;

  const wrap = el('div', 'editor-version');

  // ── 封面 ──────────────────────────────────────────────
  const coverSection = buildSection('封面', [
    buildField('副标题', v.cover_subtitle || '', `${vkey}.cover_subtitle`, ''),
    buildField('主标题', v.cover_title    || '', `${vkey}.cover_title`,    'big'),
    buildField('辅助文', v.cover_helper   || '', `${vkey}.cover_helper`,   ''),
  ]);
  wrap.appendChild(coverSection);

  // ── 内容页 ────────────────────────────────────────────
  (v.pages || []).forEach((page, pidx) => {
    const pageSection = buildPageSection(page, vkey, pidx);
    wrap.appendChild(pageSection);
  });

  // ── 添加页面按钮 ──────────────────────────────────────
  const addPageBtn = el('button', 'btn-add-item', '＋ 添加内容页');
  addPageBtn.style.margin = '0 0 4px 0';
  addPageBtn.addEventListener('click', () => {
    collectEditorValues();
    state.content[state.selectedVersion].pages.push({
      category_title: '新内容页',
      layout: 'tips',
      items: [{ num: '①', subtitle: '', body: '' }],
    });
    renderEditor();
  });
  wrap.appendChild(addPageBtn);

  body.appendChild(wrap);
}

function buildSection(title, fields) {
  const section = el('div', 'editor-section');
  const header  = el('div', 'editor-section-title', title);
  const body    = el('div', 'editor-section-body');
  fields.forEach(f => body.appendChild(f));
  section.appendChild(header);
  section.appendChild(body);
  return section;
}

function buildField(label, value, dataKey, extraCls) {
  const row   = el('div', 'field-row');
  const lbl   = el('div', 'field-label', label);
  const input = el('input', `field-input ${extraCls}`);
  input.value      = value;
  input.dataset.key = dataKey;
  row.appendChild(lbl);
  row.appendChild(input);
  return row;
}

function buildPageSection(page, vkey, pidx) {
  const section = el('div', 'editor-section');
  const header  = el('div', 'editor-section-title');
  header.innerHTML = `第 ${pidx + 1} 页`;

  // 删除本页按钮
  const delPageBtn = el('button', 'btn-ghost');
  delPageBtn.textContent = '✕ 删除此页';
  delPageBtn.style.marginLeft = 'auto';
  delPageBtn.addEventListener('click', () => {
    collectEditorValues();
    state.content[vkey].pages.splice(pidx, 1);
    renderEditor();
  });
  header.appendChild(delPageBtn);
  section.appendChild(header);

  const body = el('div', 'editor-section-body');

  // 章节标题
  const catRow = el('div', 'field-row');
  catRow.appendChild(el('div', 'field-label', '章节标题'));
  const catInput = el('input', 'field-input');
  catInput.value        = page.category_title || '';
  catInput.dataset.key  = `${vkey}.pages.${pidx}.category_title`;
  catRow.appendChild(catInput);
  body.appendChild(catRow);

  // 布局选择
  const layoutRow = el('div', 'layout-row');
  layoutRow.appendChild(el('div', 'layout-label', '布局'));
  const sel = el('select', 'layout-select');
  [['tips', '左侧竖条 (tips)'], ['default', '数字圆圈 (default)']].forEach(([val, txt]) => {
    const opt = document.createElement('option');
    opt.value = val; opt.textContent = txt;
    if (page.layout === val) opt.selected = true;
    sel.appendChild(opt);
  });
  sel.dataset.key = `${vkey}.pages.${pidx}.layout`;
  layoutRow.appendChild(sel);
  body.appendChild(layoutRow);

  // 条目列表
  const itemsList = el('div', 'items-list');
  (page.items || []).forEach((item, iidx) => {
    itemsList.appendChild(buildItemCard(item, vkey, pidx, iidx));
  });
  body.appendChild(itemsList);

  // 添加条目
  const addBtn = el('button', 'btn-add-item', '＋ 添加条目');
  addBtn.addEventListener('click', () => {
    collectEditorValues();
    const nextIdx = state.content[vkey].pages[pidx].items.length;
    state.content[vkey].pages[pidx].items.push({ num: getNumByIndex(nextIdx), subtitle: '', body: '' });
    renderEditor();
  });
  body.appendChild(addBtn);

  section.appendChild(body);
  return section;
}

function buildItemCard(item, vkey, pidx, iidx) {
  const card = el('div', 'item-card');
  card.appendChild(el('div', 'item-num', `${item.num || getNumByIndex(iidx)} · 条目 ${iidx + 1}`));

  const subInput = el('input', 'item-subtitle-input');
  subInput.value        = item.subtitle || '';
  subInput.placeholder  = '副标题（8-15字）';
  subInput.dataset.key  = `${vkey}.pages.${pidx}.items.${iidx}.subtitle`;
  card.appendChild(subInput);

  const bodyInput = el('textarea', 'item-body-input');
  bodyInput.value       = item.body || '';
  bodyInput.placeholder = '正文（30-50字，简洁有力）';
  bodyInput.dataset.key = `${vkey}.pages.${pidx}.items.${iidx}.body`;
  card.appendChild(bodyInput);

  // 删除条目
  const del = el('button', 'item-del', '×');
  del.title = '删除此条目';
  del.addEventListener('click', () => {
    collectEditorValues();
    state.content[vkey].pages[pidx].items.splice(iidx, 1);
    state.content[vkey].pages[pidx].items.forEach((it, idx) => { it.num = getNumByIndex(idx); });
    renderEditor();
  });
  card.appendChild(del);
  return card;
}

// 将当前 DOM 值收集回 state.content
function collectEditorValues() {
  if (!state.content) return;
  document.querySelectorAll('[data-key]').forEach(input => {
    const keys = input.dataset.key.split('.');
    let obj = state.content;
    for (let i = 0; i < keys.length - 1; i++) {
      const k = isNaN(keys[i]) ? keys[i] : parseInt(keys[i]);
      if (obj[k] === undefined) return;
      obj = obj[k];
    }
    const lastKey = isNaN(keys.at(-1)) ? keys.at(-1) : parseInt(keys.at(-1));
    obj[lastKey] = (input.tagName === 'SELECT') ? input.value : input.value;
  });
  ensureNums();
}

// ── 图片画廊 ──────────────────────────────────────────────────────────────────
function renderGallery() {
  $('sectionGallery').style.display = 'block';
  const gallery = $('gallery');
  gallery.innerHTML = '';

  for (const png of state.pngs) {
    const item = el('div', 'gallery-item');
    const img  = el('img', 'gallery-img');
    img.src = `/img/${state.runId}/${png}`;
    img.alt = png;
    img.loading = 'lazy';
    item.appendChild(img);
    item.appendChild(el('div', 'gallery-name', png.replace('.png', '')));
    item.addEventListener('click', () => openModal(state.runId, png));
    gallery.appendChild(item);
  }

  $('sectionGallery').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

// ── 图片弹窗 ──────────────────────────────────────────────────────────────────
function openModal(runId, png) {
  const url = `/img/${runId}/${png}`;
  $('modalImg').src          = url;
  $('modalDownload').href     = url;
  $('modalDownload').download = png;
  $('imgModal').style.display = 'flex';
}
function closeModal() { $('imgModal').style.display = 'none'; }

// ── 全部下载 ──────────────────────────────────────────────────────────────────
// 用 fetch→blob 方式逐个下载，避免浏览器弹窗拦截多个同步 click
async function downloadAll() {
  const btn = $('btnDownloadAll');
  btn.textContent = '⏳ 下载中...';
  btn.disabled = true;
  try {
    for (const png of state.pngs) {
      const url  = `/img/${state.runId}/${png}`;
      const blob = await fetch(url).then(r => r.blob());
      const burl = URL.createObjectURL(blob);
      const a    = document.createElement('a');
      a.href     = burl;
      a.download = png;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(burl);
      await new Promise(r => setTimeout(r, 300)); // 每张间隔 300ms，防拦截
    }
  } finally {
    btn.textContent = '📥 全部下载';
    btn.disabled = false;
  }
}

// ── 工具 ──────────────────────────────────────────────────────────────────────
function escapeHtml(s) {
  return String(s || '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
}

// ── 检查 API 状态 ─────────────────────────────────────────────────────────────
async function checkEnv() {
  try {
    const res  = await fetch('/api/env');
    const data = await res.json();
    const el   = $('apiStatus');
    if (data.hasMinimax || data.hasOpenAI) {
      const key = data.hasMinimax ? 'MiniMax' : 'OpenAI';
      el.innerHTML = `<span class="ok">● AI已连接 (${key})</span>`;
    } else {
      el.innerHTML = `<span class="warn">● 未配置 API Key，将使用内置模板</span>`;
    }
  } catch {}
}

// ── 初始化事件绑定 ────────────────────────────────────────────────────────────
function init() {
  checkEnv();
  loadRunList();

  // 输入模式切换
  document.querySelectorAll('#inputTabs .tab').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('#inputTabs .tab').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      document.querySelectorAll('.input-pane').forEach(p => p.classList.remove('active'));
      $(`pane-${btn.dataset.mode}`).classList.add('active');
    });
  });

  $('btnGenerate').addEventListener('click', handleGenerate);
  $('btnRegenerate').addEventListener('click', handleGenerate);
  $('btnManual').addEventListener('click', handleManual);
  $('btnGenerateFromSource').addEventListener('click', handleGenerateFromSource);
  $('btnUseManualFromSource').addEventListener('click', handleUseManualFromSource);
  $('btnRender').addEventListener('click', handleRender);
  $('btnDownloadAll').addEventListener('click', downloadAll);
  $('btnNewRun').addEventListener('click', () => {
    state.runId   = null;
    state.content = null;
    state.pngs    = [];
    state.extractedText = '';
    state.extractedInfo = null;
    $('sectionSource').style.display  = 'none';
    $('sectionEditor').style.display  = 'none';
    $('sectionGallery').style.display = 'none';
    $('inputPrompt').value = '';
    document.querySelectorAll('.run-item').forEach(e => e.classList.remove('active'));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });

  $('modalOverlay').addEventListener('click', closeModal);
  $('modalClose').addEventListener('click', closeModal);
  document.addEventListener('keydown', e => { if (e.key === 'Escape') closeModal(); });
}

document.addEventListener('DOMContentLoaded', init);
