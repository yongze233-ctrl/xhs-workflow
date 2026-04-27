"""
数据选品工具小红书图文工作流 - 主流水线
用法:
  python pipeline.py                         # 使用今日日期，内置内容
  python pipeline.py --input "你的素材文案"  # 使用指定输入
  python pipeline.py --run-dir runs/custom   # 指定输出目录
  python pipeline.py --skip-step2            # 跳过洗稿（复用已有 rewritten.json）
  python pipeline.py --skip-screenshot       # 只生成 HTML，不截图
"""

import os
import sys
import json
import argparse
import subprocess
import shutil
from pathlib import Path
from datetime import date

# 确保脚本目录在 import 路径里
SCRIPT_DIR = Path(__file__).parent
sys.path.insert(0, str(SCRIPT_DIR))

import step2_rewriter
import step3_html_renderer
import step5_reviewer


def find_node() -> str:
    """找到 node 可执行文件"""
    for candidate in ["node", "node.exe"]:
        path = shutil.which(candidate)
        if path:
            return path
    # Windows 常见路径
    common = [
        r"C:\Program Files\nodejs\node.exe",
        r"C:\Program Files (x86)\nodejs\node.exe",
    ]
    for p in common:
        if Path(p).exists():
            return p
    return None


def run_screenshot(run_dir: Path, node_bin: str) -> bool:
    """调用 Node.js 脚本执行截图"""
    screenshot_script = SCRIPT_DIR / "step4_screenshot.js"
    if not screenshot_script.exists():
        print("[Pipeline] ❌ step4_screenshot.js 不存在", file=sys.stderr)
        return False

    # 优先使用 jijingyun-workflow 的 node_modules（已安装 playwright）
    workflow_dir = SCRIPT_DIR.parent / "jijingyun-workflow"
    node_path_env = os.environ.copy()

    # 将 workflow 的 node_modules/.bin 加入 PATH
    bin_dir = workflow_dir / "node_modules" / ".bin"
    if bin_dir.exists():
        node_path_env["PATH"] = str(bin_dir) + os.pathsep + node_path_env.get("PATH", "")
        node_path_env["NODE_PATH"] = str(workflow_dir / "node_modules")

    print(f"[Pipeline] 执行截图: {node_bin} {screenshot_script.name} {run_dir}")
    try:
        result = subprocess.run(
            [node_bin, str(screenshot_script), str(run_dir)],
            cwd=str(workflow_dir),  # 使用 workflow 目录（有 node_modules）
            env=node_path_env,
            capture_output=False,
            timeout=300
        )
        return result.returncode == 0
    except subprocess.TimeoutExpired:
        print("[Pipeline] ❌ 截图超时（5分钟）", file=sys.stderr)
        return False
    except Exception as e:
        print(f"[Pipeline] ❌ 截图错误: {e}", file=sys.stderr)
        return False


def print_summary(run_dir: Path):
    """打印最终输出摘要"""
    png_dir = run_dir / "png"
    html_dir = run_dir / "html"

    print("\n" + "=" * 60)
    print("  数据选品工具小红书图文工作流 - 输出摘要")
    print("=" * 60)
    print(f"  运行目录: {run_dir.resolve()}")

    if html_dir.exists():
        html_files = list(html_dir.glob("*.html"))
        print(f"  HTML 文件: {len(html_files)} 个")

    if png_dir.exists():
        png_files = list(png_dir.glob("*.png"))
        orig_files = [f for f in png_files if not (f.stem[0].isdigit() and "-" in f.stem)]
        ordered_files = [f for f in png_files if f.stem[0].isdigit() and "-" in f.stem]
        print(f"  PNG 文件:  {len(orig_files)} 个（另有 {len(ordered_files)} 个顺序编号版）")

        print("\n  生成文件:")
        for category, label in [("anxiety", "焦虑型"), ("practical", "实用型"), ("story", "故事型")]:
            cat_files = sorted([f for f in orig_files if f.name.startswith(category)])
            if cat_files:
                print(f"    【{label}】{len(cat_files)} 页: {', '.join(f.name for f in cat_files)}")

    review_file = run_dir / "review_report.json"
    if review_file.exists():
        report = json.loads(review_file.read_text(encoding="utf-8"))
        status = "✅ 全部通过" if report.get("overall_passed") else "⚠️ 有问题（见 review_report.json）"
        print(f"\n  审查结果: {status}")

    print("=" * 60)
    print(f"\n  📁 PNG 目录: {(run_dir / 'png').resolve()}")
    print("  下一步: 扫码登录后运行 sau xiaohongshu upload-note 发布\n")


def main():
    parser = argparse.ArgumentParser(description="数据选品工具小红书图文工作流")
    parser.add_argument("--run-dir", default=f"runs/{date.today()}", help="运行输出目录")
    parser.add_argument("--input", default=None, help="输入文案内容（不填则使用内置模板）")
    parser.add_argument("--skip-step2", action="store_true", help="跳过洗稿（复用已有 rewritten.json）")
    parser.add_argument("--skip-screenshot", action="store_true", help="只生成 HTML，跳过截图")
    parser.add_argument("--max-retries", type=int, default=3, help="审查不通过最大重试次数")
    args = parser.parse_args()

    run_dir = SCRIPT_DIR / args.run_dir
    run_dir.mkdir(parents=True, exist_ok=True)

    print(f"\n{'='*60}")
    print(f"  数据选品工具图文工作流启动")
    print(f"  输出目录: {run_dir}")
    print(f"{'='*60}\n")

    # ============ Step 2: 洗稿生成 ============
    if not args.skip_step2:
        print("[Pipeline] ── Step 2: 洗稿生成 ──")
        step2_rewriter.run(run_dir, args.input)
    else:
        json_file = run_dir / "rewritten.json"
        if not json_file.exists():
            print(f"[Pipeline] ❌ --skip-step2 但 rewritten.json 不存在: {json_file}", file=sys.stderr)
            sys.exit(1)
        print(f"[Pipeline] ── Step 2: 跳过（使用已有 rewritten.json）──")

    # ============ Step 3 + 4 + 5: 渲染 → 截图 → 审查（最多重试 max_retries 次）============
    node_bin = find_node() if not args.skip_screenshot else None
    if not args.skip_screenshot and not node_bin:
        print("[Pipeline] ⚠️  未找到 Node.js，截图步骤将被跳过")
        print("           请安装 Node.js 后重新运行：https://nodejs.org/")
        args.skip_screenshot = True

    for attempt in range(1, args.max_retries + 1):
        if attempt > 1:
            print(f"\n[Pipeline] ── 第 {attempt} 次重试 ──")

        # Step 3: HTML 渲染
        print(f"\n[Pipeline] ── Step 3: HTML 渲染（第{attempt}次）──")
        step3_html_renderer.run(run_dir)

        # Step 4: 截图
        if not args.skip_screenshot:
            print(f"\n[Pipeline] ── Step 4: Playwright 截图（第{attempt}次）──")
            screenshot_ok = run_screenshot(run_dir, node_bin)
            if not screenshot_ok:
                print("[Pipeline] ⚠️  截图步骤失败，请检查错误信息")
        else:
            print("[Pipeline] ── Step 4: 跳过截图 ──")

        # Step 5: 审查
        print(f"\n[Pipeline] ── Step 5: AI 审查（第{attempt}次）──")
        report = step5_reviewer.run(run_dir)

        if report.get("overall_passed"):
            print(f"\n[Pipeline] ✅ 第 {attempt} 次审查全部通过！")
            break
        elif attempt < args.max_retries:
            print(f"\n[Pipeline] 审查未通过，准备第 {attempt+1} 次重跑...")
            # 这里可以根据审查报告调整参数（当前版本直接重渲染）
        else:
            print(f"\n[Pipeline] ⚠️  已达最大重试次数 ({args.max_retries})，输出当前最优结果")

    # 打印最终摘要
    print_summary(run_dir)


if __name__ == "__main__":
    main()

