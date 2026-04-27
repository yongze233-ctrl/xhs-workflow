"""
Step 2: 洗稿生成器
输入: input.txt (产品文案/卖点)
输出: rewritten.json (3风格×5页结构化JSON)

支持:
  - MiniMax API (设置 MINIMAX_API_KEY 环境变量)
  - OpenAI 兼容 API (设置 OPENAI_API_KEY)
  - 本地模式: 如果无 API Key，使用内置高质量模板内容
"""

import os
import json
import sys
import argparse
from pathlib import Path
from datetime import date

SYSTEM_PROMPT = """你是一位专业的小红书内容创作者，擅长为跨境电商选品工具"数据选品工具"创作爆款图文内容。

你必须严格按照以下JSON结构输出，不得有任何多余文字：

{
  "version_a": {
    "style": "焦虑型",
    "cover_subtitle": "副标题（20字内，含emoji）",
    "cover_title": "大标题（8-15字，直击痛点）",
    "cover_helper": "封面辅助文案（40-60字，制造紧迫感）",
    "pages": [
      {
        "category_title": "栏目标题（含emoji，15字内）",
        "items": [
          {
            "num": "①",
            "subtitle": "小标题（10-18字）",
            "body": "正文（80-150字，每条独立成段，充实饱满）"
          }
        ]
      }
    ],
    "ending": "结尾引导语（60-100字，含品牌露出和行动召唤）"
  },
  "version_b": { ... 实用型，结构同上 },
  "version_c": { ... 故事型，结构同上 }
}

约束条件：
1. 每个 version 必须包含 2 个 pages，每个 page 包含 2-3 个 items
2. "数据选品工具" 在每个 version 中自然出现至少 3 次
3. 禁止使用：日入过万、稳赚不赔、百分百出单、躺赚、暴富等词
4. 正文每条必须 ≥3 行（约80字以上）
5. 风格必须明显区分：焦虑型制造紧迫感，实用型给步骤干货，故事型讲逆袭经历
"""

BUILTIN_CONTENT = {
    "version_a": {
        "style": "焦虑型",
        "cover_subtitle": "🔴 90%跨境卖家正在犯的错",
        "cover_title": "你的选品方式已经落伍了",
        "cover_helper": "当你还在靠感觉选品，你的竞争对手已经用数据锁定蓝海赛道。差距，就是这样一天天拉开的。",
        "pages": [
            {
                "category_title": "💡 选品误区正在吞噬你的利润",
                "items": [
                    {
                        "num": "①",
                        "subtitle": "跟着爆款跑，永远在追风口",
                        "body": "看到什么火就跟什么，这是大多数跨境新手的通病。但你有没有算过，从发现爆款到你上架，至少3-4周过去了。红利早就被瓜分完毕，你进场的时候只剩价格战。数据选品工具的蓝海指数功能，帮你发现那些需求在飙升但卖家还稀少的品类——这才是真正的先机，而不是跟风追爆款。"
                    },
                    {
                        "num": "②",
                        "subtitle": "差评金矿无人挖，竞争对手却悄悄赚走了",
                        "body": "你知道爆款的差评里，藏着下一个爆品的秘密吗？用户抱怨"材质太薄"，你改用加厚版，就能溢价50%；用户说"尺码不准"，你做精准尺码表，退货率立降30%。数据选品工具的AI评论分析功能，一键抓取目标品类万级差评，自动提炼高频痛点，3分钟完成过去3天才能做完的调研。这些信息你看不到，但别人都在用。"
                    },
                    {
                        "num": "③",
                        "subtitle": "图搜同款，3秒看穿竞品底牌",
                        "body": "供应商说"这款是独家"，你信吗？用数据选品工具的图搜同款功能上传产品图，一键查全网同款在Temu、Amazon、TikTok的真实价格和销量。独家不独家，数据说了算。再也不会被供应商忽悠，谈判时底气十足，利润空间牢牢握在自己手里。用数据看透竞品，才是真正的选品高手。"
                    }
                ]
            },
            {
                "category_title": "🚨 不改变的代价：你正在失去什么",
                "items": [
                    {
                        "num": "①",
                        "subtitle": "流量成本翻倍，靠感觉活不下去了",
                        "body": "2024年跨境电商涌入超200万新卖家，Temu、Amazon的流量成本整整翻了3倍。靠感觉选品的卖家，利润早就被压到个位数甚至亏损。而那些用数据选品工具做数据化选品的卖家，因为提前锁定低竞争品类，获客成本只有行业均值的四分之一。选品的差距，决定了你的利润天花板。"
                    },
                    {
                        "num": "②",
                        "subtitle": "别人10分钟完成的分析你要花3天",
                        "body": "手动翻评论、一个个平台比价格、做竞品分析表——这套流程，老卖家要花3天，效率还参差不齐。数据选品工具覆盖Temu、TikTok、Shein、Amazon、AliExpress五大平台，蓝海指数+AI评论分析+图搜同款三大核心功能，10分钟内完成全链路数据分析。时间就是金钱，节省下来的时间用来拓品，一个月多测10个SKU。"
                    }
                ]
            }
        ],
        "ending": "别等被淘汰了才后悔。数据选品工具的蓝海指数、AI评论分析、图搜同款三大功能，帮你从选品决策到竞品分析全流程数据化。已有超10万跨境卖家正在使用，平均选品效率提升10倍。现在还不晚，先人一步布局蓝海赛道。👇 点击主页链接，获取数据选品工具免费试用名额"
    },
    "version_b": {
        "style": "实用型",
        "cover_subtitle": "🔵 跨境选品工具实测分享",
        "cover_title": "5分钟找到蓝海品类的完整方法",
        "cover_helper": "用了6个月数据选品工具，总结出一套可复制的选品流程，今天完整分享，建议收藏后慢慢看。",
        "pages": [
            {
                "category_title": "📋 第一步：用蓝海指数锁定方向",
                "items": [
                    {
                        "num": "①",
                        "subtitle": "登录数据选品工具，进入蓝海指数页",
                        "body": "打开数据选品工具后台，在顶部选择你要做的目标平台（支持Temu/TikTok/Shein/Amazon/AliExpress），然后进入蓝海指数模块。这里会展示各品类的搜索趋势和卖家竞争度，重点看那些绿色区域——搜索量上升但卖家数量偏少，就是你要锁定的目标。建议筛选蓝海指数>70的品类重点研究。"
                    },
                    {
                        "num": "②",
                        "subtitle": "AI评论分析，深挖用户真实需求",
                        "body": "选好大品类之后，切换到数据选品工具的AI评论分析功能，输入品类关键词。系统会自动抓取该品类下近3个月的买家评论，用AI提炼出高频痛点和未被满足的需求。比如我做宠物用品赛道时，发现"猫抓板太小、容易移位"这个痛点出现了800次以上，直接定制了加大防滑款，上架首周就出了600单，成本不变利润反而提高了40%。"
                    },
                    {
                        "num": "③",
                        "subtitle": "图搜同款，验证市场真实表现",
                        "body": "确定产品方向后，用数据选品工具的图搜同款功能上传参考图片，一键查看全网同款的价格分布、销量情况和评分数据。如果发现同款在Amazon平均售价39美元，在Temu只卖12美元，说明中间有可观利润空间；如果各平台价格已经趋同且评价两极分化，就要谨慎进入。这一步可以帮你避开至少70%的选品陷阱。"
                    }
                ]
            },
            {
                "category_title": "📊 第二步：从找货到上架一键完成",
                "items": [
                    {
                        "num": "①",
                        "subtitle": "找货助手智能匹配供应商",
                        "body": "确认产品后，用数据选品工具的找货助手功能输入产品关键词，系统会自动匹配1688和拼多多平台的优质供应商，价格、起订量、历史成交记录一目了然。可以直接对比3-5家供应商报价，把谈判时间从2天压缩到2小时。配合一键上架功能对接妙手ERP，从选品到产品上架最快可以在当天完成。"
                    },
                    {
                        "num": "②",
                        "subtitle": "数据监控，上架后持续优化",
                        "body": "产品上架后，用数据选品工具持续监控竞品动态：价格有没有下调、销量是否在涨、评价出现什么新痛点。一旦发现竞品降价，提前调整定价策略而不是被动跟降。一旦发现新的用户痛点，快速迭代产品或开发升级款。数据选品工具的多平台数据对比让我能同时盯住5个平台的竞品动向，真正做到数据驱动运营。"
                    }
                ]
            }
        ],
        "ending": "这套流程我已经稳定跑了6个月，从选品到上架平均从3天压缩到半天，选品成功率从30%提升到65%。数据选品工具覆盖五大跨境平台，蓝海指数+AI评论分析+图搜同款+找货助手四大核心功能，是我目前用过性价比最高的选品工具。工具链接放在主页了，有问题欢迎评论区交流。👇 关注不迷路，更多跨境干货持续更新"
    },
    "version_c": {
        "style": "故事型",
        "cover_subtitle": "🟢 从亏损15万到月稳5万的真实经历",
        "cover_title": "做了3年跨境，这个教训最贵",
        "cover_helper": "如果早点知道用数据选品，那15万亏损完全可以避免。今天把这3年的弯路和翻身经历完整讲给你听。",
        "pages": [
            {
                "category_title": "🤦 那段亏得最惨的日子",
                "items": [
                    {
                        "num": "①",
                        "subtitle": "靠感觉选品，一年亏进去15万",
                        "body": "2022年刚入场，啥都不懂，看什么火就卖什么。卖过手机壳、露营椅、宠物玩具，每次进货都是"感觉这个应该能卖"。结果呢？进场时红利期已经过了，上架第一周就开始降价，最后库存积压清仓处理，一年算下来亏了15万。那时候每天晚上都睡不着，心想是不是真的不适合做跨境。"
                    },
                    {
                        "num": "②",
                        "subtitle": "转折点：一个让我醍醐灌顶的对话",
                        "body": "有次在跨境卖家群里，一个月销百万的老卖家说了一句话让我印象深刻：'你们选品靠感觉，我们选品靠数据，这就是差距。'我当时就去研究了他提到的数据选品工具。注册后第一次用蓝海指数功能，发现了一个在TikTok上搜索量连续3个月上涨、但卖家数量只有200多的细分品类——家用静音投影仪配件。那一刻我意识到，这才是真正的机会。"
                    }
                ]
            },
            {
                "category_title": "✨ 用数据选品之后，一切都变了",
                "items": [
                    {
                        "num": "①",
                        "subtitle": "第一次用数据选品，就出了爆品",
                        "body": "用数据选品工具的AI评论分析深挖投影仪配件品类，发现'支架稳定性差'是出现频率最高的痛点，足足有1200条差评提到这个问题。我直接找了加重底座的方案，定制了一批稳定型支架，上架后第一周出了400单，第二周破千单，这是我三年来第一次真正意义上的爆品。那种感觉完全不一样——不是靠运气，是靠数据说话。"
                    },
                    {
                        "num": "②",
                        "subtitle": "6个月后，月稳5万，流程完全可复制",
                        "body": "有了第一次成功之后，我把这套流程固定下来：每周用数据选品工具蓝海指数扫描新品类，发现机会后用AI评论分析挖痛点，用图搜同款验证市场，最后用找货助手匹配供应商。整个流程从7天压缩到1天，还避开了大部分红海品类。坚持了6个月，现在稳定月入5万，最关键的是每一个决策都有数据支撑，不再靠运气，睡得着觉了。"
                    }
                ]
            }
        ],
        "ending": "回头看，那15万亏损是我做跨境最贵的学费，但也让我明白了一件事：选品不是赌博，是数据驱动的科学决策。数据选品工具的蓝海指数、AI评论分析、图搜同款三大功能，是我翻身最核心的工具。如果你也在跨境路上迷茫，先从改变选品方式开始。工具链接在主页，送你一次免费体验机会。👇 关注我，一起用数据做跨境"
    }
}


def call_minimax_api(input_text: str, api_key: str) -> dict:
    """调用 MiniMax API 生成洗稿内容"""
    import urllib.request
    import urllib.error

    url = "https://api.minimaxi.chat/v1/text/chatcompletion_v2"
    headers = {
        "Authorization": f"Bearer {api_key}",
        "Content-Type": "application/json"
    }
    payload = json.dumps({
        "model": "MiniMax-M1-40k",
        "messages": [
            {"role": "system", "content": SYSTEM_PROMPT},
            {"role": "user", "content": f"请根据以下素材生成小红书图文内容：\n\n{input_text}"}
        ],
        "temperature": 0.8,
        "max_tokens": 4000
    }).encode("utf-8")

    req = urllib.request.Request(url, data=payload, headers=headers, method="POST")
    try:
        with urllib.request.urlopen(req, timeout=60) as resp:
            result = json.loads(resp.read().decode("utf-8"))
            content = result["choices"][0]["message"]["content"]
            # 提取JSON部分
            start = content.find("{")
            end = content.rfind("}") + 1
            if start == -1:
                raise ValueError("返回内容中未找到JSON")
            return json.loads(content[start:end])
    except Exception as e:
        print(f"[Step2] MiniMax API 调用失败: {e}", file=sys.stderr)
        return None


def call_openai_api(input_text: str, api_key: str) -> dict:
    """调用 OpenAI 兼容 API 生成洗稿内容"""
    import urllib.request

    url = os.environ.get("OPENAI_BASE_URL", "https://api.openai.com") + "/v1/chat/completions"
    headers = {
        "Authorization": f"Bearer {api_key}",
        "Content-Type": "application/json"
    }
    payload = json.dumps({
        "model": os.environ.get("OPENAI_MODEL", "gpt-4o-mini"),
        "messages": [
            {"role": "system", "content": SYSTEM_PROMPT},
            {"role": "user", "content": f"请根据以下素材生成小红书图文内容：\n\n{input_text}"}
        ],
        "temperature": 0.8,
        "response_format": {"type": "json_object"}
    }).encode("utf-8")

    req = urllib.request.Request(url, data=payload, headers=headers, method="POST")
    try:
        with urllib.request.urlopen(req, timeout=60) as resp:
            result = json.loads(resp.read().decode("utf-8"))
            content = result["choices"][0]["message"]["content"]
            return json.loads(content)
    except Exception as e:
        print(f"[Step2] OpenAI API 调用失败: {e}", file=sys.stderr)
        return None


def run(run_dir: Path, input_text: str = None) -> dict:
    """执行 Step 2: 洗稿生成"""
    run_dir = Path(run_dir)
    run_dir.mkdir(parents=True, exist_ok=True)

    input_file = run_dir / "input.txt"
    output_file = run_dir / "rewritten.json"

    # 写入 input.txt
    if input_text:
        input_file.write_text(input_text, encoding="utf-8")
    elif input_file.exists():
        input_text = input_file.read_text(encoding="utf-8")
    else:
        input_text = "数据选品工具 - 跨境电商选品数据分析平台，提供蓝海指数、AI评论分析、图搜同款等功能"
        input_file.write_text(input_text, encoding="utf-8")

    print(f"[Step2] 输入内容: {input_text[:80]}...")

    result = None

    # 尝试调用 API
    minimax_key = os.environ.get("MINIMAX_API_KEY")
    openai_key = os.environ.get("OPENAI_API_KEY")

    if minimax_key:
        print("[Step2] 使用 MiniMax API 生成内容...")
        result = call_minimax_api(input_text, minimax_key)
    elif openai_key:
        print("[Step2] 使用 OpenAI API 生成内容...")
        result = call_openai_api(input_text, openai_key)

    if not result:
        print("[Step2] 使用内置高质量模板内容（无 API Key 模式）")
        result = BUILTIN_CONTENT

    output_file.write_text(json.dumps(result, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"[Step2] ✅ rewritten.json 已写入: {output_file}")
    return result


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--run-dir", default=f"runs/{date.today()}")
    parser.add_argument("--input", default=None, help="输入文案内容")
    args = parser.parse_args()
    run(args.run_dir, args.input)

