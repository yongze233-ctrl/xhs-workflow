/**
 * Step 5: 审查器
 * 对生成的 HTML 和 PNG 进行 8 项质量检查
 */

'use strict';

const fs = require('fs');
const path = require('path');

function checkHtmlPage(htmlPath) {
  const content = fs.readFileSync(htmlPath, 'utf8');
  const fileName = path.basename(htmlPath);
  const issues = [];
  const warnings = [];

  // 检查 1: 背景色
  if (!content.includes('#F5F0E8') && !content.includes('#f5f0e8')) {
    issues.push('背景色未使用规范的 #F5F0E8');
  }

  // 检查 2: 标题高亮色
  if (!content.includes('#FFF3C4') && !content.includes('#fff3c4')) {
    issues.push('未找到标题高亮色 #FFF3C4');
  }

  // 检查 3: 字体大小（装饰性角标允许最低 24px，正文/标题不得低于 30px）
  const fontSizeMatches = [...content.matchAll(/font-size:\s*(\d+)px/g)];
  const fontSizes = fontSizeMatches.map(m => parseInt(m[1]));
  if (fontSizes.length > 0 && Math.min(...fontSizes) < 24) {
    issues.push(`发现字体大小 ${Math.min(...fontSizes)}px < 24px`);
  }

  // 检查 4: 品牌露出
  const brandCount = (content.match(/数据选品工具/g) || []).length;
  if (brandCount < 1) {
    warnings.push('当前页无"数据选品工具"品牌露出');
  }

  // 检查 5: 封面标题字号 ≥ 80px
  if (fileName.includes('_cover')) {
    if (!content.includes('84px') && !content.includes('88px') && !content.includes('80px')) {
      warnings.push('封面标题字号可能不足 80px');
    }
  }

  // 检查 6: 序号元素存在
  const hasNumCircle = content.includes('num-circle');
  const hasNumChars = /[①②③④⑤]/.test(content);
  if (!hasNumCircle && !hasNumChars && !fileName.includes('_cover') && !fileName.includes('_ending')) {
    warnings.push('未找到序号样式元素');
  }

  // 检查 7: 页面尺寸
  if (!content.includes('1080px') || (!content.includes('1920px'))) {
    issues.push('页面尺寸未设置为 1080×1920px');
  }

  // 检查 8: HTML 结构里必须有 .content-wrapper 或 .cover-wrapper 元素（不只是 CSS 定义）
  const hasContentWrapperEl = /class="content-wrapper"/.test(content);
  const hasCoverWrapperEl   = /class="cover-wrapper"/.test(content);
  if (!hasContentWrapperEl && !hasCoverWrapperEl) {
    issues.push('HTML 中缺少 .content-wrapper / .cover-wrapper 元素，padding 不会生效');
  }

  // 检查 9: 主容器 padding 值不得小于 64px（防止顶边）
  const wrapperPadRe = /\.(content-wrapper|cover-wrapper)\s*\{([^}]*)padding:\s*([\d]+)px([^}]*)\}/gs;
  for (const m of content.matchAll(wrapperPadRe)) {
    const nums = m[3].trim().split(/\s+/).map(Number).filter(n => n > 0);
    const allNums = [Number(m[3]), ...nums].filter(n => n > 0);
    if (allNums.length > 0 && Math.min(...allNums) < 64) {
      issues.push(`主容器 padding 值 ${Math.min(...allNums)}px < 64px，可能导致顶边`);
    }
  }

  return {
    file: fileName,
    issues,
    warnings,
    passed: issues.length === 0
  };
}

function checkVersionBrandCount(runDir, shortName) {
  const htmlDir = path.join(runDir, 'html');
  let totalCount = 0;

  if (!fs.existsSync(htmlDir)) return { version: shortName, brand_count: 0, passed: false };

  const files = fs.readdirSync(htmlDir).filter(f => f.startsWith(shortName) && f.endsWith('.html'));
  for (const f of files) {
    const content = fs.readFileSync(path.join(htmlDir, f), 'utf8');
    // 提取可见文本（排除CSS）
    const bodyMatch = content.match(/<body>([\s\S]*)<\/body>/);
    if (bodyMatch) {
      const bodyText = bodyMatch[1].replace(/<[^>]+>/g, '');
      totalCount += (bodyText.match(/数据选品工具/g) || []).length;
    }
  }

  return {
    version: shortName,
    brand_count: totalCount,
    passed: totalCount >= 3
  };
}

/**
 * 读取 PNG 的 IHDR 块，获取实际宽高
 * PNG 文件结构: 8字节签名 + chunks(4B长度+4B类型+数据+4B CRC)
 * IHDR 是第一个 chunk，数据前4字节=宽，后4字节=高
 */
function readPngDimensions(filePath) {
  try {
    const fd = fs.openSync(filePath, 'r');
    const buf = Buffer.alloc(24);
    fs.readSync(fd, buf, 0, 24, 0);
    fs.closeSync(fd);
    // offset 8: chunk length(4) + 'IHDR'(4) + width(4) + height(4)
    const width = buf.readUInt32BE(16);
    const height = buf.readUInt32BE(20);
    return { width, height };
  } catch (e) {
    return null;
  }
}

function checkPngFiles(runDir) {
  const pngDir = path.join(runDir, 'png');
  if (!fs.existsSync(pngDir)) return [{ error: 'png目录不存在' }];

  const PNG_SIG = Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]);

  return fs.readdirSync(pngDir)
    .filter(f => f.endsWith('.png') && !/^\d+-/.test(f))
    .sort()
    .map(f => {
      const fullPath = path.join(pngDir, f);
      const stat = fs.statSync(fullPath);
      const sizeKb = stat.size / 1024;
      const issues = [];

      // 验证 PNG 格式
      const fd = fs.openSync(fullPath, 'r');
      const header = Buffer.alloc(8);
      fs.readSync(fd, header, 0, 8, 0);
      fs.closeSync(fd);
      const isValidPng = header.equals(PNG_SIG);

      if (!isValidPng) issues.push('不是有效的PNG文件');
      if (sizeKb < 50) issues.push(`文件过小(${sizeKb.toFixed(0)}KB)，可能渲染异常`);
      if (sizeKb > 8000) issues.push(`文件过大(${sizeKb.toFixed(0)}KB)`);

      // 验证尺寸
      const dims = readPngDimensions(fullPath);
      if (dims) {
        if (dims.width !== 1080) issues.push(`宽度 ${dims.width}px ≠ 1080px`);
        if (dims.height !== 1920) issues.push(`高度 ${dims.height}px ≠ 1920px`);
      }

      return { file: f, size_kb: Math.round(sizeKb * 10) / 10, dims, issues, passed: issues.length === 0 && isValidPng };
    });
}

function checkTextQuality(runDir) {
  const jsonFile = path.join(runDir, 'rewritten.json');
  if (!fs.existsSync(jsonFile)) return { error: 'rewritten.json不存在', passed: false };

  const data = JSON.parse(fs.readFileSync(jsonFile, 'utf8'));
  const issues = [];
  const BANNED = ['日入过万', '稳赚不赔', '百分百出单', '躺赚', '暴富'];
  const VERSION_STYLES = { version_a: '焦虑型', version_b: '实用型', version_c: '故事型' };

  for (const [verKey, styleName] of Object.entries(VERSION_STYLES)) {
    const ver = data[verKey];
    if (!ver) { issues.push(`${verKey} 缺失`); continue; }

    // 品牌露出
    const allText = JSON.stringify(ver);
    const brandCnt = (allText.match(/数据选品工具/g) || []).length;
    if (brandCnt < 3) issues.push(`${styleName}: 数据选品工具仅出现${brandCnt}次(要求≥3)`);

    // 正文长度（短视频风格，30-50字为合理范围）
    (ver.pages || []).forEach((page, pi) => {
      (page.items || []).forEach((item, ii) => {
        if ((item.body || '').length < 20) {
          issues.push(`${styleName} 第${pi+1}页第${ii+1}条正文过短(${item.body.length}字)`);
        }
      });
    });

    // 禁用词
    BANNED.forEach(word => {
      if (allText.includes(word)) issues.push(`${styleName} 包含禁用词: ${word}`);
    });
  }

  return { issues, passed: issues.length === 0 };
}

function run(runDir) {
  const htmlDir = path.join(runDir, 'html');
  console.log('[Step5] 开始审查...');

  const report = {
    run_dir: runDir,
    html_checks: [],
    brand_checks: [],
    png_checks: [],
    text_quality: {},
    overall_passed: false,
    summary: []
  };

  // 1. HTML 页面检查
  if (fs.existsSync(htmlDir)) {
    const htmlFiles = fs.readdirSync(htmlDir).filter(f => f.endsWith('.html')).sort();
    for (const f of htmlFiles) {
      const result = checkHtmlPage(path.join(htmlDir, f));
      report.html_checks.push(result);
      const s = result.passed ? '✅' : '❌';
      console.log(`[Step5] ${s} HTML: ${result.file}`);
      result.issues.forEach(i => console.log(`        ⚠️  ${i}`));
      result.warnings.forEach(w => console.log(`        💡 ${w}`));
    }
  }

  // 2. 品牌露出检查
  for (const sn of ['anxiety', 'practical', 'story']) {
    if (fs.existsSync(htmlDir) && fs.readdirSync(htmlDir).some(f => f.startsWith(sn))) {
      const result = checkVersionBrandCount(runDir, sn);
      report.brand_checks.push(result);
      const s = result.passed ? '✅' : '❌';
      console.log(`[Step5] ${s} 品牌[${sn}]: ${result.brand_count}次(要求≥3)`);
    }
  }

  // 3. PNG 检查
  const pngResults = checkPngFiles(runDir);
  report.png_checks = pngResults;
  for (const r of pngResults) {
    if (r.error) { console.log(`[Step5] ⚠️  PNG: ${r.error}`); continue; }
    const s = r.passed ? '✅' : '❌';
    console.log(`[Step5] ${s} PNG: ${r.file} (${r.size_kb}KB)`);
    r.issues.forEach(i => console.log(`        ⚠️  ${i}`));
  }

  // 4. 文本质量
  const textResult = checkTextQuality(runDir);
  report.text_quality = textResult;
  const ts = textResult.passed ? '✅' : '❌';
  console.log(`[Step5] ${ts} 文本质量`);
  (textResult.issues || []).forEach(i => console.log(`        ⚠️  ${i}`));

  // 汇总
  const htmlPassed = report.html_checks.every(r => r.passed);
  const brandPassed = report.brand_checks.every(r => r.passed);
  const pngPassed = report.png_checks.filter(r => !r.error).every(r => r.passed);
  const textPassed = textResult.passed;

  report.overall_passed = htmlPassed && brandPassed && textPassed;
  // PNG 检查可选（可能没有运行截图）
  if (report.png_checks.length > 0 && !pngPassed) {
    report.overall_passed = false;
  }

  const summary = [];
  if (!htmlPassed) summary.push('HTML页面有问题');
  if (!brandPassed) summary.push('品牌露出不足');
  if (report.png_checks.length > 0 && !pngPassed) summary.push('PNG文件异常');
  if (!textPassed) summary.push('文本质量问题');
  report.summary = summary;

  if (report.overall_passed) {
    console.log('\n[Step5] 🎉 全部审查通过！');
  } else {
    console.log(`\n[Step5] ⚠️  审查发现: ${summary.join(' | ') || '见详情'}`);
  }

  const reportPath = path.join(runDir, 'review_report.json');
  fs.writeFileSync(reportPath, JSON.stringify(report, null, 2), 'utf8');
  console.log(`[Step5] 报告: ${reportPath}`);

  return report;
}

module.exports = { run };

if (require.main === module) {
  const runDir = process.argv[2] || `runs/${new Date().toISOString().slice(0, 10)}`;
  run(runDir);
}

