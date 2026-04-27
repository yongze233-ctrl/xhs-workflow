/**
 * Step 4: Playwright 截图
 * 输入: html/ 目录下的所有 HTML 文件
 * 输出: png/ 目录下每个 HTML 对应一个 1080×1440 PNG
 *
 * 用法: node step4_screenshot.js <run_dir>
 * 示例: node step4_screenshot.js runs/2026-04-10
 */

const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const runDir = process.argv[2] || `runs/${new Date().toISOString().slice(0, 10)}`;
const htmlDir = path.join(runDir, 'html');
const pngDir = path.join(runDir, 'png');

if (!fs.existsSync(htmlDir)) {
  console.error(`[Step4] ❌ html 目录不存在: ${htmlDir}`);
  process.exit(1);
}

fs.mkdirSync(pngDir, { recursive: true });

const htmlFiles = fs.readdirSync(htmlDir)
  .filter(f => f.endsWith('.html'))
  .sort();

if (htmlFiles.length === 0) {
  console.error('[Step4] ❌ 未找到任何 HTML 文件');
  process.exit(1);
}

(async () => {
  console.log(`[Step4] 启动 Chromium，共 ${htmlFiles.length} 个页面待截图...`);

  // 优先用本地 Playwright Chromium，降级用 Chrome
  let browser;
  try {
    browser = await chromium.launch({ headless: true });
  } catch (e) {
    console.log('[Step4] 尝试使用系统 Chrome...');
    browser = await chromium.launch({ headless: true, channel: 'chrome' });
  }

  const context = await browser.newContext({
    viewport: { width: 1080, height: 1440 }
  });

  let successCount = 0;
  const results = [];

  for (const htmlFile of htmlFiles) {
    const htmlPath = path.resolve(path.join(htmlDir, htmlFile));
    const pngName = htmlFile.replace('.html', '.png');
    const pngPath = path.join(pngDir, pngName);

    const page = await context.newPage();
    try {
      await page.goto(`file:///${htmlPath.replace(/\\/g, '/')}`, {
        waitUntil: 'networkidle',
        timeout: 15000
      });

      // 等待字体加载（Google Fonts CDN）
      await page.waitForTimeout(1500);

      // 确保页面高度正确
      await page.evaluate(() => {
        const el = document.querySelector('.page');
        if (el) {
          el.style.minHeight = '1440px';
          el.style.height = '1440px';
        }
      });

      await page.screenshot({
        path: pngPath,
        clip: { x: 0, y: 0, width: 1080, height: 1440 },
        omitBackground: false
      });

      const stat = fs.statSync(pngPath);
      console.log(`[Step4] ✅ ${pngName} (${(stat.size / 1024).toFixed(0)} KB)`);
      results.push({ file: pngName, path: pngPath, size: stat.size, ok: true });
      successCount++;
    } catch (err) {
      console.error(`[Step4] ❌ ${htmlFile}: ${err.message}`);
      results.push({ file: pngName, path: pngPath, ok: false, error: err.message });
    } finally {
      await page.close();
    }
  }

  await browser.close();

  // 输出顺序编号版本（方便上传）
  const orderedDir = pngDir;
  let orderIdx = 1;
  for (const prefix of ['anxiety', 'practical', 'story']) {
    const prefixFiles = results
      .filter(r => r.ok && path.basename(r.file).startsWith(prefix))
      .sort((a, b) => a.file.localeCompare(b.file));
    for (const r of prefixFiles) {
      const orderedName = `${String(orderIdx).padStart(2, '0')}-${r.file}`;
      const orderedPath = path.join(orderedDir, orderedName);
      try {
        fs.copyFileSync(r.path, orderedPath);
        orderIdx++;
      } catch (e) { /* 忽略 */ }
    }
  }

  // 写入结果清单
  const manifest = {
    total: htmlFiles.length,
    success: successCount,
    failed: htmlFiles.length - successCount,
    files: results,
    png_dir: path.resolve(pngDir)
  };
  fs.writeFileSync(
    path.join(runDir, 'screenshot_manifest.json'),
    JSON.stringify(manifest, null, 2),
    'utf8'
  );

  console.log(`\n[Step4] 截图完成: ${successCount}/${htmlFiles.length} 成功`);
  console.log(`[Step4] PNG 输出目录: ${path.resolve(pngDir)}`);

  if (successCount < htmlFiles.length) {
    process.exit(1);
  }
})().catch(e => {
  console.error('[Step4] 致命错误:', e.message);
  process.exit(1);
});
