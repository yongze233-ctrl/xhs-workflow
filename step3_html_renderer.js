'use strict';

const fs   = require('fs');
const path = require('path');

const HIGHLIGHT_KEYWORDS = [
  '数据选品工具', 'AI评论分析', '蓝海指数', '找货助手', '销量预测', '竞争度',
];

function highlightBrands(text) {
  if (!text) return text;
  const S = '\x01';
  const E = '\x02';
  const MARKED_RE = new RegExp(`${S}[^${S}${E}]*${E}`, 'g');
  let result = text;
  const segments = result.split(/(<[^>]+>)/g);
  const processed = segments.map(seg => {
    if (seg.startsWith('<')) return seg;
    let s = seg;
    for (const kw of HIGHLIGHT_KEYWORDS) {
      const kwRe = new RegExp(kw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g');
      const parts = s.split(MARKED_RE);
      const marks = s.match(MARKED_RE) || [];
      const replaced = parts.map(p => p.replace(kwRe, m => `${S}${m}${E}`));
      s = replaced.reduce((acc, part, i) => acc + part + (marks[i] || ''), '');
    }
    return s;
  });
  return processed.join('')
    .replace(new RegExp(`${S}([^${S}${E}]+)${E}`, 'g'),
      '<span class="brand-hl">$1</span>');
}

// ???????????+??(Q4/B2B)???+??(4G)???+??(6?/3??)
function noBreak(text) {
  if (!text) return text;
  return text.replace(/([A-Za-z]+[0-9]+[A-Za-z0-9]*|[0-9]+[A-Za-z]+|[0-9]+[\u4e00-\u9fff]+)/g,
    '<span style="white-space:nowrap">$1</span>');
}

const SCRIPT_DIR = __dirname;

function getFontFace() {
  const fp = SCRIPT_DIR.replace(/\\/g, '/');
  return `
@font-face {
  font-family: 'AlimamaShuHeiTi';
  font-weight: 400;
  src: url('file:///${fp}/fonts/AlimamaShuHeiTi-Bold.woff2') format('woff2');
}
@font-face {
  font-family: 'AlimamaShuHeiTi';
  font-weight: 700;
  src: url('file:///${fp}/fonts/AlimamaShuHeiTi-Bold.woff2') format('woff2');
}
@font-face {
  font-family: 'AlimamaShuHeiTi';
  font-weight: 900;
  src: url('file:///${fp}/fonts/AlimamaShuHeiTi-Bold.woff2') format('woff2');
}
@font-face {
  font-family: 'AlibabaPuHuiTi';
  font-weight: 400;
  src: url('file:///${fp}/fonts/AlibabaPuHuiTi-2-55-Regular.ttf') format('truetype');
}
@font-face {
  font-family: 'AlibabaPuHuiTi';
  font-weight: 600;
  src: url('file:///${fp}/fonts/AlibabaPuHuiTi-2-75-SemiBold.ttf') format('truetype');
}
@font-face {
  font-family: 'AlibabaPuHuiTi';
  font-weight: 700;
  src: url('file:///${fp}/fonts/AlibabaPuHuiTi-2-85-Bold.ttf') format('truetype');
}
@font-face {
  font-family: 'AlibabaPuHuiTi';
  font-weight: 900;
  src: url('file:///${fp}/fonts/AlibabaPuHuiTi-2-105-Heavy.ttf') format('truetype');
}`.trim();
}

const COVER_CSS = `
* { margin: 0; padding: 0; box-sizing: border-box; }
body {
  font-family: 'AlibabaPuHuiTi', 'Microsoft YaHei', sans-serif;
  background: #E8E4DC;
  display: flex; justify-content: center; align-items: flex-start; min-height: 100vh;
}
.page {
  width: 1080px; height: 1440px; background: #F5F0E8;
  overflow: hidden; position: relative;
  display: flex; flex-direction: column; justify-content: center; align-items: center;
}
.brand-hl { background:#FFF3C4; border-radius:8px; padding:3px 12px; font-weight:900; display:inline; }
.cover-wrapper {
  display: flex; flex-direction: column; align-items: center; justify-content: center;
  width: 100%; height: 100%; padding: 80px 88px; text-align: center;
}
.cover-badge { font-size:44px; color:#666; font-weight:600; letter-spacing:2px; margin-bottom:56px; }
.cover-title-box { background:#FFF3C4; border-radius:24px; padding:34px 64px; margin-bottom:60px; width:100%; }
.cover-title {
  font-family: 'AlimamaShuHeiTi', 'Microsoft YaHei', sans-serif;
  font-size:116px; color:#000; font-weight:900; line-height:1.25;
  word-break:normal; overflow-wrap:anywhere; text-wrap:balance;
}
.cover-helper {
  font-size:42px; color:#333; line-height:1.9; max-width:920px;
  font-weight:400; margin-bottom:68px; text-wrap:balance; word-break:keep-all;
}
.cover-divider { width:90px; height:7px; background:#FFF3C4; border-radius:4px; margin-bottom:52px; }
.cover-brand { font-size:34px; color:#aaa; font-weight:400; letter-spacing:2px; }
`;

const CONTENT_CSS = `
* { margin: 0; padding: 0; box-sizing: border-box; }
body {
  font-family: 'AlibabaPuHuiTi', 'Microsoft YaHei', sans-serif;
  background: #E8E4DC;
  display: flex; justify-content: center; align-items: flex-start; min-height: 100vh;
}
.page {
  width: 1080px; height: 1440px; background: #F5F0E8;
  overflow: hidden; position: relative; display: flex; flex-direction: column;
}
.brand-hl { background:#FFF3C4; border-radius:8px; padding:3px 12px; font-weight:900; display:inline; }
.content-wrapper { display:flex; flex-direction:column; width:100%; height:100%; padding:68px 72px 72px; }
.section { flex:1; display:flex; flex-direction:column; min-height:0; }
.section + .section { border-top:1.5px solid #DEDAD4; margin-top:6px; padding-top:6px; }
.cat-title-row { flex-shrink:0; margin-bottom:8px; }
.cat-title-wrap { display:inline-block; background:#FFF3C4; border-radius:14px; padding:9px 28px; }
.cat-title {
  font-family: 'AlimamaShuHeiTi', 'Microsoft YaHei', sans-serif;
  font-size:52px; color:#000; font-weight:900; line-height:1.25;
}
.section-items { flex:1; display:flex; flex-direction:column; min-height:0; }

/* ?? ????????? ?? */
.item-block { flex:1; display:flex; flex-direction:column; justify-content:center; padding:6px 0; gap:12px; min-height:0; }
.item-block:not(:last-child) { border-bottom:1.5px solid #EDE8DF; }
.item-header { display:flex; align-items:center; gap:16px; }
.num-circle {
  font-family:'AlimamaShuHeiTi','Microsoft YaHei',sans-serif;
  width:68px; height:68px; background:#FFF3C4; border-radius:50%;
  display:inline-flex; align-items:center; justify-content:center;
  font-size:44px; font-weight:900; color:#000; flex-shrink:0; line-height:1;
}
.item-subtitle { font-family:'AlimamaShuHeiTi','Microsoft YaHei',sans-serif; flex:1; font-size:48px; color:#000; font-weight:900; line-height:1.35; }
.item-body { font-size:42px; color:#111; line-height:1.68; font-weight:400; padding-left:84px; }
.item-icon-wrap { flex-shrink:0; width:68px; height:68px; margin-left:auto; }

/* ?? stats ????????? ?? */
.stat-block { flex:1; display:flex; flex-direction:column; justify-content:center; padding:10px 0; gap:8px; min-height:0; }
.stat-block:not(:last-child) { border-bottom:1.5px solid #EDE8DF; }
.stat-pill {
  font-family:'AlimamaShuHeiTi','Microsoft YaHei',sans-serif;
  display:inline-block; font-size:68px; font-weight:900; color:#000;
  background:#FFF3C4; padding:2px 24px; border-radius:14px; line-height:1.3;
  align-self:flex-start;
}
.stat-label { font-family:'AlimamaShuHeiTi','Microsoft YaHei',sans-serif; font-size:44px; font-weight:900; color:#000; line-height:1.3; }
.stat-body { font-size:38px; color:#333; line-height:1.65; font-weight:400; }

/* ?? tips ????????? ?? */
.tip-block { flex:1; display:flex; flex-direction:column; justify-content:center; padding:8px 0; gap:10px; min-height:0; }
.tip-block:not(:last-child) { border-bottom:1.5px solid #EDE8DF; }
.tip-title { display:flex; align-items:stretch; gap:16px; }
.tip-bar { width:9px; min-height:52px; background:#D4A017; border-radius:5px; flex-shrink:0; }
.tip-subtitle { font-family:'AlimamaShuHeiTi','Microsoft YaHei',sans-serif; flex:1; font-size:46px; font-weight:900; color:#000; line-height:1.35; align-self:center; }
.tip-body { font-size:40px; color:#111; line-height:1.68; font-weight:400; padding-left:25px; }


/* ?? stats2 ???????? ?? */
.stat2-block { flex:1; display:flex; flex-direction:row; align-items:stretch; padding:10px 0; gap:22px; min-height:0; }
.stat2-block:not(:last-child) { border-bottom:1.5px solid #EDE8DF; }
.stat2-left {
  width:190px; flex-shrink:0;
  background:#FFF3C4; border-radius:18px;
  display:flex; align-items:center; justify-content:center;
  font-family:'AlimamaShuHeiTi','Microsoft YaHei',sans-serif;
  font-size:58px; font-weight:900; color:#000;
  text-align:center; padding:0 10px; line-height:1.2;
  word-break:keep-all;
}
.stat2-right { flex:1; display:flex; flex-direction:column; justify-content:center; gap:10px; min-width:0; }
.stat2-label { font-family:'AlimamaShuHeiTi','Microsoft YaHei',sans-serif; font-size:44px; font-weight:900; color:#000; line-height:1.3; }
.stat2-body { font-size:38px; color:#333; line-height:1.65; font-weight:400; }


/* ?? cards ???????? ?? */
.cards-items { flex:1; display:flex; flex-direction:column; gap:18px; min-height:0; }
.card-block {
  flex:1; min-height:0;
  background:rgba(255,243,196,0.4);
  border:1.5px solid rgba(212,160,23,0.25);
  border-radius:20px;
  padding:22px 32px;
  display:flex; flex-direction:column; justify-content:center; gap:10px;
}
.card-title {
  font-family:'AlimamaShuHeiTi','Microsoft YaHei',sans-serif;
  font-size:46px; font-weight:900; color:#000; line-height:1.3;
}
.card-body { font-size:38px; color:#222; line-height:1.65; font-weight:400; }

/* ?? ???? ?? */
.item-screenshot { flex-shrink:0; border-radius:18px; overflow:hidden; box-shadow:0 3px 16px rgba(0,0,0,0.09); background:#fff; position:relative; margin:4px 0 6px; }
.item-screenshot img { width:100%; height:100%; display:block; object-fit:cover; }
.screenshot-label { position:absolute; top:12px; left:16px; background:rgba(255,255,255,0.90); border-radius:8px; padding:4px 14px; font-size:24px; font-weight:700; color:#333; }
`;

function htmlWrap(cssContent, bodyContent) {
  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=1080">
<style>
${getFontFace()}
${cssContent}
</style>
</head>
<body>
<div class="page">
${bodyContent}
</div>
</body>
</html>`;
}

function renderCover(verData) {
  const subtitle = verData.cover_subtitle || '';
  const title    = noBreak(verData.cover_title || '');
  const helper   = highlightBrands(verData.cover_helper || '');
  const body = `  <div class="cover-wrapper">
    <div class="cover-badge">${subtitle}</div>
    <div class="cover-title-box">
      <div class="cover-title">${title}</div>
    </div>
    <div class="cover-helper">${helper}</div>
    <div class="cover-divider"></div>
    <div class="cover-brand">数据选品工具</div>
  </div>`;
  return htmlWrap(COVER_CSS, body);
}

const ITEM_ICONS = [
  `<svg viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg">
    <circle cx="32" cy="32" r="32" fill="#FFF3C4"/>
    <polyline points="12,46 24,34 36,24 52,14" stroke="#D4A017" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/>
    <polyline points="44,10 52,14 48,22" stroke="#D4A017" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/>
    <circle cx="24" cy="34" r="3.5" fill="#D4A017"/><circle cx="36" cy="24" r="3.5" fill="#D4A017"/><circle cx="52" cy="14" r="3.5" fill="#D4A017"/>
  </svg>`,
  `<svg viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg">
    <circle cx="32" cy="32" r="32" fill="#FFF3C4"/>
    <path d="M22 29c0-5.5 4.5-10 10-10s10 4.5 10 10c0 3.8-2 7-5 8.8V42H27v-4.2C24 36 22 32.8 22 29z" stroke="#D4A017" stroke-width="3" stroke-linejoin="round"/>
    <line x1="28" y1="46" x2="36" y2="46" stroke="#D4A017" stroke-width="3" stroke-linecap="round"/>
    <line x1="29.5" y1="50" x2="34.5" y2="50" stroke="#D4A017" stroke-width="3" stroke-linecap="round"/>
  </svg>`,
  `<svg viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg">
    <circle cx="32" cy="32" r="32" fill="#FFF3C4"/>
    <circle cx="32" cy="32" r="15" stroke="#D4A017" stroke-width="3"/>
    <circle cx="32" cy="32" r="8" stroke="#D4A017" stroke-width="3"/>
    <circle cx="32" cy="32" r="3" fill="#D4A017"/>
    <line x1="32" y1="12" x2="32" y2="17" stroke="#D4A017" stroke-width="2.5" stroke-linecap="round"/>
    <line x1="32" y1="47" x2="32" y2="52" stroke="#D4A017" stroke-width="2.5" stroke-linecap="round"/>
    <line x1="12" y1="32" x2="17" y2="32" stroke="#D4A017" stroke-width="2.5" stroke-linecap="round"/>
    <line x1="47" y1="32" x2="52" y2="32" stroke="#D4A017" stroke-width="2.5" stroke-linecap="round"/>
  </svg>`,
  `<svg viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg">
    <circle cx="32" cy="32" r="32" fill="#FFF3C4"/>
    <rect x="12" y="44" width="40" height="2.5" rx="1.25" fill="#D4A017" opacity="0.3"/>
    <polyline points="12,42 22,34 32,28 42,20 52,14" stroke="#D4A017" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/>
    <circle cx="12" cy="42" r="3" fill="#D4A017"/><circle cx="32" cy="28" r="3" fill="#D4A017"/><circle cx="52" cy="14" r="4" fill="#D4A017"/>
  </svg>`,
  `<svg viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg">
    <circle cx="32" cy="32" r="32" fill="#FFF3C4"/>
    <circle cx="28" cy="28" r="13" stroke="#D4A017" stroke-width="3.5"/>
    <line x1="37" y1="38" x2="50" y2="51" stroke="#D4A017" stroke-width="4" stroke-linecap="round"/>
    <line x1="24" y1="24" x2="28" y2="24" stroke="#D4A017" stroke-width="2.5" stroke-linecap="round"/>
    <line x1="24" y1="24" x2="24" y2="28" stroke="#D4A017" stroke-width="2.5" stroke-linecap="round"/>
  </svg>`,
  `<svg viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg">
    <circle cx="32" cy="32" r="32" fill="#FFF3C4"/>
    <rect x="16" y="14" width="32" height="38" rx="5" stroke="#D4A017" stroke-width="3"/>
    <line x1="24" y1="26" x2="40" y2="26" stroke="#D4A017" stroke-width="2.5" stroke-linecap="round"/>
    <circle cx="24" cy="34" r="2.5" fill="#D4A017"/><circle cx="32" cy="34" r="2.5" fill="#D4A017"/><circle cx="40" cy="34" r="2.5" fill="#D4A017"/>
    <circle cx="24" cy="42" r="2.5" fill="#D4A017"/><circle cx="32" cy="42" r="2.5" fill="#D4A017"/><circle cx="40" cy="42" r="2.5" fill="#D4A017"/>
  </svg>`,
];

function renderInlineScreenshot(pageData) {
  const screenshotsDir = path.join(SCRIPT_DIR, 'screenshots');
  const src    = pageData.screenshot_src   || 'ai_analysis.png';
  const pos    = pageData.screenshot_pos   || '0% 100%';
  const height = pageData.screenshot_h     || 220;
  const label  = pageData.screenshot_label || '';
  const imgPath = path.join(screenshotsDir, src).replace(/\\/g, '/');
  const labelHtml = label ? `<div class="screenshot-label">${label}</div>` : '';
  return `
        <div class="item-screenshot" style="height:${height}px;">
          <img src="file:///${imgPath}" style="width:100%;height:100%;object-fit:cover;object-position:${pos};" />
          ${labelHtml}
        </div>`;
}

function renderContentPage(pageData) {
  const categoryTitle = pageData.category_title || '';
  const items  = pageData.items  || [];
  const layout = pageData.layout || 'default';
  const visual = pageData.visual || null;
  const screenshotAfterItem = (visual === 'screenshot' && pageData.screenshot_after_item != null)
    ? pageData.screenshot_after_item : -1;

  let itemsHtml;

  if (layout === 'stats') {
    itemsHtml = items.map((item, i) => {
      const pill  = item.num || '';
      const label = highlightBrands(item.subtitle || '');
      const body  = highlightBrands(item.body || '');
      const block = `        <div class="stat-block">
          <div class="stat-pill">${pill}</div>
          <div class="stat-label">${label}</div>
          <div class="stat-body">${body}</div>
        </div>`;
      return block + ((i === screenshotAfterItem) ? renderInlineScreenshot(pageData) : '');
    }).join('\n');



  } else if (layout === 'cards') {
    const cardItems = items.map((item, i) => {
      const title = highlightBrands(item.subtitle || '');
      const body  = highlightBrands(item.body || '');
      const block = `        <div class="card-block">
          <div class="card-title">${title}</div>
          <div class="card-body">${body}</div>
        </div>`;
      return block + ((i === screenshotAfterItem) ? renderInlineScreenshot(pageData) : '');
    }).join('\n');
    itemsHtml = cardItems;

    // Override section-items class to cards-items for gap spacing
    const sectionHtml2 = `    <div class="section">
      <div class="cat-title-row">
        <div class="cat-title-wrap">
          <div class="cat-title">${categoryTitle}</div>
        </div>
      </div>
      <div class="cards-items">
${itemsHtml}
      </div>
    </div>`;
    const body2 = `  <div class="content-wrapper">\n${sectionHtml2}\n  </div>`;
    return htmlWrap(CONTENT_CSS, body2);

  } else if (layout === 'stats2') {
    itemsHtml = items.map((item, i) => {
      const pill  = item.num || '';
      const label = highlightBrands(item.subtitle || '');
      const body  = highlightBrands(item.body || '');
      const block = `        <div class="stat2-block">
          <div class="stat2-left">${pill}</div>
          <div class="stat2-right">
            <div class="stat2-label">${label}</div>
            <div class="stat2-body">${body}</div>
          </div>
        </div>`;
      return block + ((i === screenshotAfterItem) ? renderInlineScreenshot(pageData) : '');
    }).join('\n');

  } else if (layout === 'tips') {
    itemsHtml = items.map((item, i) => {
      const subtitle = highlightBrands(item.subtitle || '');
      const body     = highlightBrands(item.body || '');
      const block = `        <div class="tip-block">
          <div class="tip-title">
            <div class="tip-bar"></div>
            <div class="tip-subtitle">${subtitle}</div>
          </div>
          <div class="tip-body">${body}</div>
        </div>`;
      return block + ((i === screenshotAfterItem) ? renderInlineScreenshot(pageData) : '');
    }).join('\n');

  } else {
    itemsHtml = items.map((item, i) => {
      const num      = item.num || '?';
      const subtitle = highlightBrands(item.subtitle || '');
      const body     = highlightBrands(item.body || '');
      const iconHtml = visual === 'icons' && ITEM_ICONS[i]
        ? `\n            <div class="item-icon-wrap">${ITEM_ICONS[i]}</div>` : '';
      const block = `        <div class="item-block">
          <div class="item-header">
            <div class="num-circle">${num}</div>
            <div class="item-subtitle">${subtitle}</div>${iconHtml}
          </div>
          <div class="item-body">${body}</div>
        </div>`;
      return block + ((i === screenshotAfterItem) ? renderInlineScreenshot(pageData) : '');
    }).join('\n');
  }

  const sectionHtml = `    <div class="section">
      <div class="cat-title-row">
        <div class="cat-title-wrap">
          <div class="cat-title">${categoryTitle}</div>
        </div>
      </div>
      <div class="section-items">
${itemsHtml}
      </div>
    </div>`;

  const body = `  <div class="content-wrapper">\n${sectionHtml}\n  </div>`;
  return htmlWrap(CONTENT_CSS, body);
}

const VERSION_MAP = { version_a: 'anxiety', version_b: 'practical', version_c: 'story' };

function run(runDir) {
  const jsonFile = path.join(runDir, 'rewritten.json');
  const htmlDir  = path.join(runDir, 'html');
  if (!fs.existsSync(jsonFile)) throw new Error('rewritten.json not found: ' + jsonFile);
  fs.mkdirSync(htmlDir, { recursive: true });
  const data      = JSON.parse(fs.readFileSync(jsonFile, 'utf8'));
  const htmlFiles = [];
  for (const [verKey, shortName] of Object.entries(VERSION_MAP)) {
    const verData = data[verKey];
    if (!verData) { console.log(`[Step3] skip ${verKey}`); continue; }
    const coverPath = path.join(htmlDir, `${shortName}_cover.html`);
    fs.writeFileSync(coverPath, renderCover(verData), 'utf8');
    htmlFiles.push(coverPath);
    console.log(`[Step3] OK ${shortName}_cover.html`);
    const pages = verData.pages || [];
    pages.forEach((pageData, idx) => {
      const contentPath = path.join(htmlDir, `${shortName}_content${idx + 1}.html`);
      fs.writeFileSync(contentPath, renderContentPage(pageData), 'utf8');
      htmlFiles.push(contentPath);
      console.log(`[Step3] OK ${shortName}_content${idx + 1}.html`);
    });
  }
  console.log(`[Step3] done: ${htmlFiles.length} HTML -> ${htmlDir}`);
  return htmlFiles;
}

module.exports = { run };

if (require.main === module) {
  const runDir = process.argv[2] || `runs/${new Date().toISOString().slice(0, 10)}`;
  try { run(runDir); }
  catch (e) { console.error('[Step3] error:', e.message); process.exit(1); }
}
