# 数据选品工具小红书图文工作流

本项目用于把素材（URL、文案或人工输入）快速转换为小红书图文，并自动渲染为 PNG 图片。

核心目标：
- 快速出稿：输入一句需求或链接即可生成可编辑图文
- 可控改稿：前端直接改封面/段落/布局
- 一键出图：自动渲染 HTML 并截图导出

---

## 1. 工作流总览

```text
输入来源（URL / 文案 / AI描述 / 手动）
            ↓
Step1 抓取（URL模式，可保存登录态）
            ↓
Step2 文案生成（MiniMax；失败时可回退模板）
            ↓
前端编辑（标题、页面、条目、布局）
            ↓
Step3 HTML渲染（1080×1440，3:4）
            ↓
Step4 Playwright截图
            ↓
PNG 输出到 runs/<run-id>/png
```

---

## 2. 目录结构

```text
jijingyun-pipeline/
├─ server.js                  # Web API + 静态页面服务
├─ public/
│  ├─ index.html              # 前端页面
│  ├─ app.js                  # 前端逻辑
│  └─ style.css               # 前端样式
├─ step0_screenshots.js       # （可选）产品截图采集脚本
├─ step1_scraper.js           # URL抓取（抖音/小红书/通用）
├─ step2_rewriter.js          # 文案生成（MiniMax/OpenAI/内置模板）
├─ step3_html_renderer.js     # HTML排版渲染
├─ step4_screenshot.js        # HTML -> PNG
├─ step5_reviewer.js          # 质量审查（可选）
├─ screenshots/               # 复用截图素材
├─ runs/                      # 每次任务输出目录
└─ .env                       # API Key 等环境变量（不要提交）
```

---

## 3. 环境要求

- Node.js 18+
- Windows / macOS / Linux（当前项目主要在 Windows 验证）
- Playwright（项目依赖内已包含）

安装依赖：

```bash
npm install
```

---

## 4. 配置说明（.env）

在项目根目录创建 `.env`：

```bash
MINIMAX_API_KEY=your_key_here
```

当前代码已适配 Token Plan 的 Anthropic 兼容接口（`MiniMax-M2.7`）。  
如果服务端返回 `529 overloaded`，属于上游繁忙，请稍后重试。

---

## 5. 启动方式

```bash
npm start
```

浏览器打开：

```text
http://localhost:3000
```

---

## 6. 前端使用流程

### 6.1 输入来源
- **AI描述**：直接输入需求，让模型出三版文案
- **粘贴文案**：已有脚本直接改写
- **爆品链接**：先抓取素材，再确认后生成
- **直接编辑**：不走 AI，手工填写

### 6.2 URL 模式（推荐）
1. 点击 `AI 生成内容`（URL模式）
2. 系统先执行抓取，显示“素材预览”
3. 抓取不完整会提示，不会直接盲生成
4. 确认素材后再点击“基于该素材生成”

### 6.3 编辑与出图
1. 在编辑区改封面、章节、条目
2. 选择布局（`tips` / `default`）
3. 点击 `生成图片`
4. 在结果区预览并下载

---

## 6.4 示例（从输入到出图）

### 示例 A：用一句需求直接出三版

输入（AI描述）：

```text
给我写一套Temu新手选品图文，强调不要靠感觉，突出蓝海指数和AI评论分析
```

典型输出（会生成 3 个版本：`version_a/b/c`）：

- `version_a` 焦虑型：痛点冲击、强调错过窗口
- `version_b` 实用型：步骤拆解、可执行操作
- `version_c` 故事型：案例复盘、代入感更强

点击「生成图片」后会得到：

```text
anxiety_cover.png
anxiety_content1.png
anxiety_content2.png
practical_cover.png
practical_content1.png
practical_content2.png
story_cover.png
story_content1.png
story_content2.png
```

---

### 示例 B：URL 抓取后再生成

输入（爆品链接）：

```text
https://www.douyin.com/...
```

流程：
1. 先显示「抓取素材预览」
2. 你确认预览内容是否贴近原文
3. 再点「基于该素材生成」

如果提示“抓取不完整”，建议：
- 先登录对应平台（抖音/小红书）
- 或改用“粘贴文案”模式

---

### 示例 C：手动模式（紧急赶稿）

1. 点击「直接编辑」
2. 填写封面/两页条目
3. 点击「生成图片」

适合：AI接口繁忙、急需交付、需要强控文案表达。

---

## 7. 命令行工作流（可选）

如果不走前端，也可以直接跑：

```bash
# 1) URL抓取
node step1_scraper.js "<url>" "runs/2026-04-15-demo"

# 2) 文案生成
node step2_rewriter.js "runs/2026-04-15-demo"

# 3) HTML渲染
node step3_html_renderer.js "runs/2026-04-15-demo"

# 4) PNG截图
node step4_screenshot.js "runs/2026-04-15-demo"
```

---

## 7.1 示例：用本地 JSON 一键跑图

假设你已经准备好：

```text
runs/2026-04-15-urgent/rewritten.json
```

直接执行：

```bash
node step3_html_renderer.js "runs/2026-04-15-urgent"
node step4_screenshot.js "runs/2026-04-15-urgent"
```

输出在：

```text
runs/2026-04-15-urgent/png
```

---

## 8. 输出规范

- 画布尺寸：`1080 × 1440`（3:4）
- 常见输出：
  - `anxiety_cover.png / anxiety_content1.png / anxiety_content2.png`
  - `practical_*`
  - `story_*`

每次运行输出在：

```text
runs/<run-id>/
├─ input.txt
├─ rewritten.json
├─ html/
└─ png/
```

---

## 9. 常见问题

### Q1：为什么每次生成都很像？
- 可能是 AI 接口失败后回退到内置模板
- 查看服务日志是否出现 `MiniMax API 失败`、`使用内置高质量模板内容`

### Q2：URL 抓不到正文怎么办？
- 抖音/小红书会有登录墙
- 新版 Step1 会尝试复用登录态，并在必要时弹出浏览器让你登录

### Q3：下载时混入其他版本图片？
- 渲染前会清空历史 html/png 并过滤编号副本（`01-*.png`）
- 若仍异常，建议新建 run 再生成

---

## 10. 安全建议

- `.env`、登录态文件不要提交到仓库
- 建议补充 `.gitignore`：

```text
.env
chrome-tmp-profile/
runs/
node_modules/
```

---

## 11. rewritten.json 最小模板示例

```json
{
  "version_a": {
    "style": "教程型",
    "cover_subtitle": "跨境选品干货",
    "cover_title": "新手选品别再靠感觉",
    "cover_helper": "先看趋势、再看评论、最后落地找货。",
    "pages": [
      {
        "category_title": "第一步：找方向",
        "layout": "tips",
        "items": [
          { "num": "①", "subtitle": "先看趋势", "body": "用【蓝海指数】筛掉伪需求。" },
          { "num": "②", "subtitle": "看竞争度", "body": "别在红海硬拼价格战。" },
          { "num": "③", "subtitle": "缩小范围", "body": "先锁定3-5个候选方向。" }
        ]
      },
      {
        "category_title": "第二步：落地执行",
        "layout": "tips",
        "items": [
          { "num": "④", "subtitle": "评论提需求", "body": "【AI评论分析】找改良点。" },
          { "num": "⑤", "subtitle": "找货接执行", "body": "【找货助手】看供应商和起订量。" },
          { "num": "⑥", "subtitle": "快速试水", "body": "小批量验证，再放量。" }
        ]
      }
    ]
  }
}
```

---

## 12. 后续建议

- 增加“AI失败重试”按钮（避免直接回退模板）
- 增加“抓取素材人工确认”差异对比
- 增加 zip 打包下载（替代浏览器多文件下载）


