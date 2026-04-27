"""
Step 3: HTML 渲染器
输入: rewritten.json
输出: html/ 目录下每页一个独立 HTML 文件

布局规范:
- 1080×1920px，浅米色背景 #F5F0E8
- 标题高亮: 浅黄色 #FFF3C4 圆角矩形
- 序号: 浅黄圆形背景 (48×48px) + 黑色加粗数字
- 字体: Noto Sans SC (内嵌 base64 fallback + Google Fonts CDN)
- 内容垂直居中
"""

import json
import sys
import argparse
from pathlib import Path
from datetime import date

# Google Fonts CDN + 本地降级字体
FONT_IMPORT = """@import url('https://fonts.googleapis.com/css2?family=Noto+Sans+SC:wght@400;500;700;900&display=swap');"""

BASE_CSS = """
* { margin: 0; padding: 0; box-sizing: border-box; }

body {
  font-family: 'Noto Sans SC', 'Microsoft YaHei', 'PingFang SC', sans-serif;
  background: #E8E4DC;
  display: flex;
  justify-content: center;
  align-items: flex-start;
  min-height: 100vh;
}

.page {
  width: 1080px;
  min-height: 1920px;
  height: 1920px;
  background: #F5F0E8;
  overflow: hidden;
  position: relative;
  display: flex;
  flex-direction: column;
  justify-content: center;
  align-items: center;
}

/* ===== 封面页 ===== */
.cover-wrapper {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  width: 100%;
  height: 100%;
  padding: 100px 80px;
  text-align: center;
  gap: 48px;
}

.cover-subtitle {
  font-size: 40px;
  color: #555;
  font-weight: 500;
  letter-spacing: 2px;
}

.cover-title-wrap {
  display: inline-block;
  background: #FFF3C4;
  border-radius: 20px;
  padding: 20px 48px;
}

.cover-title {
  font-size: 84px;
  color: #000;
  font-weight: 900;
  line-height: 1.3;
}

.cover-helper {
  font-size: 36px;
  color: #444;
  line-height: 1.8;
  max-width: 860px;
  font-weight: 400;
}

.cover-brand {
  margin-top: 20px;
  font-size: 30px;
  color: #888;
  font-weight: 500;
  letter-spacing: 1px;
}

/* ===== 内容页 ===== */
.content-wrapper {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  width: 100%;
  height: 100%;
  padding: 80px 70px;
  gap: 50px;
}

.category-title-wrap {
  display: inline-block;
  background: #FFF3C4;
  border-radius: 16px;
  padding: 14px 36px;
  align-self: flex-start;
}

.category-title {
  font-size: 48px;
  color: #000;
  font-weight: 800;
  line-height: 1.4;
}

.items-list {
  display: flex;
  flex-direction: column;
  gap: 46px;
  width: 100%;
}

.item-block {
  display: flex;
  flex-direction: column;
  gap: 18px;
  width: 100%;
}

.item-header {
  display: flex;
  align-items: center;
  gap: 20px;
}

.num-circle {
  width: 52px;
  height: 52px;
  background: #FFF3C4;
  border-radius: 50%;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 26px;
  font-weight: 900;
  color: #000;
  flex-shrink: 0;
}

.item-subtitle {
  font-size: 38px;
  color: #000;
  font-weight: 800;
  line-height: 1.4;
}

.item-body {
  font-size: 34px;
  color: #222;
  line-height: 1.75;
  font-weight: 400;
  padding-left: 72px;
}

/* ===== 结尾页 ===== */
.ending-wrapper {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  width: 100%;
  height: 100%;
  padding: 100px 70px;
  gap: 60px;
  text-align: center;
}

.ending-title-wrap {
  display: inline-block;
  background: #FFF3C4;
  border-radius: 16px;
  padding: 14px 36px;
}

.ending-title {
  font-size: 48px;
  font-weight: 800;
  color: #000;
}

.ending-body {
  font-size: 34px;
  color: #222;
  line-height: 1.85;
  font-weight: 400;
  max-width: 940px;
}

.ending-cta {
  font-size: 38px;
  font-weight: 700;
  color: #000;
  background: #FFF3C4;
  border-radius: 16px;
  padding: 20px 48px;
}

/* ===== 品牌角标 ===== */
.brand-badge {
  position: absolute;
  bottom: 48px;
  right: 60px;
  font-size: 26px;
  color: #aaa;
  font-weight: 500;
  letter-spacing: 1px;
}

/* ===== 装饰线 ===== */
.divider {
  width: 80px;
  height: 6px;
  background: #FFF3C4;
  border-radius: 3px;
  margin: 0 auto;
}
"""


def html_wrapper(body_content: str, extra_css: str = "") -> str:
    return f"""<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=1080">
<style>
{FONT_IMPORT}
{BASE_CSS}
{extra_css}
</style>
</head>
<body>
<div class="page">
{body_content}
  <div class="brand-badge">数据选品工具</div>
</div>
</body>
</html>"""


def render_cover(version_key: str, data: dict) -> str:
    subtitle = data.get("cover_subtitle", "")
    title = data.get("cover_title", "")
    helper = data.get("cover_helper", "")

    body = f"""  <div class="cover-wrapper">
    <div class="cover-subtitle">{subtitle}</div>
    <div class="cover-title-wrap">
      <div class="cover-title">{title}</div>
    </div>
    <div class="cover-helper">{helper}</div>
    <div class="divider"></div>
    <div class="cover-brand">数据选品工具 · 跨境选品必备工具</div>
  </div>"""
    return html_wrapper(body)


def render_content_page(version_key: str, page_data: dict) -> str:
    category_title = page_data.get("category_title", "")
    items = page_data.get("items", [])

    items_html = ""
    for item in items:
        num = item.get("num", "①")
        subtitle = item.get("subtitle", "")
        body = item.get("body", "")
        items_html += f"""    <div class="item-block">
      <div class="item-header">
        <div class="num-circle">{num}</div>
        <div class="item-subtitle">{subtitle}</div>
      </div>
      <div class="item-body">{body}</div>
    </div>
"""

    body = f"""  <div class="content-wrapper">
    <div class="category-title-wrap">
      <div class="category-title">{category_title}</div>
    </div>
    <div class="items-list">
{items_html}    </div>
  </div>"""
    return html_wrapper(body)


def render_ending_page(version_key: str, data: dict) -> str:
    ending_text = data.get("ending", "")

    # 拆分结尾：找最后一个👇或换行作为CTA
    cta = ""
    body_text = ending_text

    for marker in ["👇", "↓", "\n👇", "\n↓"]:
        idx = ending_text.rfind(marker)
        if idx != -1:
            body_text = ending_text[:idx].strip()
            cta = ending_text[idx:].strip()
            break

    cta_html = f'<div class="ending-cta">{cta}</div>' if cta else ""

    body = f"""  <div class="ending-wrapper">
    <div class="ending-title-wrap">
      <div class="ending-title">✨ 写在最后</div>
    </div>
    <div class="divider"></div>
    <div class="ending-body">{body_text}</div>
    {cta_html}
  </div>"""
    return html_wrapper(body)


VERSION_MAP = {
    "version_a": "anxiety",
    "version_b": "practical",
    "version_c": "story"
}


def run(run_dir: Path) -> list:
    """执行 Step 3: HTML 渲染，返回生成的 HTML 文件路径列表"""
    run_dir = Path(run_dir)
    json_file = run_dir / "rewritten.json"
    html_dir = run_dir / "html"
    html_dir.mkdir(parents=True, exist_ok=True)

    if not json_file.exists():
        print(f"[Step3] ❌ rewritten.json 不存在: {json_file}", file=sys.stderr)
        sys.exit(1)

    data = json.loads(json_file.read_text(encoding="utf-8"))
    html_files = []

    for ver_key, short_name in VERSION_MAP.items():
        ver_data = data.get(ver_key)
        if not ver_data:
            print(f"[Step3] ⚠️ {ver_key} 不存在，跳过")
            continue

        pages = ver_data.get("pages", [])

        # 封面
        cover_html = render_cover(ver_key, ver_data)
        cover_path = html_dir / f"{short_name}_cover.html"
        cover_path.write_text(cover_html, encoding="utf-8")
        html_files.append(cover_path)
        print(f"[Step3] ✅ {cover_path.name}")

        # 内容页
        for i, page_data in enumerate(pages, 1):
            content_html = render_content_page(ver_key, page_data)
            page_path = html_dir / f"{short_name}_p{i}.html"
            page_path.write_text(content_html, encoding="utf-8")
            html_files.append(page_path)
            print(f"[Step3] ✅ {page_path.name}")

        # 结尾页（作为最后一页）
        if ver_data.get("ending"):
            ending_html = render_ending_page(ver_key, ver_data)
            ending_path = html_dir / f"{short_name}_ending.html"
            ending_path.write_text(ending_html, encoding="utf-8")
            html_files.append(ending_path)
            print(f"[Step3] ✅ {ending_path.name}")

    print(f"[Step3] 共生成 {len(html_files)} 个HTML文件 → {html_dir}")
    return html_files


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--run-dir", default=f"runs/{date.today()}")
    args = parser.parse_args()
    run(args.run_dir)

