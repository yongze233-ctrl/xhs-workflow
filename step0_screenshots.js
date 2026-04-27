/**
 * Step 0: 截取数据选品工具（geekbi.com）真实界面截图
 *
 * 流程：
 * 1. 打开可见 Chrome 窗口导航到 geekbi.com
 * 2. 自动轮询检测登录状态，无需手动按 Enter
 * 3. 检测到登录成功后，自动截取各功能页面
 * 4. 保存登录态供下次复用
 *
 * 用法: node step0_screenshots.js
 */

'use strict';

const { chromium } = require('playwright');
const fs   = require('fs');
const path = require('path');

const BASE_URL        = 'https://www.geekbi.com';
const SCRIPT_DIR      = __dirname;
const SCREENSHOTS_DIR = path.join(SCRIPT_DIR, 'screenshots');
const SESSION_FILE    = path.join(SCRIPT_DIR, 'chrome-tmp-profile', 'session.json');

fs.mkdirSync(SCREENSHOTS_DIR, { recursive: true });
fs.mkdirSync(path.dirname(SESSION_FILE), { recursive: true });

// ── 登录检测：轮询直到离开验证/登录页 ────────────────────
async function waitForLogin(page, timeoutMs = 180000) {
  console.log('[Step0] 等待登录（最长3分钟，检测到登录后自动继续）...');
  const interval = 1500;
  const start = Date.now();

  while (Date.now() - start < timeoutMs) {
    await page.waitForTimeout(interval);

    let title = '';
    let url   = '';
    try {
      title = await page.title();
      url   = page.url();
    } catch { continue; }

    const blocked =
      title.toLowerCase().includes('verification') ||
      title.toLowerCase().includes('login') ||
      title.toLowerCase().includes('sign in') ||
      title.includes('登录') ||
      title.includes('验证') ||
      url.includes('/login') ||
      url.includes('/signin');

    if (!blocked && url.startsWith(BASE_URL)) {
      console.log(`[Step0] ✅ 检测到已登录！页面：${title}`);
      return true;
    }

    const elapsed = Math.round((Date.now() - start) / 1000);
    process.stdout.write(`\r[Step0] 等待中... ${elapsed}s  标题：${title.slice(0, 40)}`);
  }

  console.log('\n[Step0] ⚠️  超时，跳过登录等待继续截图');
  return false;
}

// ── 截图任务（先截全局视口，后续可精细化到具体元素）──────
const TASKS = [
  {
    name:    'blueocean_index',
    label:   '蓝海指数',
    url:     `${BASE_URL}/blueocean`,
    waitMs:  4000,
    // 截取主要内容区（去掉顶部导航栏，只留数据区）
    crop:    { x: 0, y: 60, width: 1440, height: 840 },
  },
  {
    name:    'ai_review',
    label:   'AI评论分析',
    url:     `${BASE_URL}/review`,
    waitMs:  4000,
    crop:    { x: 0, y: 60, width: 1440, height: 840 },
  },
  {
    name:    'find_supplier',
    label:   '找货助手',
    url:     `${BASE_URL}/supplier`,
    waitMs:  3500,
    crop:    { x: 0, y: 60, width: 1440, height: 840 },
  },
  {
    name:    'homepage_dashboard',
    label:   '产品首页/仪表盘',
    url:     BASE_URL,
    waitMs:  3000,
    crop:    null,
  },
];

(async () => {
  console.log('\n========================================');
  console.log(' 数据选品工具截图工具 v2（自动检测登录）');
  console.log('========================================\n');

  // 尝试复用上次保存的登录态
  const storageState = fs.existsSync(SESSION_FILE) ? SESSION_FILE : undefined;
  if (storageState) {
    console.log('[Step0] 发现已保存的登录态，尝试复用...\n');
  }

  const browser = await chromium.launch({
    channel:  'chrome',
    headless: false,
    args: [
      '--disable-blink-features=AutomationControlled',
      '--start-maximized',
      '--no-first-run',
    ],
  });

  const context = await browser.newContext({
    viewport:     { width: 1440, height: 900 },
    storageState: storageState,
    userAgent:    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  });

  // 隐藏 webdriver 标记（减少反爬检测）
  await context.addInitScript(() => {
    Object.defineProperty(navigator, 'webdriver', { get: () => undefined });
  });

  const page = await context.newPage();

  console.log(`[Step0] 打开浏览器 → ${BASE_URL}`);
  await page.goto(BASE_URL, { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForTimeout(2000);

  const firstTitle = await page.title();
  const firstUrl   = page.url();

  const needsLogin =
    firstTitle.toLowerCase().includes('verification') ||
    firstTitle.toLowerCase().includes('login') ||
    firstTitle.includes('登录') ||
    firstTitle.includes('验证') ||
    firstUrl.includes('/login');

  if (needsLogin) {
    console.log(`[Step0] 检测到需要登录（标题：${firstTitle}）`);
    console.log('[Step0] 请在弹出的 Chrome 窗口中完成登录，脚本会自动检测并继续...\n');
    await waitForLogin(page);
    console.log();
  } else {
    console.log(`[Step0] ✅ 已处于登录状态：${firstTitle}`);
  }

  // 保存登录态
  await context.storageState({ path: SESSION_FILE });
  console.log('[Step0] 登录态已保存，下次可自动复用\n');

  // ── 遍历任务截图 ────────────────────────────────────────
  for (const task of TASKS) {
    console.log(`[Step0] 截图：${task.label} → ${task.url}`);
    try {
      await page.goto(task.url, { waitUntil: 'networkidle', timeout: 30000 });
      await page.waitForTimeout(task.waitMs);

      const taskTitle = await page.title();
      const taskUrl   = page.url();

      // 若被重定向到登录/验证页，跳过
      if (
        taskTitle.toLowerCase().includes('verification') ||
        taskTitle.includes('验证') ||
        taskUrl.includes('/login')
      ) {
        console.log(`  ⚠️  被重定向到验证页，跳过（${taskTitle}）`);
        continue;
      }

      const dest = path.join(SCREENSHOTS_DIR, `${task.name}.png`);
      await page.screenshot({
        path:       dest,
        fullPage:   false,
        clip:       task.crop,
      });

      const kb = Math.round(fs.statSync(dest).size / 1024);
      console.log(`  ✅ ${task.name}.png (${kb} KB)  标题：${taskTitle}`);

    } catch (e) {
      console.log(`  ❌ 失败: ${e.message}`);
    }
  }

  console.log('\n[Step0] ✅ 全部截图完成');
  console.log('[Step0] 文件目录：', SCREENSHOTS_DIR);
  console.log('[Step0] 文件列表：');
  fs.readdirSync(SCREENSHOTS_DIR).forEach(f => {
    const kb = Math.round(fs.statSync(path.join(SCREENSHOTS_DIR, f)).size / 1024);
    console.log(`  - ${f}  (${kb} KB)`);
  });

  await page.waitForTimeout(1500);
  await context.close();
  await browser.close();
})().catch(e => {
  console.error('\n[Step0] 致命错误:', e.message);
  process.exit(1);
});

