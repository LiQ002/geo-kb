"""
统一 blocks 转换器

将各种文件格式的解析结果统一转换为 blocks 数组格式：
[{type: heading1/heading2/heading3/paragraph/table/image/list/attachment, ...}]

前端一套渲染引擎吃所有格式，新增格式只需写解析器，不用改前端。

#8 LLM 布局决策：
  - llm_select_template() 在首次解析时调一次 LLM 选模板
  - LLM 不可用/冷却/超时 → 降级到 auto_select_template 规则引擎
  - 结果通过 MD5 缓存持久化，同文件不重复调用
"""
import json
from typing import Any


# 可用模板列表（LLM 只能从这个集合中选）
TEMPLATE_CHOICES = [
    "scanned",  # 扫描件原图浏览
    "brief",    # PPT 分页简报
    "gallery",  # 图库
    "report",   # 数据报表
    "article",  # 文章阅读
    "qa",       # FAQ 问答
    "simple",   # 极简阅读
]


def _build_llm_prompt(blocks: list[dict], stats: dict, file_type: str, filename: str) -> list[dict]:
    """构建 LLM 布局决策的 messages（system + user）"""
    system = (
        "你是一个文档排版模板选择助手。根据文档的特征统计和内容摘要，"
        "从以下模板中选择最合适的一个：\n"
        "- scanned: 扫描件 PDF，无文字层，仅展示原图\n"
        "- brief: PPT 幻灯片，分页简报式展示\n"
        "- gallery: 图片为主的文档（图片≥3张）\n"
        "- report: 数据报表，多表格或大表格（表格≥2 或单表>15行）\n"
        "- article: 文章阅读，有标题层级和较多段落文字\n"
        "- qa: FAQ 问答，列表项为主或短段落问答\n"
        "- simple: 极简纯文本阅读\n\n"
        "只回答模板名称（scanned/brief/gallery/report/article/qa/simple 之一），不要任何其他文字。"
    )

    # 提取文本摘要：前 N 个 block 的文字内容（截断防止过长）
    summary_parts = []
    total_len = 0
    for b in blocks[:30]:
        btype = b.get("type", "")
        if btype in ("heading1", "heading2", "heading3"):
            t = b.get("text", "")[:80]
            summary_parts.append(f"[{btype}] {t}")
            total_len += len(t)
        elif btype == "paragraph":
            t = b.get("text", "")[:120]
            summary_parts.append(t)
            total_len += len(t)
        elif btype == "table":
            row_count = b.get("row_count", 0) or len(b.get("data", []))
            col_count = b.get("col_count", 0) or (len(b.get("data", [[0]])) if b.get("data") else 0)
            # 取表头第一行
            header = ""
            if b.get("data") and len(b["data"]) > 0:
                first_row = b["data"][0]
                cells = []
                for c in first_row[:8]:
                    if isinstance(c, dict):
                        cells.append(str(c.get("val", ""))[:20])
                    else:
                        cells.append(str(c)[:20])
                header = " | ".join(cells)
            summary_parts.append(f"[表格 {row_count}行×{col_count}列] 表头: {header}")
            total_len += len(header)
        elif btype == "image":
            note = b.get("note", "")
            summary_parts.append(f"[图片] {note}")
            total_len += len(note)
        elif btype == "list":
            items = b.get("items", [])[:3]
            summary_parts.append(f"[列表 {'/'.join(items)}]")
            total_len += 20
        if total_len > 800:
            break

    content_summary = "\n".join(summary_parts)[:1000]

    user_msg = (
        f"文件名: {filename}\n"
        f"文件类型: {file_type}\n"
        f"特征统计:\n"
        f"  标题1/2/3: {stats['heading1_count']}/{stats['heading2_count']}/{stats['heading3_count']}\n"
        f"  段落数: {stats['paragraph_count']}\n"
        f"  表格数: {stats['table_count']} (最大行数: {stats.get('max_table_rows', 0)})\n"
        f"  图片数: {stats['image_count']} (已提取: {stats.get('extracted_image_count', 0)})\n"
        f"  列表数: {stats['list_count']}\n"
        f"  超链接数: {stats.get('hyperlink_count', 0)}\n"
        f"  扫描件: {stats.get('scanned_pdf', False)}\n"
        f"  最长段落: {stats.get('max_paragraph_length', 0)} 字符\n"
        f"  总文本: {stats.get('total_text_length', 0)} 字符\n"
        f"  块总数: {stats['total_blocks']}\n\n"
        f"内容摘要:\n{content_summary}\n\n"
        f"请选择最合适的模板（只回答模板名称）："
    )

    return [
        {"role": "system", "content": system},
        {"role": "user", "content": user_msg},
    ]


def llm_select_template(blocks: list[dict], stats: dict, file_type: str, filename: str, rag_engine=None) -> tuple[str, str]:
    """用 LLM 做布局决策，返回 (template, source)。

    Args:
        blocks: 文档 blocks 数组
        stats: get_blocks_stats() 返回的特征统计
        file_type: 文件类型（excel/pdf/docx/pptx/md/txt...）
        filename: 文件名（供 LLM 参考）
        rag_engine: RAGEngine 实例（用于调用 LLM API）

    Returns:
        (template_name, decision_source)
        template_name ∈ TEMPLATE_CHOICES
        decision_source: "llm" | "rule"（降级时为 rule）
    """
    # 规则引擎结果作为 fallback 基线
    rule_template = auto_select_template(blocks, file_type)

    # 扫描件/PPT 等强规则直接返回，不需要 LLM
    if rule_template in ("scanned", "brief"):
        return rule_template, "rule"

    # 没传 rag_engine → 纯规则
    if rag_engine is None:
        return rule_template, "rule"

    # LLM 未配置/冷却 → 降级规则
    if not rag_engine._is_configured() or rag_engine._is_in_cooldown():
        return rule_template, "rule"

    try:
        messages = _build_llm_prompt(blocks, stats, file_type, filename)
        # 调用 LLM，max_tokens 小（只需要一个词）
        raw = rag_engine._call_api(messages, max_tokens=20)
        if not raw or raw.strip().lower() in ("", "null", "none"):
            return rule_template, "rule"

        # 解析 LLM 输出：取第一个有效模板名
        raw_lower = raw.strip().lower()
        # 尝试直接匹配
        for t in TEMPLATE_CHOICES:
            if t in raw_lower:
                return t, "llm"
        # 尝试从 JSON 里取
        try:
            parsed = json.loads(raw)
            if isinstance(parsed, dict):
                for key in ("template", "type", "layout", "result"):
                    if key in parsed:
                        val = str(parsed[key]).strip().lower()
                        for t in TEMPLATE_CHOICES:
                            if t in val:
                                return t, "llm"
        except json.JSONDecodeError:
            pass

        # LLM 输出无法解析 → 降级规则
        return rule_template, "rule"

    except Exception:
        return rule_template, "rule"


def doc_content_to_blocks(doc_content: dict) -> list[dict]:
    """
    将 get_document_content 返回的 doc_content 转换为统一 blocks 数组。

    输入 doc_content 结构：
      {type, sheets, pages, text, editable, ...}

    输出 blocks 数组：
      [{type: "heading1", text: "..."}, {type: "table", data: [[...]]}, ...]
    """
    doc_type = doc_content.get("type", "")
    blocks: list[dict] = []

    if doc_type == "excel":
        blocks = _excel_to_blocks(doc_content)
    elif doc_type == "pdf":
        blocks = _pdf_to_blocks(doc_content)
    elif doc_type == "docx":
        blocks = _docx_to_blocks(doc_content)
    elif doc_type == "pptx":
        blocks = _pptx_to_blocks(doc_content)
    else:
        # txt, md, csv, etc.
        blocks = _text_to_blocks(doc_content)

    return blocks


def _excel_to_blocks(doc_content: dict) -> list[dict]:
    """Excel sheets → blocks"""
    blocks: list[dict] = []
    for si, sheet in enumerate(doc_content.get("sheets", [])):
        # Sheet 标题作为 heading2
        if si > 0:
            blocks.append({"type": "divider"})
        blocks.append({"type": "heading2", "text": sheet.get("name", f"Sheet {si+1}")})

        rows = sheet.get("rows", [])
        if not rows:
            blocks.append({"type": "paragraph", "text": "（空表）"})
            continue

        # 构建合并单元格查找表
        merged_map = {}
        skip_cells = set()
        for mr in sheet.get("merged_cells", []):
            if isinstance(mr, dict):
                rs, re = mr["min_row"], mr["max_row"]
                cs, ce = mr["min_col"], mr["max_col"]
                merged_map[f"{rs}_{cs}"] = {"rowspan": re - rs + 1, "colspan": ce - cs + 1}
                for r in range(rs, re + 1):
                    for c in range(cs, ce + 1):
                        if r != rs or c != cs:
                            skip_cells.add(f"{r}_{c}")

        cell_info = sheet.get("cell_info", {})

        # 整个表作为一个 table block（保留合并单元格和样式信息）
        table_data = []
        style_map = {}
        for ri, row in enumerate(rows):
            excel_row = ri + 1
            styled_row = []
            for ci, val in enumerate(row):
                excel_col = ci + 1
                key = f"{excel_row}_{excel_col}"
                if key in skip_cells:
                    styled_row.append({"val": "", "hidden": True})
                else:
                    cell_obj: dict[str, Any] = {"val": val}
                    span = merged_map.get(key)
                    if span:
                        cell_obj["rowspan"] = span["rowspan"]
                        cell_obj["colspan"] = span["colspan"]
                    info = cell_info.get(key, {})
                    if info.get("hyperlink"):
                        cell_obj["hyperlink"] = info["hyperlink"]
                    bg = info.get("bg_color")
                    if bg and str(bg) != "00000000":
                        cell_obj["bg_color"] = "#" + str(bg)[2:]
                    fc = info.get("font_color")
                    if fc and str(fc) != "00000000":
                        cell_obj["font_color"] = "#" + str(fc)[2:]
                    if info.get("bold"):
                        cell_obj["bold"] = True
                    if info.get("font_size"):
                        cell_obj["font_size"] = info["font_size"]
                    styled_row.append(cell_obj)
            table_data.append(styled_row)

        blocks.append({
            "type": "table",
            "data": table_data,
            "row_count": len(rows),
            "col_count": len(rows[0]) if rows else 0,
            "editable": True,
            "sheet_index": si,
            "sheet_name": sheet.get("name", ""),
            "has_images": sheet.get("has_images", False),
            "image_count": len(sheet.get("images", [])),
        })

    return blocks


def _pdf_to_blocks(doc_content: dict) -> list[dict]:
    """PDF pages → blocks（含扫描件检测）"""
    blocks: list[dict] = []
    pages = doc_content.get("pages", [])

    # 全文扫描件检测：所有页都没文字但有图片
    all_scanned = bool(pages)
    for page in pages:
        has_text = bool((page.get("text") or "").strip())
        has_tables = bool(page.get("tables"))
        img_count = page.get("image_count", 0) or 0
        if has_text or has_tables:
            all_scanned = False
        if not has_text and not has_tables and img_count == 0:
            all_scanned = False  # 空页不算扫描件

    if all_scanned:
        blocks.append({
            "type": "image",
            "scanned": True,
            "note": "检测到扫描版 PDF，未提取到文字层。仅支持原图浏览，不做 OCR。",
        })

    for page in pages:
        page_num = page.get("page", 0)
        text = (page.get("text") or "").strip()
        tables = page.get("tables", []) or []
        img_count = page.get("image_count", 0) or 0

        # 单页扫描件提示（无文字无表格但有图片）
        if not text and not tables and img_count > 0:
            blocks.append({"type": "heading3", "text": f"第 {page_num} 页"})
            blocks.append({
                "type": "image",
                "scanned": True,
                "count": img_count,
                "note": f"第 {page_num} 页为扫描页（{img_count} 张图片），无文字层，仅支持原图浏览。",
            })
            blocks.append({"type": "divider"})
            continue

        if not text and not tables and img_count == 0:
            continue

        blocks.append({"type": "heading3", "text": f"第 {page_num} 页"})

        if text:
            blocks.append({"type": "paragraph", "text": text})

        for table in tables:
            blocks.append({"type": "table", "data": [[{"val": c} for c in row] for row in table]})

        if img_count > 0:
            blocks.append({"type": "image", "count": img_count, "note": f"本页含 {img_count} 张图片"})

        blocks.append({"type": "divider"})

    return blocks


def _docx_to_blocks(doc_content: dict) -> list[dict]:
    """DOCX → blocks（按文档原始顺序穿插图文表格，保留 runs 富文本，字号启发式标题）"""
    blocks: list[dict] = []
    pages = doc_content.get("pages", [])
    if not pages:
        return blocks

    page0 = pages[0]
    paragraphs = page0.get("paragraphs", [])
    tables = page0.get("tables", [])
    body_order = page0.get("body_order", [])

    # 如果没有 body_order（旧格式兼容），退回到原逻辑：先段落再表格最后图片
    if not body_order:
        # 先扫描字号分布
        all_sizes = []
        for p in paragraphs:
            for r in p.get("runs", []):
                sz = r.get("size")
                if sz:
                    all_sizes.append(sz)
        from collections import Counter
        if all_sizes:
            size_counts = Counter(all_sizes)
            max_count = max(size_counts.values())
            body_size = min(s for s, c in size_counts.items() if c == max_count)
        else:
            body_size = 11.0

        for p in paragraphs:
            text = p.get("text", "").strip()
            if not text:
                continue
            blocks.append(_make_docx_block(p, body_size))
        for table in tables:
            blocks.append({"type": "table", "data": [[{"val": c} for c in row] for row in table]})
        for img_info in page0.get("images", []):
            blocks.append({"type": "image", "note": "内嵌图片"})
        return blocks

    # --- 有 body_order：按原始顺序穿插 ---
    # 先扫描字号分布
    all_sizes = []
    for p in paragraphs:
        for r in p.get("runs", []):
            sz = r.get("size")
            if sz:
                all_sizes.append(sz)
    from collections import Counter
    if all_sizes:
        size_counts = Counter(all_sizes)
        max_count = max(size_counts.values())
        body_size = min(s for s, c in size_counts.items() if c == max_count)
    else:
        body_size = 11.0

    for item in body_order:
        item_type = item.get("type")
        if item_type == "paragraph":
            pidx = item.get("para_idx", 0)
            if pidx < len(paragraphs):
                p = paragraphs[pidx]
                text = p.get("text", "").strip()
                if text:
                    blocks.append(_make_docx_block(p, body_size))
        elif item_type == "table":
            tidx = item.get("table_idx", 0)
            if tidx < len(tables):
                table = tables[tidx]
                blocks.append({"type": "table", "data": [[{"val": c} for c in row] for row in table]})
        elif item_type == "image":
            blocks.append({"type": "image", "note": "内嵌图片", "rel_id": item.get("rel_id", "")})

    return blocks


def _make_docx_block(p: dict, body_size: float) -> dict:
    """将一个 DOCX 段落转换为 block（标题判定 + 富文本 runs）"""
    text = p.get("text", "").strip()
    style = p.get("style", "Normal")
    runs = p.get("runs", [])

    rich_runs = []
    max_run_size = 0
    is_all_bold = True
    for r in runs:
        rt = r.get("text", "")
        if not rt:
            continue
        ri = {"t": rt}
        if r.get("bold"):
            ri["b"] = True
        else:
            is_all_bold = False
        if r.get("italic"):
            ri["i"] = True
        if r.get("underline"):
            ri["u"] = True
        if r.get("color"):
            ri["c"] = str(r["color"])
        if r.get("size"):
            ri["s"] = r["size"]
            if r["size"] > max_run_size:
                max_run_size = r["size"]
        if r.get("href"):
            ri["href"] = r["href"]
        rich_runs.append(ri)

    if "Heading 1" in style or "标题 1" in style:
        return {"type": "heading1", "text": text, "runs": rich_runs}
    elif "Heading 2" in style or "标题 2" in style:
        return {"type": "heading2", "text": text, "runs": rich_runs}
    elif "Heading 3" in style or "标题 3" in style:
        return {"type": "heading3", "text": text, "runs": rich_runs}
    elif "Heading" in style or "Title" in style or "标题" in style:
        return {"type": "heading2", "text": text, "runs": rich_runs}
    elif "List" in style or "列表" in style:
        return {"type": "list", "items": [text], "list_type": "ul", "runs_items": [rich_runs]}

    if max_run_size >= body_size + 10 and is_all_bold:
        return {"type": "heading1", "text": text, "runs": rich_runs}
    elif max_run_size >= body_size + 6 and is_all_bold:
        return {"type": "heading2", "text": text, "runs": rich_runs}
    elif max_run_size >= body_size + 3 and is_all_bold:
        return {"type": "heading3", "text": text, "runs": rich_runs}
    else:
        return {"type": "paragraph", "text": text, "runs": rich_runs}


def _pptx_to_blocks(doc_content: dict) -> list[dict]:
    """PPTX → blocks"""
    blocks: list[dict] = []
    for page in doc_content.get("pages", []):
        blocks.append({"type": "heading3", "text": f"幻灯片 {page.get('page', 0)}"})
        for t in page.get("texts", []):
            if isinstance(t, str):
                blocks.append({"type": "paragraph", "text": t})
            elif isinstance(t, list):
                blocks.append({"type": "table", "data": [[{"val": c} for c in row] for row in t]})
            elif isinstance(t, dict) and t.get("type") == "image":
                blocks.append({"type": "image", "name": t.get("name", "")})
        if page.get("notes"):
            blocks.append({"type": "paragraph", "text": f"备注: {page['notes']}"})
        blocks.append({"type": "divider"})
    return blocks


def _parse_inline_md(text: str) -> list[dict]:
    """解析 Markdown 行内格式，返回 rich runs 数组。
    支持：**bold**, *italic*, [link](url), `code`
    每个 run: {t: 文本, b?: True, i?: True, href?: url, code?: True}
    """
    import re
    runs = []
    # 正则：先匹配链接、粗体、斜体、行内代码
    pattern = re.compile(
        r'(\[([^\]]+)\]\(([^)]+)\))'  # [text](url)
        r'|(\*\*(.+?)\*\*)'            # **bold**
        r'|(\*(.+?)\*)'                # *italic*
        r'|(`(.+?)`)'                  # `code`
    )
    last_end = 0
    for m in pattern.finditer(text):
        if m.start() > last_end:
            runs.append({"t": text[last_end:m.start()]})
        if m.group(1):  # link
            runs.append({"t": m.group(2), "href": m.group(3)})
        elif m.group(4):  # bold
            runs.append({"t": m.group(5), "b": True})
        elif m.group(6):  # italic
            runs.append({"t": m.group(7), "i": True})
        elif m.group(8):  # code
            runs.append({"t": m.group(9), "code": True})
        last_end = m.end()
    if last_end < len(text):
        runs.append({"t": text[last_end:]})
    return runs if runs else [{"t": text}]


def _text_to_blocks(doc_content: dict) -> list[dict]:
    """TXT/MD/CSV → blocks（支持 Markdown 表格 + 行内格式）"""
    text = doc_content.get("text", "")
    if not text:
        return []

    lines = text.split("\n")
    blocks: list[dict] = []
    list_items: list[dict] = []  # 改为 dict，含 runs
    list_type = "ul"

    def flush_list():
        nonlocal list_items
        if list_items:
            blocks.append({"type": "list", "items": [it["t"] for it in list_items], "list_type": list_type, "runs_items": [it["runs"] for it in list_items]})
            list_items = []

    i = 0
    while i < len(lines):
        stripped = lines[i].strip()
        if not stripped:
            flush_list()
            i += 1
            continue

        # Markdown 标题
        if stripped.startswith("######"):
            flush_list()
            blocks.append({"type": "heading3", "text": stripped[6:].strip(), "runs": _parse_inline_md(stripped[6:].strip())})
            i += 1
        elif stripped.startswith("#####"):
            flush_list()
            blocks.append({"type": "heading3", "text": stripped[5:].strip(), "runs": _parse_inline_md(stripped[5:].strip())})
            i += 1
        elif stripped.startswith("####"):
            flush_list()
            blocks.append({"type": "heading3", "text": stripped[4:].strip(), "runs": _parse_inline_md(stripped[4:].strip())})
            i += 1
        elif stripped.startswith("###"):
            flush_list()
            blocks.append({"type": "heading3", "text": stripped[3:].strip(), "runs": _parse_inline_md(stripped[3:].strip())})
            i += 1
        elif stripped.startswith("##"):
            flush_list()
            blocks.append({"type": "heading2", "text": stripped[2:].strip(), "runs": _parse_inline_md(stripped[2:].strip())})
            i += 1
        elif stripped.startswith("#"):
            flush_list()
            blocks.append({"type": "heading1", "text": stripped[1:].strip(), "runs": _parse_inline_md(stripped[1:].strip())})
            i += 1
        elif stripped.startswith("---") or stripped.startswith("***") or stripped.startswith("___"):
            flush_list()
            blocks.append({"type": "divider"})
            i += 1
        elif stripped.startswith("- ") or stripped.startswith("* ") or stripped.startswith("+ "):
            if list_type != "ul":
                flush_list()
            runs = _parse_inline_md(stripped[2:].strip())
            list_items.append({"t": stripped[2:].strip(), "runs": runs})
            list_type = "ul"
            i += 1
        elif len(stripped) > 2 and stripped[0].isdigit() and stripped[1] == ".":
            if list_type != "ol":
                flush_list()
            runs = _parse_inline_md(stripped[3:].strip())
            list_items.append({"t": stripped[3:].strip(), "runs": runs})
            list_type = "ol"
            i += 1
        elif "|" in stripped and i + 1 < len(lines) and "---" in lines[i + 1] and "|" in lines[i + 1]:
            # Markdown 表格
            flush_list()
            # 收集表格行
            table_lines = [stripped]
            i += 1
            # 跳过分隔行 |---|---|
            if i < len(lines) and "---" in lines[i]:
                i += 1
            while i < len(lines):
                row_line = lines[i].strip()
                if not row_line or "|" not in row_line:
                    break
                table_lines.append(row_line)
                i += 1
            # 解析表格
            table_data = []
            for tl in table_lines:
                # 去掉首尾的 |
                clean = tl.strip()
                if clean.startswith("|"):
                    clean = clean[1:]
                if clean.endswith("|"):
                    clean = clean[:-1]
                cells = [c.strip() for c in clean.split("|")]
                # 每个 cell 用 _parse_inline_md 解析行内格式
                table_data.append([{"val": c, "runs": _parse_inline_md(c)} for c in cells])
            if table_data:
                blocks.append({
                    "type": "table",
                    "data": table_data,
                    "row_count": len(table_data),
                    "col_count": len(table_data[0]) if table_data else 0,
                })
        else:
            flush_list()
            runs = _parse_inline_md(stripped)
            blocks.append({"type": "paragraph", "text": stripped, "runs": runs})
            i += 1

    flush_list()
    return blocks


def get_blocks_stats(blocks: list[dict]) -> dict:
    """统计 blocks 特征，用于自动排版模板匹配。

    字段含义（前端 / 选模板规则均依赖）：
      heading1/2/3_count — 标题层级数量
      paragraph_count — 段落数
      table_count — 表格数
      image_count — 图片标记数（未提取字节）
      extracted_image_count — 已提取的图片数（image block 且含 src 字段）
      hyperlink_count — 表格/段落中含超链接的单元数
      list_count — 列表块数
      divider_count — 分隔线数
      scanned_pdf — 是否疑似扫描件（有图片无文字）
      max_paragraph_length — 最长段落字符数
      total_text_length — 累计文本字符数
      total_blocks — 块总数
    """
    stats = {
        "heading1_count": 0,
        "heading2_count": 0,
        "heading3_count": 0,
        "paragraph_count": 0,
        "table_count": 0,
        "image_count": 0,
        "extracted_image_count": 0,
        "hyperlink_count": 0,
        "list_count": 0,
        "divider_count": 0,
        "scanned_pdf": False,
        "max_table_rows": 0,
        "max_paragraph_length": 0,
        "total_text_length": 0,
        "total_blocks": len(blocks),
    }
    # 用于扫描件检测
    has_text = False
    has_image = False

    for b in blocks:
        btype = b.get("type", "")
        if btype == "heading1":
            stats["heading1_count"] += 1
            stats["total_text_length"] += len(b.get("text", ""))
        elif btype == "heading2":
            stats["heading2_count"] += 1
            stats["total_text_length"] += len(b.get("text", ""))
        elif btype == "heading3":
            stats["heading3_count"] += 1
            stats["total_text_length"] += len(b.get("text", ""))
        elif btype == "paragraph":
            stats["paragraph_count"] += 1
            t = b.get("text", "")
            has_text = has_text or bool(t.strip())
            stats["total_text_length"] += len(t)
            if len(t) > stats["max_paragraph_length"]:
                stats["max_paragraph_length"] = len(t)
        elif btype == "table":
            stats["table_count"] += 1
            row_count = b.get("row_count", 0) or len(b.get("data", []))
            if row_count > stats["max_table_rows"]:
                stats["max_table_rows"] = row_count
            # 统计表格内超链接与图片标记
            for row in b.get("data", []) or []:
                for cell in row or []:
                    if isinstance(cell, dict):
                        if cell.get("hyperlink"):
                            stats["hyperlink_count"] += 1
                        val = str(cell.get("val", ""))
                        if "[URL:" in val:
                            stats["hyperlink_count"] += 1
                        if "[IMAGE:" in val:
                            stats["image_count"] += 1
        elif btype == "image":
            cnt = b.get("count", 1) or 1
            stats["image_count"] += cnt
            has_image = True
            if b.get("src"):
                stats["extracted_image_count"] += 1
            # 扫描件提示 block 也算 has_image
            if b.get("scanned"):
                stats["scanned_pdf"] = True
                has_image = True
        elif btype == "list":
            stats["list_count"] += 1
            for it in b.get("items", []) or []:
                stats["total_text_length"] += len(it)
        elif btype == "divider":
            stats["divider_count"] += 1

    # 扫描件判定：有图片但完全没有可读文字（heading/paragraph 都没有）
    stats["scanned_pdf"] = stats["scanned_pdf"] or (has_image and not has_text and stats["table_count"] == 0)
    return stats


def auto_select_template(blocks: list[dict], file_type: str = "") -> str:
    """根据特征统计自动选择排版模板（纯代码规则引擎，无 AI 依赖）。

    规则优先级（按重要性从高到低）：
      1. 扫描件 PDF → scanned 原图浏览模板
      2. PPT 文件 → brief 分页简报
      3. 图片 ≥3 → gallery 图库
      4. 表格 ≥2 或单表行数 >15 → report 数据报表
      5. 标题层级 ≥3 且段落较多 → article 文章阅读
      6. 列表项多 / 纯问答 → qa FAQ 问答
      7. 默认 → simple 极简阅读
    """
    stats = get_blocks_stats(blocks)

    # 1. 扫描件优先级最高
    if stats["scanned_pdf"]:
        return "scanned"

    # 2. PPT
    if file_type == "pptx":
        return "brief"

    # 3. 图库
    if stats["image_count"] >= 3:
        return "gallery"

    # 4. 报表
    if stats["table_count"] >= 2 or stats.get("max_table_rows", 0) > 15:
        return "report"

    # 5. 文章
    if stats["heading2_count"] + stats["heading3_count"] >= 3 and stats["paragraph_count"] >= 4:
        return "article"

    # 6. FAQ / 问答 — 列表项为主或段落短
    if stats["list_count"] >= 2 or (stats["paragraph_count"] >= 3 and stats["max_paragraph_length"] < 80):
        return "qa"

    # 7. 文字内容
    if stats["paragraph_count"] > 0 or stats["heading1_count"] > 0:
        return "article"

    return "simple"
