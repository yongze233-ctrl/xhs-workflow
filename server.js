'use strict';

// 加载 .env 环境变量
const fs0 = require('fs'), path0 = require('path');
const envFile = path0.join(__dirname, '.env');
if (fs0.existsSync(envFile)) {
  fs0.readFileSync(envFile, 'utf8').split('\n').forEach(line => {
    const [k, ...v] = line.split('=');
    if (k && k.trim() && !process.env[k.trim()]) {
      process.env[k.trim()] = v.join('=').trim();
    }
  });
}

const express  = require('express');
const path     = require('path');
const fs       = require('fs');
const { execFileSync } = require('child_process');

const step1 = require('./step1_scraper');
const step2 = require('./step2_rewriter');
const step3 = require('./step3_html_renderer');

const app      = express();
const PORT     = process.env.PORT || 3000;
const RUNS_DIR = path.join(__dirname, 'runs');

app.use(express.json({ limit: '4mb' }));
app.use(express.static(path.join(__dirname, 'public')));

// ── 图片文件 ─────────────────────────────────────────────────────────────────
app.get('/img/:runId/:file', (req, res) => {
  const fp = path.join(RUNS_DIR, req.params.runId, 'png', req.params.file);
  if (!fs.existsSync(fp)) return res.status(404).send('Not found');
  res.sendFile(fp);
});

// ── 历史 run 列表 ─────────────────────────────────────────────────────────────
app.get('/api/runs', (req, res) => {
  try {
    const dirs = fs.readdirSync(RUNS_DIR)
      .filter(d => { try { return fs.statSync(path.join(RUNS_DIR, d)).isDirectory(); } catch { return false; } })
      .sort().reverse().slice(0, 40);

    const runs = dirs.map(id => {
      const pngDir = path.join(RUNS_DIR, id, 'png');
      const pngs   = fs.existsSync(pngDir)
        ? fs.readdirSync(pngDir).filter(f => f.endsWith('.png') && !/^\d{2}-/.test(f)).sort()
        : [];
      const jsonFile = path.join(RUNS_DIR, id, 'rewritten.json');
      let title = id;
      try {
        const c = JSON.parse(fs.readFileSync(jsonFile, 'utf8'));
        const va = c.version_a || c[Object.keys(c)[0]];
        if (va && va.cover_title) title = va.cover_title;
      } catch {}
      return { id, title, pngCount: pngs.length, thumb: pngs[0] || null };
    });
    res.json(runs);
  } catch (e) { res.json([]); }
});

// ── 单个 run 详情 ─────────────────────────────────────────────────────────────
app.get('/api/run/:id', (req, res) => {
  const runDir  = path.join(RUNS_DIR, req.params.id);
  const jsonFile = path.join(runDir, 'rewritten.json');
  if (!fs.existsSync(jsonFile)) return res.status(404).json({ error: 'Not found' });

  const content = JSON.parse(fs.readFileSync(jsonFile, 'utf8'));
  const pngDir  = path.join(runDir, 'png');
    const pngs    = fs.existsSync(pngDir)
    ? fs.readdirSync(pngDir).filter(f => f.endsWith('.png') && !/^\d{2}-/.test(f)).sort()
    : [];
  res.json({ content, pngs });
});

app.get('/api/debug-image/:runId/:file', (req, res) => {
  const fp = path.join(RUNS_DIR, req.params.runId, req.params.file);
  if (!fs.existsSync(fp)) return res.status(404).send('Not found');
  res.sendFile(fp);
});

// ── 工具：清理 emoji ──────────────────────────────────────────────────────────
function stripEmoji(text) {
  if (!text) return text;
  return text.replace(/(\p{Emoji_Presentation}|\p{Extended_Pictographic})/gu, '').trim();
}

function getNumByIndex(index) {
  return ['①', '②', '③', '④', '⑤', '⑥'][index] || String(index + 1);
}

function ensureItemNums(content) {
  for (const v of Object.values(content || {})) {
    if (!v || !Array.isArray(v.pages)) continue;
    v.pages.forEach(page => {
      page.items = (page.items || []).map((item, idx) => ({
        ...item,
        num: item.num || getNumByIndex(idx),
      }));
    });
  }
  return content;
}

// ── 工具：规范化内容（AI原始输出 → tips 布局格式）─────────────────────────────
function normalizeContent(content) {
  const STYLE_NAMES = { version_a: '焦虑型', version_b: '实用型', version_c: '故事型' };
  for (const vkey of Object.keys(content)) {
    const v = content[vkey];
    if (!v || typeof v !== 'object') continue;
    if (!v.style) v.style = STYLE_NAMES[vkey] || vkey;
    v.cover_subtitle = stripEmoji(v.cover_subtitle || '');
    v.pages = (v.pages || []).map(p => ({
      ...p,
      category_title: stripEmoji(p.category_title || ''),
      layout: p.layout || 'tips',
      items: (p.items || []).map(item => ({
        num:      item.num      || '',
        subtitle: item.subtitle || '',
        body:     item.body     || '',
      })),
    }));
  }
  return ensureItemNums(content);
}

// ── 生成内容（step1 可选 + step2）────────────────────────────────────────────
// 使用 SSE 流式推送进度
app.post('/api/extract', async (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders();

  const send = (event, data) =>
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);

  const { input } = req.body;
  if (!input || !input.trim()) {
    send('error', { message: '请提供 URL' });
    return res.end();
  }

  const today = new Date().toISOString().slice(0, 10);
  const runId = `${today}-web-${Date.now().toString().slice(-6)}`;
  const runDir = path.join(RUNS_DIR, runId);
  fs.mkdirSync(runDir, { recursive: true });

  try {
    send('progress', { step: 'scrape', msg: '正在抓取页面内容...' });
    const extracted = await step1.runDetailed(input.trim(), runDir);
    send('done', {
      runId,
      extractedText: extracted.inputText,
      previewText: extracted.previewText,
      degraded: extracted.degraded,
      reason: extracted.blocked
        ? '页面当前需要登录后才能读取正文；如果浏览器已弹出，请先完成登录后再重试。'
        : extracted.reason,
      debugImage: 'debug_scrape.png',
      platform: extracted.platform,
    });
  } catch (e) {
    console.error('[Server] 抓取失败:', e.message);
    send('error', { message: e.message || '抓取失败，请重试' });
  }
  res.end();
});

app.post('/api/generate', async (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders();

  const send = (event, data) =>
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);

  const { mode, input, runId: inputRunId } = req.body;
  if (!input || !input.trim()) {
    send('error', { message: '请提供输入内容' });
    return res.end();
  }

  const today = new Date().toISOString().slice(0, 10);
  const runId = inputRunId || `${today}-web-${Date.now().toString().slice(-6)}`;
  const runDir = path.join(RUNS_DIR, runId);
  fs.mkdirSync(runDir, { recursive: true });

  try {
    let inputText = input.trim();

    send('progress', { step: 'ai', msg: 'AI 正在生成内容（约10-30秒）...' });
    const raw = await step2.run(runDir, inputText);
    const content = normalizeContent(raw);
    fs.writeFileSync(path.join(runDir, 'rewritten.json'), JSON.stringify(content, null, 2), 'utf8');

    send('done', { runId, content });
  } catch (e) {
    console.error('[Server] 生成失败:', e.message);
    send('error', { message: e.message || '生成失败，请重试' });
  }
  res.end();
});

// ── 渲染图片（step3 HTML + step4 截图）───────────────────────────────────────
app.post('/api/render', (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders();

  const send = (event, data) =>
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);

  const { runId, content, versionKey } = req.body;
  if (!runId) { send('error', { message: '缺少 runId' }); return res.end(); }

  const runDir = path.join(RUNS_DIR, runId);
  fs.mkdirSync(runDir, { recursive: true }); // 直接编辑模式下目录可能尚未创建

  // 只渲染选中的版本（重命名为 version_a）
  if (content && versionKey && content[versionKey]) {
    const toSave = ensureItemNums({ version_a: content[versionKey] });
    fs.writeFileSync(path.join(runDir, 'rewritten.json'), JSON.stringify(toSave, null, 2), 'utf8');
  } else if (content) {
    fs.writeFileSync(path.join(runDir, 'rewritten.json'), JSON.stringify(ensureItemNums(content), null, 2), 'utf8');
  }

  try {
    // 渲染前清空旧文件，确保结果只含本次选中版本
    const htmlDir = path.join(runDir, 'html');
    const pngDir  = path.join(runDir, 'png');
    for (const dir of [htmlDir, pngDir]) {
      if (fs.existsSync(dir)) {
        fs.readdirSync(dir).forEach(f => {
          try { fs.unlinkSync(path.join(dir, f)); } catch {}
        });
      }
    }

    send('progress', { step: 'html', msg: '渲染 HTML 页面...' });
    step3.run(runDir);

    send('progress', { step: 'png', msg: '截图中，约 20 秒...' });
    execFileSync(process.execPath, [path.join(__dirname, 'step4_screenshot.js'), runDir], {
      cwd: __dirname,
      timeout: 120000,
      stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env },
    });

    // 只返回无编号前缀的干净文件（去掉 step4 生成的 ordered 副本）
    const pngs = fs.readdirSync(pngDir)
      .filter(f => f.endsWith('.png') && !/^\d{2}-/.test(f))
      .sort();
    send('done', { runId, pngs });
  } catch (e) {
    const msg = (e.stderr ? e.stderr.toString() : '') || e.message || '渲染失败';
    console.error('[Server] 渲染失败:', msg.slice(0, 200));
    send('error', { message: '渲染失败，请查看控制台日志' });
  }
  res.end();
});

// ── 查看环境配置 ──────────────────────────────────────────────────────────────
app.get('/api/env', (req, res) => {
  res.json({
    hasMinimax: !!process.env.MINIMAX_API_KEY,
    hasOpenAI:  !!process.env.OPENAI_API_KEY,
  });
});

app.listen(PORT, () => {
  console.log('\n✅  数据选品工具 · 小红书生图工具');
  console.log(`   访问地址: http://localhost:${PORT}\n`);
});

