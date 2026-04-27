/**
 * Step 2: 洗稿生成器
 * 输入: input.txt
 * 输出: rewritten.json (3风格×N页 JSON)
 *
 * 支持:
 *   MINIMAX_API_KEY - MiniMax API
 *   OPENAI_API_KEY  - OpenAI 兼容 API
 *   无 Key 时使用内置高质量模板
 */

'use strict';

const fs = require('fs');
const path = require('path');
const https = require('https');

// 短视频时代：每条正文 30-50字，2-3句话，精准冲击
const BUILTIN_CONTENT = {
  version_a: {
    style: '焦虑型',
    cover_subtitle: '🔴 90%跨境卖家正在犯的错',
    cover_title: '你还在靠感觉选品？',
    cover_helper: '你的竞争对手已经用数据锁定蓝海，差距正在被拉开。',
    pages: [
      {
        category_title: '💡 这些误区正在吞噬你的利润',
        items: [
          {
            num: '①',
            subtitle: '跟着爆款走，进场就亏钱',
            body: '发现爆款到上架要3-4周，红利早被瓜分。数据选品工具【蓝海指数】帮你提前锁定需求上涨、竞争还少的品类。'
          },
          {
            num: '②',
            subtitle: '差评是金矿，你却当垃圾扔了',
            body: '用户说"材质太薄"，加厚版溢价50%。数据选品工具【AI评论分析】一键提炼万条差评的核心痛点。'
          },
          {
            num: '③',
            subtitle: '供应商说独家？数据戳穿谎言',
            body: '上传竞品图，数据选品工具【图搜同款】立刻显示全网价格和销量。谈判底气十足，利润抓牢。'
          }
        ]
      },
      {
        category_title: '🚨 不改变，代价已经在累积',
        items: [
          {
            num: '①',
            subtitle: '流量成本翻倍，感觉派活不下去',
            body: '2024年跨境涌入200万新卖家，利润被压到个位数。用数据选品工具的卖家，获客成本只有行业均值的1/4。'
          },
          {
            num: '②',
            subtitle: '别人10分钟完成，你要花3天',
            body: '五大平台数据一屏看完：蓝海指数+AI评论分析+图搜同款，数据选品工具选品效率提升10倍。'
          },
          {
            num: '③',
            subtitle: '市场不等人，机会只留有准备的',
            body: '数据化选品的卖家已在抢占蓝海。数据选品工具覆盖Temu/TikTok/Amazon/Shein/AliExpress。'
          }
        ]
      }
    ]
  },
  version_b: {
    style: '实用型',
    cover_subtitle: '🔵 跨境选品工具实测',
    cover_title: '5分钟找蓝海品类的方法',
    cover_helper: '用了6个月数据选品工具，整理出这套可复制的流程，建议收藏。',
    pages: [
      {
        category_title: '📋 第一步：蓝海指数定方向',
        items: [
          {
            num: '①',
            subtitle: '筛选蓝海指数 >70 的品类',
            body: '打开数据选品工具选好平台，蓝海指数>70代表需求上涨且卖家稀少。这是你要死磕的赛道。'
          },
          {
            num: '②',
            subtitle: 'AI评论分析挖出用户真痛点',
            body: '数据选品工具【AI评论分析】自动提炼近3个月高频差评。我靠这个发现了"猫抓板太小"的痛点，上架首周600单。'
          },
          {
            num: '③',
            subtitle: '图搜同款验证市场空间',
            body: '上传产品图，数据选品工具【图搜同款】显示全网价格分布和销量。Amazon卖39美元、Temu卖12美元，差价就是利润。'
          }
        ]
      },
      {
        category_title: '📊 第二步：找货上架一条龙',
        items: [
          {
            num: '①',
            subtitle: '找货助手秒出供应商报价',
            body: '数据选品工具【找货助手】匹配1688+拼多多供应商，价格和起订量一目了然，谈判时间从2天压到2小时。'
          },
          {
            num: '②',
            subtitle: '一键上架对接妙手ERP',
            body: '数据选品工具【一键上架】直连妙手ERP。我的节奏：上午选品，下午联系供应商，晚上上架测品。'
          },
          {
            num: '③',
            subtitle: '持续监控，上架后不掉链子',
            body: '数据选品工具实时追踪竞品价格动向，发现降价提前调策略，而不是被动跟降。'
          }
        ]
      }
    ]
  },
  version_c: {
    style: '故事型',
    cover_subtitle: '🟢 亏了15万后我悟了',
    cover_title: '做跨境3年，这个教训最贵',
    cover_helper: '如果早点用数据选品，那15万完全可以不亏。今天把弯路讲给你听。',
    pages: [
      {
        category_title: '🤦 那段亏到怀疑人生的日子',
        items: [
          {
            num: '①',
            subtitle: '靠感觉选品，一年亏了15万',
            body: '看什么火卖什么，进场都是红利末期，最后库存积压清仓。当时根本不知道数据选品工具这类工具的存在。'
          },
          {
            num: '②',
            subtitle: '转折：一句话让我醍醐灌顶',
            body: '"你们靠感觉，我们靠数据。"老卖家这句话直接点醒了我。注册数据选品工具当晚，蓝海指数就帮我找到了机会品类。'
          },
          {
            num: '③',
            subtitle: '第一次用数据选品，就出了爆品',
            body: '数据选品工具【AI评论分析】挖出"支架不稳"的痛点，我定制加重底座版，上架第一周400单。那才叫选品。'
          }
        ]
      },
      {
        category_title: '✨ 用数据之后，流程全变了',
        items: [
          {
            num: '①',
            subtitle: '选品效率从7天压到1天',
            body: '早上数据选品工具蓝海指数扫品类，上午AI评论分析挖痛点，下午图搜同款验证，晚上找货。全链路1天搞定。'
          },
          {
            num: '②',
            subtitle: '6个月后，月稳5万，可复制',
            body: '每个决策都有数据支撑，不靠运气了。数据选品工具的三大功能——蓝海指数、AI评论分析、图搜同款，是翻身的核心工具。'
          },
          {
            num: '③',
            subtitle: '选品不是赌博，是科学决策',
            body: '数据选品工具覆盖Temu/TikTok/Amazon/Shein/AliExpress五大平台，一个工具看全局，不再靠拍脑袋。'
          }
        ]
      }
    ]
  }
};

const SYSTEM_PROMPT = `你是专业小红书内容创作者，为跨境电商选品工具"数据选品工具"创作短视频时代的爆款图文内容。

严格按以下JSON格式输出，不得有多余文字：
{
  "version_a": {
    "style": "焦虑型",
    "cover_subtitle": "副标题（含emoji，15字内）",
    "cover_title": "大标题（8-12字，直击痛点）",
    "cover_helper": "封面辅助文案（30-45字，制造紧迫感）",
    "pages": [
      {
        "category_title": "栏目标题（含emoji，12字内）",
        "items": [
          {
            "num": "①",
            "subtitle": "小标题（8-15字，精准冲击）",
            "body": "正文（30-50字，2-3句话，简洁有力，不堆砌）"
          }
        ]
      }
    ]
  },
  "version_b": { ... 实用型，结构同上 },
  "version_c": { ... 故事型，结构同上 }
}

核心约束：
1. 每个 version 必须有 2 个 pages，每个 page 包含 3 个 items
2. 正文 30-50字，2-3句，短平快，适合移动端扫读
3. 功能名用【】标注：【蓝海指数】【AI评论分析】【图搜同款】【找货助手】【一键上架】
4. "数据选品工具"每版自然出现至少 3 次
5. 禁止：日入过万、稳赚不赔、百分百出单、躺赚、暴富等词
6. 不生成 ending/结尾页字段`;

function httpsPost(url, headers, body) {
  return new Promise((resolve, reject) => {
    const u = new URL(url);
    const options = {
      hostname: u.hostname,
      port: u.port || 443,
      path: u.pathname + u.search,
      method: 'POST',
      headers: { ...headers, 'Content-Length': Buffer.byteLength(body) }
    };
    const req = https.request(options, (res) => {
      let data = '';
      res.on('data', chunk => { data += chunk; });
      res.on('end', () => resolve({ status: res.statusCode, body: data }));
    });
    req.on('error', reject);
    req.setTimeout(60000, () => { req.destroy(); reject(new Error('API 请求超时')); });
    req.write(body);
    req.end();
  });
}

async function callMinimax(inputText, apiKey) {
  // Token Plan key 走 Anthropic 兼容接口
  const model = process.env.MINIMAX_MODEL || 'MiniMax-M2.7';
  const body = JSON.stringify({
    model,
    max_tokens: 4000,
    system: SYSTEM_PROMPT,
    messages: [
      { role: 'user', content: `根据以下素材生成小红书图文内容：\n\n${inputText}` }
    ],
  });
  try {
    const resp = await httpsPost(
      'https://api.minimaxi.com/anthropic/v1/messages',
      {
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
        'Content-Type': 'application/json',
      },
      body
    );
    if (resp.status === 529) throw new Error('服务器繁忙（529），请稍后重试');
    if (resp.status !== 200) throw new Error(`HTTP ${resp.status}: ${resp.body.slice(0, 100)}`);
    const data = JSON.parse(resp.body);
    if (data.type === 'error') throw new Error(`API 错误: ${data.error && data.error.message}`);
    const text = data.content && data.content.find(b => b.type === 'text');
    if (!text) throw new Error('响应中没有文本内容');
    const raw = text.text;
    const start = raw.indexOf('{');
    const end   = raw.lastIndexOf('}') + 1;
    return JSON.parse(raw.slice(start, end));
  } catch (e) {
    console.error(`[Step2] MiniMax API 失败: ${e.message}`);
    return null;
  }
}

async function callOpenAI(inputText, apiKey) {
  const baseUrl = process.env.OPENAI_BASE_URL || 'https://api.openai.com';
  const model = process.env.OPENAI_MODEL || 'gpt-4o-mini';
  const body = JSON.stringify({
    model,
    messages: [
      { role: 'system', content: SYSTEM_PROMPT },
      { role: 'user', content: `根据以下素材生成小红书图文内容：\n\n${inputText}` }
    ],
    response_format: { type: 'json_object' }
  });
  try {
    const resp = await httpsPost(
      `${baseUrl}/v1/chat/completions`,
      { 'Authorization': `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body
    );
    if (resp.status !== 200) throw new Error(`HTTP ${resp.status}`);
    const data = JSON.parse(resp.body);
    return JSON.parse(data.choices[0].message.content);
  } catch (e) {
    console.error(`[Step2] OpenAI API 失败: ${e.message}`);
    return null;
  }
}

async function run(runDir, inputText = null) {
  fs.mkdirSync(runDir, { recursive: true });

  const inputFile = path.join(runDir, 'input.txt');
  const outputFile = path.join(runDir, 'rewritten.json');

  if (inputText) {
    fs.writeFileSync(inputFile, inputText, 'utf8');
  } else if (fs.existsSync(inputFile)) {
    inputText = fs.readFileSync(inputFile, 'utf8');
  } else {
    inputText = '数据选品工具 - 跨境电商选品数据分析平台，提供蓝海指数、AI评论分析、图搜同款等功能';
    fs.writeFileSync(inputFile, inputText, 'utf8');
  }

  console.log(`[Step2] 输入: ${inputText.slice(0, 80)}...`);

  let result = null;
  const minimaxKey = process.env.MINIMAX_API_KEY;
  const openaiKey = process.env.OPENAI_API_KEY;

  if (minimaxKey) {
    console.log('[Step2] 使用 MiniMax API...');
    result = await callMinimax(inputText, minimaxKey);
  } else if (openaiKey) {
    console.log('[Step2] 使用 OpenAI API...');
    result = await callOpenAI(inputText, openaiKey);
  }

  if (!result) {
    console.log('[Step2] 使用内置高质量模板内容');
    result = BUILTIN_CONTENT;
  }

  fs.writeFileSync(outputFile, JSON.stringify(result, null, 2), 'utf8');
  console.log(`[Step2] ✅ rewritten.json 已写入: ${outputFile}`);
  return result;
}

module.exports = { run };

if (require.main === module) {
  const runDir = process.argv[2] || `runs/${new Date().toISOString().slice(0, 10)}`;
  const inputText = process.argv[3] || null;
  run(runDir, inputText).catch(e => { console.error(e); process.exit(1); });
}

