"""
Step 5: AI 审查器
对生成的 PNG 和 HTML 进行 8 项质量检查

检查策略:
- 结构性检查（HTML/CSS）: 字体大小、品牌露出次数、序号格式
- 视觉检查（PNG 文件）: 文件大小（过小=内容太少）、分辨率
- 文本内容检查: 数据选品工具露出≥3次、正文长度≥3行
"""

import json
import re
import sys
from pathlib import Path
from datetime import date


def check_html_page(html_path: Path, version_key: str) -> dict:
    """检查单个 HTML 页面"""
    issues = []
    warnings = []

    content = html_path.read_text(encoding="utf-8")

    # 检查 1: 字体大小规范
    font_sizes = re.findall(r'font-size:\s*(\d+)px', content)
    font_sizes = [int(s) for s in font_sizes]
    if font_sizes:
        min_size = min(font_sizes)
        if min_size < 30:
            issues.append(f"字体最小值 {min_size}px < 30px 下限")

    # 检查 2: 品牌露出次数
    brand_count = content.count("数据选品工具")
    if brand_count < 1:
        issues.append("当前页无'数据选品工具'品牌露出")

    # 检查 3: 序号格式（浅黄圆形）
    if "num-circle" not in content and "①②③" not in content:
        if any(c in content for c in ["①", "②", "③"]):
            pass  # 有序号即可
        elif "num" in content.lower():
            warnings.append("序号样式可能不符合浅黄圆形规范")

    # 检查 4: 背景色
    if "#F5F0E8" not in content and "#f5f0e8" not in content:
        issues.append("背景色未使用规范的 #F5F0E8")

    # 检查 5: 标题高亮
    if "#FFF3C4" not in content and "#fff3c4" not in content:
        issues.append("未找到标题高亮色 #FFF3C4")

    # 检查 6: 封面标题字号
    if "_cover" in html_path.name:
        cover_title_re = re.search(r'cover-title[^{]*\{[^}]*font-size:\s*(\d+)px', content, re.DOTALL)
        if cover_title_re:
            size = int(cover_title_re.group(1))
            if size < 80:
                issues.append(f"封面标题字号 {size}px < 要求的 80px")
        # 从 CSS 类推断（BASE_CSS 内嵌）
        if "84px" in content or "88px" in content or "80px" in content:
            pass  # 符合

    return {
        "file": html_path.name,
        "issues": issues,
        "warnings": warnings,
        "passed": len(issues) == 0
    }


def check_version_brand_count(run_dir: Path, short_name: str) -> dict:
    """检查一个版本所有页面中数据选品工具出现总次数"""
    html_dir = run_dir / "html"
    total_count = 0
    files = list(html_dir.glob(f"{short_name}_*.html"))

    for f in files:
        content = f.read_text(encoding="utf-8")
        # 只统计可见文本中的出现（排除 CSS/HTML 注释）
        # 提取 body 文本内容
        body_match = re.search(r'<body>(.*)</body>', content, re.DOTALL)
        if body_match:
            body_text = re.sub(r'<[^>]+>', '', body_match.group(1))
            total_count += body_text.count("数据选品工具")

    return {
        "version": short_name,
        "brand_count": total_count,
        "passed": total_count >= 3
    }


def check_png_files(run_dir: Path) -> list:
    """检查 PNG 文件的基本质量"""
    png_dir = run_dir / "png"
    results = []

    if not png_dir.exists():
        return [{"error": "png 目录不存在"}]

    png_files = list(png_dir.glob("*.png"))
    # 只检查非顺序编号的原始文件
    png_files = [f for f in png_files if not f.name[0].isdigit() or "-" not in f.name]

    for png_file in sorted(png_files):
        size_kb = png_file.stat().st_size / 1024
        issues = []

        # 文件大小太小说明页面内容很少（可能渲染失败）
        if size_kb < 50:
            issues.append(f"文件过小 ({size_kb:.0f}KB)，可能渲染异常")
        elif size_kb > 5000:
            issues.append(f"文件过大 ({size_kb:.0f}KB)，可能有问题")

        # 用 PNG header 验证文件格式
        with open(png_file, "rb") as f:
            header = f.read(8)
        is_valid_png = header[:8] == b'\x89PNG\r\n\x1a\n'
        if not is_valid_png:
            issues.append("文件不是有效的 PNG 格式")

        results.append({
            "file": png_file.name,
            "size_kb": round(size_kb, 1),
            "issues": issues,
            "passed": len(issues) == 0 and is_valid_png
        })

    return results


def check_text_quality(run_dir: Path) -> dict:
    """检查洗稿内容的文字质量"""
    json_file = run_dir / "rewritten.json"
    issues = []

    if not json_file.exists():
        return {"error": "rewritten.json 不存在", "passed": False}

    data = json.loads(json_file.read_text(encoding="utf-8"))
    version_map = {"version_a": "焦虑型", "version_b": "实用型", "version_c": "故事型"}

    for ver_key, style_name in version_map.items():
        ver = data.get(ver_key)
        if not ver:
            issues.append(f"{ver_key} 缺失")
            continue

        # 检查品牌总出现次数
        all_text = json.dumps(ver, ensure_ascii=False)
        brand_cnt = all_text.count("数据选品工具")
        if brand_cnt < 3:
            issues.append(f"{style_name}({ver_key}): 数据选品工具仅出现 {brand_cnt} 次 (要求≥3)")

        # 检查每条正文长度
        for i, page in enumerate(ver.get("pages", [])):
            for j, item in enumerate(page.get("items", [])):
                body = item.get("body", "")
                if len(body) < 60:
                    issues.append(f"{style_name} 第{i+1}页第{j+1}条正文过短({len(body)}字)")

        # 检查禁用词
        banned = ["日入过万", "稳赚不赔", "百分百出单", "躺赚", "暴富", "月入过万", "绝对"]
        for word in banned:
            if word in all_text:
                issues.append(f"{style_name} 包含禁用词: {word}")

    return {
        "issues": issues,
        "passed": len(issues) == 0
    }


def run(run_dir: Path) -> dict:
    """执行 Step 5: 全面审查"""
    run_dir = Path(run_dir)
    html_dir = run_dir / "html"

    print("[Step5] 开始审查...")
    report = {
        "run_dir": str(run_dir),
        "html_checks": [],
        "brand_checks": [],
        "png_checks": [],
        "text_quality": {},
        "overall_passed": False,
        "summary": []
    }

    # 1. HTML 页面检查
    if html_dir.exists():
        for html_file in sorted(html_dir.glob("*.html")):
            result = check_html_page(html_file, "")
            report["html_checks"].append(result)
            status = "✅" if result["passed"] else "❌"
            print(f"[Step5] {status} HTML: {result['file']}")
            if result["issues"]:
                for issue in result["issues"]:
                    print(f"        ⚠️  {issue}")

    # 2. 品牌露出检查（版本级别）
    for short_name in ["anxiety", "practical", "story"]:
        if html_dir.exists() and list(html_dir.glob(f"{short_name}_*.html")):
            result = check_version_brand_count(run_dir, short_name)
            report["brand_checks"].append(result)
            status = "✅" if result["passed"] else "❌"
            print(f"[Step5] {status} 品牌露出 [{short_name}]: {result['brand_count']}次 (要求≥3)")

    # 3. PNG 文件检查
    png_results = check_png_files(run_dir)
    report["png_checks"] = png_results
    for r in png_results:
        if "error" in r:
            print(f"[Step5] ⚠️  PNG: {r['error']}")
        else:
            status = "✅" if r["passed"] else "❌"
            print(f"[Step5] {status} PNG: {r['file']} ({r['size_kb']} KB)")

    # 4. 文本质量检查
    text_result = check_text_quality(run_dir)
    report["text_quality"] = text_result
    status = "✅" if text_result.get("passed") else "❌"
    print(f"[Step5] {status} 文本质量检查")
    for issue in text_result.get("issues", []):
        print(f"        ⚠️  {issue}")

    # 汇总
    html_passed = all(r["passed"] for r in report["html_checks"])
    brand_passed = all(r["passed"] for r in report["brand_checks"])
    png_passed = all(r.get("passed", False) for r in report["png_checks"] if "error" not in r)
    text_passed = text_result.get("passed", False)

    report["overall_passed"] = html_passed and brand_passed and png_passed and text_passed

    summary_items = []
    if not html_passed:
        summary_items.append("部分HTML页面未通过检查")
    if not brand_passed:
        summary_items.append("品牌露出次数不足")
    if not png_passed:
        summary_items.append("部分PNG文件异常")
    if not text_passed:
        summary_items.append("文本内容质量问题")

    report["summary"] = summary_items

    if report["overall_passed"]:
        print("\n[Step5] 🎉 全部审查通过！")
    else:
        print(f"\n[Step5] ⚠️  审查发现问题: {'; '.join(summary_items) if summary_items else '见详情'}")

    # 写入报告
    report_path = run_dir / "review_report.json"
    report_path.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"[Step5] 审查报告已写入: {report_path}")

    return report


if __name__ == "__main__":
    import argparse
    parser = argparse.ArgumentParser()
    parser.add_argument("--run-dir", default=f"runs/{date.today()}")
    args = parser.parse_args()
    run(args.run_dir)

