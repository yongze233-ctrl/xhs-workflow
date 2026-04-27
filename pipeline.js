/**
 * 数据选品工具小红书图文工作流 - 主流水线 (Node.js 版)
 *
 * 用法:
 *   node pipeline.js                               # 内置模板
 *   node pipeline.js --url <URL>                   # 抓取网页作为素材
 *   node pipeline.js --input "你的产品文案"         # 直接指定文案
 *   node pipeline.js --run-dir runs/custom         # 指定输出目录
 *   node pipeline.js --skip-step1                  # 跳过抓取（复用 input.txt）
 *   node pipeline.js --skip-step2                  # 跳过洗稿（复用 rewritten.json）
 *   node pipeline.js --skip-screenshot             # 只生成 HTML
 */

'use strict';

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const SCRIPT_DIR = __dirname;

// 解析命令行参数
const args = process.argv.slice(2);
const getArg = (name, def) => { const i = args.indexOf(name); return i !== -1 && i + 1 < args.length ? args[i + 1] : def; };
const hasFlag = name => args.includes(name);

const TODAY = new Date().toISOString().slice(0, 10);
const runDirArg = getArg('--run-dir', `runs/${TODAY}`);
const urlArg = getArg('--url', null);
const inputText = getArg('--input', null);
const skipStep1 = hasFlag('--skip-step1');
const skipStep2 = hasFlag('--skip-step2');
const skipScreenshot = hasFlag('--skip-screenshot');
const maxRetries = parseInt(getArg('--max-retries', '3'), 10);

const runDir = path.resolve(SCRIPT_DIR, runDirArg);

const workflowDir = path.resolve(SCRIPT_DIR, '..', 'jijingyun-workflow');
const nodeModulesBin = path.join(workflowDir, 'node_modules', '.bin');
const workflowNodeModules = path.join(workflowDir, 'node_modules');

// 加载各步骤模块
const step1 = require('./step1_scraper');
const step2 = require('./step2_rewriter');
const step3 = require('./step3_html_renderer');
const step4Script = path.join(SCRIPT_DIR, 'step4_screenshot.js');
const step5 = require('./step5_reviewer');

function runScreenshot() {
  const env = { ...process.env };
  if (fs.existsSync(workflowNodeModules)) {
    env.NODE_PATH = workflowNodeModules;
    if (fs.existsSync(nodeModulesBin)) {
      env.PATH = nodeModulesBin + path.delimiter + (env.PATH || '');
    }
  }
  console.log('[Pipeline] 执行 Playwright 截图...');
  try {
    execFileSync(process.execPath, ['--require', 'module', step4Script, runDir], {
      cwd: workflowDir,
      env,
      stdio: 'inherit',
      timeout: 300000
    });
    return true;
  } catch (e) {
    console.error(`[Pipeline] ❌ 截图失败: ${e.message}`);
    return false;
  }
}

function printSummary() {
  const pngDir = path.join(runDir, 'png');
  const htmlDir = path.join(runDir, 'html');

  console.log('\n' + '='.repeat(60));
  console.log('  数据选品工具小红书图文工作流 - 输出摘要');
  console.log('='.repeat(60));
  console.log(`  运行目录: ${runDir}`);

  if (fs.existsSync(htmlDir)) {
    const cnt = fs.readdirSync(htmlDir).filter(f => f.endsWith('.html')).length;
    console.log(`  HTML 文件: ${cnt} 个`);
  }

  if (fs.existsSync(pngDir)) {
    const all = fs.readdirSync(pngDir).filter(f => f.endsWith('.png'));
    const orig = all.filter(f => !/^\d+-/.test(f));
    const ordered = all.filter(f => /^\d+-/.test(f));
    console.log(`  PNG 文件:  ${orig.length} 个（另有 ${ordered.length} 个顺序编号版）`);
    console.log('');
    for (const [prefix, label] of [['anxiety', '焦虑型'], ['practical', '实用型'], ['story', '故事型']]) {
      const catFiles = orig.filter(f => f.startsWith(prefix)).sort();
      if (catFiles.length) {
        console.log(`    【${label}】${catFiles.length} 页: ${catFiles.join(', ')}`);
      }
    }
  }

  const reviewFile = path.join(runDir, 'review_report.json');
  if (fs.existsSync(reviewFile)) {
    const report = JSON.parse(fs.readFileSync(reviewFile, 'utf8'));
    const status = report.overall_passed ? '✅ 全部通过' : '⚠️ 有问题（见 review_report.json）';
    console.log(`\n  审查结果: ${status}`);
  }

  console.log('='.repeat(60));
  console.log(`\n  📁 PNG 目录: ${pngDir}`);
  console.log('  下一步: 扫码登录后运行 sau xiaohongshu upload-note 发布\n');
}

async function main() {
  fs.mkdirSync(runDir, { recursive: true });

  console.log('\n' + '='.repeat(60));
  console.log('  数据选品工具图文工作流启动');
  console.log(`  输出目录: ${runDir}`);
  if (urlArg) console.log(`  抓取 URL: ${urlArg}`);
  console.log('='.repeat(60) + '\n');

  // ── Step 1: 抓取网页 ──
  if (urlArg && !skipStep1) {
    console.log('[Pipeline] ── Step 1: 网页抓取 ──');
    await step1.run(urlArg, runDir);
  } else if (skipStep1) {
    console.log('[Pipeline] ── Step 1: 跳过 ──');
  } else if (!inputText) {
    console.log('[Pipeline] ── Step 1: 无 URL，跳过 ──');
  }

  // ── Step 2: 洗稿 ──
  if (!skipStep2) {
    console.log('\n[Pipeline] ── Step 2: 洗稿生成 ──');
    await step2.run(runDir, inputText);
  } else {
    const jsonFile = path.join(runDir, 'rewritten.json');
    if (!fs.existsSync(jsonFile)) {
      console.error('[Pipeline] ❌ --skip-step2 但 rewritten.json 不存在');
      process.exit(1);
    }
    console.log('[Pipeline] ── Step 2: 跳过（复用已有 rewritten.json）──');
  }

  // ── Step 3 + 4 + 5: 渲染 → 截图 → 审查（循环重试）──
  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    if (attempt > 1) console.log(`\n[Pipeline] ── 第 ${attempt} 次重试 ──`);

    console.log(`\n[Pipeline] ── Step 3: HTML 渲染（第${attempt}次）──`);
    step3.run(runDir);

    if (!skipScreenshot) {
      console.log(`\n[Pipeline] ── Step 4: Playwright 截图（第${attempt}次）──`);
      const ok = runScreenshot();
      if (!ok) console.log('[Pipeline] ⚠️  截图步骤有错误，继续审查...');
    } else {
      console.log('[Pipeline] ── Step 4: 跳过截图 ──');
    }

    console.log(`\n[Pipeline] ── Step 5: 审查（第${attempt}次）──`);
    const report = step5.run(runDir);

    if (report.overall_passed) {
      console.log(`\n[Pipeline] ✅ 第 ${attempt} 次审查通过！`);
      break;
    } else if (attempt < maxRetries) {
      console.log(`\n[Pipeline] 准备第 ${attempt + 1} 次重跑...`);
    } else {
      console.log(`\n[Pipeline] ⚠️  已达最大重试次数 (${maxRetries})，输出当前结果`);
    }
  }

  printSummary();
}

main().catch(e => {
  console.error('[Pipeline] 致命错误:', e.message);
  process.exit(1);
});

