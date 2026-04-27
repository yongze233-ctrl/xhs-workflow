'use strict';
const fs = require('fs');
const filePath = require('path').join(__dirname, 'step3_html_renderer.js');
let content = fs.readFileSync(filePath, 'utf8');

// 1. Fix HIGHLIGHT_KEYWORDS
content = content.replace(
  /const HIGHLIGHT_KEYWORDS = \[[\s\S]*?\];/,
  `const HIGHLIGHT_KEYWORDS = [
  '数据选品工具', 'AI评论分析', '蓝海指数', '找货助手', '销量预测', '竞争度',
];`
);

// 2. Fix broken line 15: remove the broken pre-scan regex replace
//    Pattern matches: let result = text.replace(/<anything>/g, ...);
content = content.replace(
  /let result = text\.replace\(\/[^/]*\/g[^;]*;\n/,
  'let result = text;\n'
);

fs.writeFileSync(filePath, content, 'utf8');
console.log('Saved. Validating syntax...');

// Quick syntax check
try {
  require(filePath);
  console.log('✅ Syntax OK');
} catch(e) {
  console.error('❌ Syntax error:', e.message);
}

