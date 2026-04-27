/**
 * Step 1: 内容抓取器
 * 支持: 抖音 / 小红书 / 通用网页
 *
 * 策略:
 * 1. 用 Playwright + Chrome 打开 URL（带完整浏览器环境，绕过基础风控）
 * 2. 等待页面渲染，提取可见文本、标题、描述
 * 3. 若登录墙拦截，提取搜索关键词作为降级素材
 * 4. 将提取结果写入 input.txt 供 Step2 使用
 *
 * 用法: node step1_scraper.js <url> <run_dir>
 */

'use strict';

const fs = require('fs');
const path = require('path');

const workflowDir = path.resolve(__dirname, '..', 'jijingyun-workflow');
const nodeModules = path.join(workflowDir, 'node_modules');

// 设置 NODE_PATH 后再 require playwright
if (fs.existsSync(nodeModules)) {
  process.env.NODE_PATH = nodeModules;
  require('module').Module._initPaths();
}

const { chromium } = require('playwright');
const SESSION_DIR = path.join(__dirname, 'chrome-tmp-profile');
fs.mkdirSync(SESSION_DIR, { recursive: true });

function getSessionFile(platform) {
  return path.join(SESSION_DIR, `${platform}-session.json`);
}

function getContextOptions(sessionFile) {
  const options = {
    userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
    locale: 'zh-CN',
    viewport: { width: 1920, height: 1080 },
    extraHTTPHeaders: { 'Accept-Language': 'zh-CN,zh;q=0.9' }
  };
  if (sessionFile && fs.existsSync(sessionFile)) {
    options.storageState = sessionFile;
  }
  return options;
}

async function addAntiBotScript(context) {
  await context.addInitScript(() => {
    Object.defineProperty(navigator, 'webdriver', { get: () => undefined });
  }).catch(() => {});
}

/**
 * 从 URL 推断平台
 */
function detectPlatform(url) {
  if (/douyin\.com/.test(url)) return 'douyin';
  if (/xiaohongshu\.com|xhslink\.com/.test(url)) return 'xiaohongshu';
  if (/tiktok\.com/.test(url)) return 'tiktok';
  return 'generic';
}

/**
 * 从 URL 提取关键词（用于降级）
 */
function extractKeywordsFromUrl(url) {
  try {
    const u = new URL(url);
    // 抖音精选搜索路径: /jingxuan/search/关键词
    const pathMatch = u.pathname.match(/\/search\/([^/?]+)/);
    if (pathMatch) return decodeURIComponent(pathMatch[1]);
    // 通用：pathname 最后一段
    const parts = u.pathname.split('/').filter(Boolean);
    if (parts.length) return decodeURIComponent(parts[parts.length - 1]);
  } catch (e) {}
  return '';
}

/**
 * 清理提取的文本（去重、去空白、去无意义行）
 */
function cleanText(lines) {
  const seen = new Set();
  return lines
    .map(l => l.trim())
    .filter(l => l.length > 3 && l.length < 500)
    .filter(l => !/^(loading|加载中|更多|展开|收起|复制|举报|分享|点赞|评论|关注|私信)$/i.test(l))
    .filter(l => {
      if (seen.has(l)) return false;
      seen.add(l);
      return true;
    })
    .slice(0, 60);
}

function isLoginWall(text = '', url = '', title = '') {
  return /登录后即可|扫码登录|验证码登录|密码登录|打开「抖音APP」点击左上角|如何扫码|登录即代表同意|login|登录|验证|sign in/i
    .test(`${text}\n${url}\n${title}`);
}

async function detectBlocked(page) {
  const title = await page.title().catch(() => '');
  const url = page.url();
  const text = await page.evaluate(() => document.body ? document.body.innerText.slice(0, 1500) : '').catch(() => '');
  return { blocked: isLoginWall(text, url, title), title, url, text };
}

async function launchBrowser(headless) {
  try {
    return await chromium.launch({
      headless,
      channel: 'chrome',
      args: [
        '--no-sandbox',
        '--disable-blink-features=AutomationControlled',
        '--disable-infobars',
        '--lang=zh-CN',
        ...(headless ? [] : ['--start-maximized', '--no-first-run']),
      ]
    });
  } catch (e) {
    return await chromium.launch({
      headless,
      args: ['--no-sandbox', '--lang=zh-CN']
    });
  }
}

async function ensurePlatformSession(url, platform, sessionFile) {
  if (!['douyin', 'xiaohongshu'].includes(platform)) return false;
  console.log(`[Step1] 检测到 ${platform} 登录墙，正在打开浏览器请手动登录...`);
  const browser = await launchBrowser(false);
  const context = await browser.newContext(getContextOptions());
  await addAntiBotScript(context);
  const page = await context.newPage();
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 }).catch(() => {});

  const start = Date.now();
  const timeoutMs = 180000;
  while (Date.now() - start < timeoutMs) {
    await page.waitForTimeout(1500);
    const info = await detectBlocked(page);
    if (!info.blocked) {
      await context.storageState({ path: sessionFile });
      console.log(`[Step1] ✅ ${platform} 登录态已保存: ${sessionFile}`);
      await context.close();
      await browser.close();
      return true;
    }
  }

  console.log(`[Step1] ⚠️  ${platform} 登录等待超时，未保存会话`);
  await context.close().catch(() => {});
  await browser.close().catch(() => {});
  return false;
}

async function scrapeWithOptionalSession(url, platform, runDir) {
  const sessionFile = getSessionFile(platform);
  const browser = await launchBrowser(true);
  const context = await browser.newContext(getContextOptions(sessionFile));
  await addAntiBotScript(context);
  const page = await context.newPage();

  // 屏蔽重资源，保留页面 JS/XHR
  await page.route('**/*.{png,jpg,jpeg,gif,webp,mp4,mp3,woff,woff2,ttf}', r => r.abort()).catch(() => {});

  console.log('[Step1] 打开页面...');
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 25000 }).catch(e => {
    console.log(`[Step1] 页面加载超时或被拦截 (${e.message.slice(0, 60)})，尝试继续提取...`);
  });
  await page.waitForTimeout(5000);

  const debugScreenshot = path.join(runDir, 'debug_scrape.png');
  await page.screenshot({ path: debugScreenshot, fullPage: false }).catch(() => {});
  console.log(`[Step1] 截图保存: ${debugScreenshot}`);

  let blockedInfo = await detectBlocked(page);
  if (blockedInfo.blocked && ['douyin', 'xiaohongshu'].includes(platform)) {
    await context.close().catch(() => {});
    await browser.close().catch(() => {});
    const ok = await ensurePlatformSession(url, platform, sessionFile);
    if (!ok) {
      return { scraped: { title: '', description: '', comments: [], raw: '' }, blockedInfo, debugScreenshot };
    }

    const browser2 = await launchBrowser(true);
    const context2 = await browser2.newContext(getContextOptions(sessionFile));
    await addAntiBotScript(context2);
    const page2 = await context2.newPage();
    await page2.route('**/*.{png,jpg,jpeg,gif,webp,mp4,mp3,woff,woff2,ttf}', r => r.abort()).catch(() => {});
    await page2.goto(url, { waitUntil: 'domcontentloaded', timeout: 25000 }).catch(() => {});
    await page2.waitForTimeout(5000);
    await page2.screenshot({ path: debugScreenshot, fullPage: false }).catch(() => {});
    blockedInfo = await detectBlocked(page2);

    let scraped = { title: '', description: '', comments: [], raw: '' };
    if (!blockedInfo.blocked) {
      if (platform === 'douyin') scraped = await scrapDouyin(page2, url);
      else if (platform === 'xiaohongshu') scraped = await scrapeXiaohongshu(page2, url);
      else scraped = await scrapeGeneric(page2);
    }
    await context2.close().catch(() => {});
    await browser2.close().catch(() => {});
    return { scraped, blockedInfo, debugScreenshot };
  }

  let scraped = { title: '', description: '', comments: [], raw: '' };
  if (!blockedInfo.blocked) {
    if (platform === 'douyin') scraped = await scrapDouyin(page, url);
    else if (platform === 'xiaohongshu') scraped = await scrapeXiaohongshu(page, url);
    else scraped = await scrapeGeneric(page);
  }

  await context.close().catch(() => {});
  await browser.close().catch(() => {});
  return { scraped, blockedInfo, debugScreenshot };
}

/**
 * 抖音专用提取逻辑
 */
async function scrapDouyin(page, url) {
  const result = { title: '', description: '', comments: [], raw: '' };

  // 等待主要内容加载
  await page.waitForTimeout(3000);

  // 尝试提取视频详情弹窗内容
  const selectors = [
    '[class*="video-info"]',
    '[class*="detail-desc"]',
    '[class*="video-desc"]',
    '[data-e2e="video-desc"]',
    '[class*="desc"]',
    '.note-content',
    'h1', 'h2',
  ];

  for (const sel of selectors) {
    try {
      const els = await page.$$(sel);
      for (const el of els) {
        const text = await el.innerText().catch(() => '');
        if (text && text.length > 5) {
          result.description += text + '\n';
        }
      }
    } catch (e) {}
  }

  // 提取页面标题
  result.title = await page.title().catch(() => '');

  // 提取评论
  try {
    const commentSels = ['[class*="comment-text"]', '[class*="CommentText"]', '[data-e2e="comment-text"]'];
    for (const sel of commentSels) {
      const els = await page.$$(sel);
      for (const el of els.slice(0, 20)) {
        const t = await el.innerText().catch(() => '');
        if (t && t.length > 3) result.comments.push(t);
      }
      if (result.comments.length > 0) break;
    }
  } catch (e) {}

  // 最后兜底：提取所有可见文本
  if (!result.description && !result.title) {
    const bodyText = await page.evaluate(() => {
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      const texts = [];
      let node;
      while ((node = walker.nextNode())) {
        const t = node.textContent.trim();
        if (t.length > 3) texts.push(t);
      }
      return texts;
    }).catch(() => []);
    result.raw = cleanText(bodyText).join('\n');
  }

  return result;
}

/**
 * 小红书专用提取逻辑
 */
async function scrapeXiaohongshu(page, url) {
  const result = { title: '', description: '', comments: [], raw: '' };
  await page.waitForTimeout(3000);

  try {
    result.title = await page.$eval('#detail-title', el => el.innerText).catch(() => '');
    result.description = await page.$eval('#detail-desc', el => el.innerText).catch(() => '');

    const commentEls = await page.$$('.comment-inner-container');
    for (const el of commentEls.slice(0, 20)) {
      const t = await el.innerText().catch(() => '');
      if (t) result.comments.push(t);
    }
  } catch (e) {}

  if (!result.title && !result.description) {
    const bodyText = await page.evaluate(() => {
      return [...document.querySelectorAll('p, h1, h2, h3, span')].map(el => el.innerText.trim()).filter(t => t.length > 3);
    }).catch(() => []);
    result.raw = cleanText(bodyText).join('\n');
  }

  return result;
}

/**
 * 通用页面提取
 */
async function scrapeGeneric(page) {
  await page.waitForTimeout(2000);
  const data = await page.evaluate(() => {
    const getMeta = (name) => {
      const el = document.querySelector(`meta[name="${name}"], meta[property="${name}"]`);
      return el ? el.getAttribute('content') || '' : '';
    };
    return {
      title: document.title || '',
      description: getMeta('description') || getMeta('og:description') || '',
      texts: [...document.querySelectorAll('p, h1, h2, h3, article, .content, .desc')]
        .map(el => el.innerText.trim())
        .filter(t => t.length > 10)
        .slice(0, 30)
    };
  }).catch(() => ({ title: '', description: '', texts: [] }));

  return {
    title: data.title,
    description: data.description,
    comments: [],
    raw: cleanText(data.texts).join('\n')
  };
}

/**
 * 将提取结果整理为 input.txt 的内容
 */
function formatResult(scraped, platform, fallbackKeyword) {
  const parts = [];

  if (scraped.title && scraped.title.length > 3) {
    parts.push(`【标题】${scraped.title}`);
  }
  if (scraped.description && scraped.description.length > 5) {
    parts.push(`【正文描述】\n${scraped.description.trim()}`);
  }
  if (scraped.comments && scraped.comments.length > 0) {
    parts.push(`【用户评论】\n${scraped.comments.slice(0, 10).join('\n')}`);
  }
  if (scraped.raw && scraped.raw.length > 10) {
    parts.push(`【页面内容】\n${scraped.raw}`);
  }

  // 如果什么都没抓到，用关键词生成降级内容
  if (parts.length === 0 || parts.join('').length < 30) {
    const kw = fallbackKeyword || '跨境电商选品';
    console.log(`[Step1] ⚠️  页面内容提取为空，使用关键词降级: "${kw}"`);
    return {
      inputText: `主题：${kw}\n平台：${platform}\n请根据"${kw}"这个话题，为数据选品工具平台生成推广图文内容。重点突出数据选品工具的蓝海指数、AI评论分析、图搜同款三大核心功能。`,
      degraded: true,
      previewText: `仅提取到关键词：${kw}`,
      reason: '未抓取到正文内容，当前仅识别到关键词，继续生成会偏泛化。',
    };
  }

  return {
    inputText: parts.join('\n\n'),
    degraded: false,
    previewText: parts.join('\n\n'),
    reason: '',
  };
}

async function runDetailed(url, runDir) {
  fs.mkdirSync(runDir, { recursive: true });

  const platform = detectPlatform(url);
  const fallbackKeyword = extractKeywordsFromUrl(url);

  console.log(`[Step1] 抓取 URL: ${url}`);
  console.log(`[Step1] 平台: ${platform}${fallbackKeyword ? ' | 关键词: ' + fallbackKeyword : ''}`);

  let scraped = { title: '', description: '', comments: [], raw: '' };
  let blockedInfo = { blocked: false, title: '', url: url, text: '' };
  let debugScreenshot = path.join(runDir, 'debug_scrape.png');

  try {
    const result = await scrapeWithOptionalSession(url, platform, runDir);
    scraped = result.scraped;
    blockedInfo = result.blockedInfo;
    debugScreenshot = result.debugScreenshot;
    if (blockedInfo.blocked) {
      console.log(`[Step1] ⚠️  页面仍处于登录墙/拦截状态 (URL: ${blockedInfo.url.slice(0, 120)})`);
    }
  } catch (e) {
    console.error(`[Step1] 浏览器错误: ${e.message}`);
  }

  const result = formatResult(scraped, platform, fallbackKeyword);
  const inputFile = path.join(runDir, 'input.txt');
  fs.writeFileSync(inputFile, result.inputText, 'utf8');

  console.log(`[Step1] ✅ input.txt 已写入 (${result.inputText.length} 字)`);
  console.log(`[Step1] 内容预览: ${result.inputText.slice(0, 120)}...`);

  return {
    ...result,
    platform,
    fallbackKeyword,
    debugScreenshot,
    blocked: blockedInfo.blocked,
    blockedText: blockedInfo.text || '',
  };
}

async function run(url, runDir) {
  const result = await runDetailed(url, runDir);
  return result.inputText;
}

module.exports = { run, runDetailed };

if (require.main === module) {
  const url = process.argv[2];
  const runDir = process.argv[3] || `runs/${new Date().toISOString().slice(0, 10)}`;

  if (!url) {
    console.error('用法: node step1_scraper.js <url> [run_dir]');
    process.exit(1);
  }

  run(url, runDir).catch(e => {
    console.error('[Step1] 致命错误:', e.message);
    process.exit(1);
  });
}

