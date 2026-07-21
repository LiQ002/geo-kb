import json
import hashlib
import shutil
import uuid
from pathlib import Path
from typing import Optional
from fastapi import APIRouter, UploadFile, File, Form, HTTPException
from fastapi.responses import FileResponse
from pydantic import BaseModel

from ..config import Module, MODULE_LABELS, UPLOAD_DIR, DATA_DIR, IMAGES_DIR, MAX_FILE_SIZE_MB, LLM_PROVIDERS, load_llm_config, save_llm_config
from ..models import Chunk
from ..document_parser import DocumentParser
from ..blocks_converter import doc_content_to_blocks, get_blocks_stats, auto_select_template, llm_select_template
from ..image_extractor import extract_images
from ..vector_store import vector_store
from ..rag_engine import rag_engine

router = APIRouter(prefix="/api/admin", tags=["admin"])

parser = DocumentParser()

# 缓存目录
CACHE_DIR = DATA_DIR / "cache"
CACHE_DIR.mkdir(parents=True, exist_ok=True)


def _file_md5(file_path: Path) -> str:
    """计算文件 MD5"""
    h = hashlib.md5()
    with open(file_path, "rb") as f:
        for chunk in iter(lambda: f.read(8192), b""):
            h.update(chunk)
    return h.hexdigest()

class ModuleInfo(BaseModel):
    value: str
    label: str

@router.get("/modules")
async def get_modules():
    return {"data": [{"value": m.value, "label": l} for m, l in MODULE_LABELS.items()]}

@router.post("/upload")
async def upload_file(
    file: UploadFile = File(...),
    module: str = Form(...),
):
    if module not in [m.value for m in Module]:
        raise HTTPException(status_code=400, detail=f"无效的模块: {module}")

    content = await file.read()
    if len(content) > MAX_FILE_SIZE_MB * 1024 * 1024:
        raise HTTPException(status_code=400, detail=f"文件超过{MAX_FILE_SIZE_MB}MB限制")

    doc_id = str(uuid.uuid4())[:12]
    file_ext = Path(file.filename).suffix
    saved_name = f"{doc_id}_{file.filename}"
    saved_path = UPLOAD_DIR / saved_name

    with open(saved_path, "wb") as f:
        f.write(content)

    # PDF/PPT 只存文件供预览，不做向量化切分
    ext_lower = file_ext.lower()
    preview_only_exts = {".pdf", ".pptx", ".ppt"}
    if ext_lower in preview_only_exts:
        return {
            "data": {
                "doc_id": doc_id,
                "filename": file.filename,
                "module": module,
                "module_label": MODULE_LABELS.get(Module(module), ""),
                "chunks": 0,
                "vectorized": 0,
                "size": len(content),
                "preview_only": True,
            }
        }

    try:
        chunks = parser.parse(str(saved_path), module, doc_id)
    except Exception as e:
        saved_path.unlink(missing_ok=True)
        raise HTTPException(status_code=500, detail=f"解析失败: {str(e)}")

    if not chunks:
        saved_path.unlink(missing_ok=True)
        raise HTTPException(status_code=422, detail="文件解析后无有效内容")

    added = vector_store.add_chunks(chunks)

    return {
        "data": {
            "doc_id": doc_id,
            "filename": file.filename,
            "module": module,
            "module_label": MODULE_LABELS.get(Module(module), ""),
            "chunks": len(chunks),
            "vectorized": added,
            "size": len(content),
        }
    }

@router.get("/documents")
async def list_documents():
    documents = []
    for f in UPLOAD_DIR.iterdir():
        if f.is_file():
            parts = f.name.split("_", 1)
            doc_id = parts[0] if parts else ""
            filename = parts[1] if len(parts) > 1 else f.name
            documents.append({
                "doc_id": doc_id,
                "filename": filename,
                "size": f.stat().st_size,
                "saved_name": f.name,
            })
    return {"data": documents}

@router.get("/documents/{doc_id}")
async def get_document(doc_id: str):
    for f in UPLOAD_DIR.iterdir():
        if f.is_file() and f.name.startswith(doc_id):
            parts = f.name.split("_", 1)
            filename = parts[1] if len(parts) > 1 else f.name
            return {
                "data": {
                    "doc_id": doc_id,
                    "filename": filename,
                    "size": f.stat().st_size,
                    "path": str(f),
                }
            }
    raise HTTPException(status_code=404, detail="文档不存在")

@router.delete("/documents/{doc_id}")
async def delete_document(doc_id: str):
    deleted = False
    filename = ""
    for f in UPLOAD_DIR.iterdir():
        if f.is_file() and f.name.startswith(doc_id):
            filename = f.name
            f.unlink()
            deleted = True
    # 同步清除所有模块中该文档的向量，避免残留重复向量
    vector_deleted = 0
    for m in Module:
        vector_deleted += vector_store.delete_by_doc_id(m.value, doc_id)
    # 清除缓存
    for cf in CACHE_DIR.glob(f"{doc_id}_*.json"):
        try:
            cf.unlink()
        except Exception:
            pass
    return {"data": {"deleted": deleted, "doc_id": doc_id, "filename": filename, "vectors_deleted": vector_deleted}}

@router.get("/stats")
async def get_stats():
    stats = {}
    for m in Module:
        stats[m.value] = vector_store.get_collection_stats(m.value)
    return {"data": stats}

@router.post("/reindex")
async def reindex():
    results = {}
    for m in Module:
        deleted = vector_store.delete_by_doc_id(m.value, "")
        results[m.value] = {"deleted_old": deleted}

    total_chunks = 0
    for f in UPLOAD_DIR.iterdir():
        if not f.is_file():
            continue
        parts = f.name.split("_", 1)
        doc_id = parts[0] if parts else ""
        module = _guess_module_from_filename(parts[1] if len(parts) > 1 else f.name)
        if module is None:
            continue
        try:
            chunks = parser.parse(str(f), module, doc_id)
            added = vector_store.add_chunks(chunks)
            total_chunks += added
        except Exception:
            pass

    return {"data": {"total_chunks": total_chunks, "results": results}}

def _guess_module_from_filename(filename: str) -> Optional[str]:
    name = filename.lower()
    mapping = {
        "行业": "industry_access", "准入": "industry_access", "industry": "industry_access",
        "报价": "pricing", "价格": "pricing", "pricing": "pricing",
        "产品": "product", "介绍": "product", "product": "product",
        "服务": "service", "流程": "service", "sop": "service",
        "话术": "sales", "销售": "sales", "sales": "sales",
        "案例": "cases", "成功": "cases", "case": "cases",
        "外宣": "marketing", "素材": "marketing", "marketing": "marketing",
    }
    for key, mod in mapping.items():
        if key in name:
            return mod
    return None

class PreviewRequest(BaseModel):
    query: str
    module: Optional[str] = None
    top_k: int = 5

@router.post("/preview")
async def preview_search(req: PreviewRequest):
    results = vector_store.search(req.query, module=req.module, top_k=req.top_k)
    return {
        "data": [
            {
                "text": r.chunk.text[:500],
                "module": r.chunk.module,
                "source_file": r.chunk.source_file,
                "source_location": r.chunk.source_location,
                "score": round(r.score, 4),
            }
            for r in results
        ]
    }

def _find_doc_file(doc_id: str):
    """根据 doc_id 找到上传的文件"""
    for f in UPLOAD_DIR.iterdir():
        if f.is_file() and f.name.startswith(doc_id):
            return f
    return None

@router.get("/documents/{doc_id}/content")
async def get_document_content(doc_id: str, refresh: bool = False):
    """获取文档结构化预览内容（含统一 blocks + MD5 缓存）"""
    f = _find_doc_file(doc_id)
    if f is None:
        raise HTTPException(status_code=404, detail="文档不存在")

    # MD5 缓存：同一文件只解析一次
    file_hash = _file_md5(f)
    cache_key = f"{doc_id}_{file_hash}"
    cache_file = CACHE_DIR / f"{cache_key}.json"

    if not refresh and cache_file.exists():
        try:
            cached = json.loads(cache_file.read_text(encoding="utf-8"))
            return {"data": cached}
        except Exception:
            pass  # 缓存损坏，重新解析

    ext = f.suffix.lower()
    parts = f.name.split("_", 1)
    filename = parts[1] if len(parts) > 1 else f.name

    # PDF/PPT 只做原始文件预览，不解析文字内容、不生成 blocks
    if ext in (".pdf", ".pptx", ".ppt"):
        result = {
            "doc_id": doc_id, "filename": filename, "ext": ext,
            "type": ext.lstrip("."), "sheets": [], "pages": [], "text": "",
            "vectorizable": False, "editable": False, "file_md5": file_hash,
            "preview_only": True,
            "blocks": [], "blocks_stats": {"total_blocks": 0},
            "suggested_template": "native", "template_source": "rule",
        }
        # 写入缓存
        try:
            cache_file.write_text(json.dumps(result, ensure_ascii=False), encoding="utf-8")
        except Exception:
            pass
        return {"data": result}

    result = {"doc_id": doc_id, "filename": filename, "ext": ext, "type": "", "sheets": [], "pages": [], "text": "", "vectorizable": True, "editable": False, "file_md5": file_hash}

    try:
        if ext in (".xlsx", ".xls"):
            result["type"] = "excel"
            result["editable"] = True
            import openpyxl
            wb = openpyxl.load_workbook(str(f), data_only=True)
            for sn in wb.sheetnames:
                ws = wb[sn]
                rows = []
                # 收集单元格完整信息：值、样式、超链接
                cell_info = {}  # {(row,col): {value, hyperlink, color, bold, ...}}
                for row in ws.iter_rows():
                    row_data = []
                    for cell in row:
                        val = str(cell.value) if cell.value is not None else ""
                        row_data.append(val)
                        info = {}
                        if cell.hyperlink:
                            info["hyperlink"] = cell.hyperlink.target or ""
                        if cell.fill and cell.fill.fgColor and cell.fill.fgColor.rgb and str(cell.fill.fgColor.rgb) != "00000000":
                            info["bg_color"] = str(cell.fill.fgColor.rgb)
                        if cell.font:
                            if cell.font.bold:
                                info["bold"] = True
                            if cell.font.color and cell.font.color.rgb and str(cell.font.color.rgb) != "00000000":
                                info["font_color"] = str(cell.font.color.rgb)
                            if cell.font.size and cell.font.size != 11:
                                info["font_size"] = cell.font.size
                        if info:
                            # JSON 不支持 tuple key，用 "row_col" 字符串
                            cell_info[f"{cell.row}_{cell.column}"] = info
                    rows.append(row_data)
                # 不过滤空行 — 空行可能对齐合并单元格坐标
                # rows = [r for r in rows if any(c for c in r)]

                # 合并单元格范围
                merged_ranges = []
                for mr in ws.merged_cells.ranges:
                    merged_ranges.append({
                        "min_row": mr.min_row, "max_row": mr.max_row,
                        "min_col": mr.min_col, "max_col": mr.max_col,
                    })

                # 工作表内嵌图片
                images = []
                if hasattr(ws, "_images") and ws._images:
                    for img in ws._images:
                        try:
                            from io import BytesIO
                            buf = BytesIO()
                            img.ref.save(buf, format="PNG")
                            import base64
                            img_data = base64.b64encode(buf.getvalue()).decode()
                            images.append({
                                "data": img_data[:100] + "...",  # 仅前缀预览，完整数据用单独接口
                                "anchor": str(img.anchor) if hasattr(img, "anchor") else "",
                            })
                        except Exception:
                            pass

                result["sheets"].append({
                    "name": sn,
                    "rows": rows,
                    "row_count": len(rows),
                    "col_count": len(rows[0]) if rows else 0,
                    "merged_cells": merged_ranges,
                    "cell_info": cell_info,
                    "images": images,
                    "has_images": len(ws._images) > 0 if hasattr(ws, "_images") else False,
                })
            wb.close()

        elif ext == ".pdf":
            result["type"] = "pdf"
            result["editable"] = False
            import pdfplumber
            with pdfplumber.open(str(f)) as pdf:
                per_page_scanned = []
                for i, page in enumerate(pdf.pages):
                    text = page.extract_text() or ""
                    tables = page.extract_tables()
                    # 提取页面图片
                    images = []
                    for img in page.images[:5]:  # 限制数量
                        images.append({"x0": round(img["x0"], 1), "top": round(img["top"], 1), "width": round(img["x1"] - img["x0"], 1), "height": round(img["bottom"] - img["top"], 1)})
                    img_count = len(page.images)
                    page_scanned = (not text.strip() and not tables and img_count > 0)
                    per_page_scanned.append(page_scanned)
                    result["pages"].append({
                        "page": i + 1,
                        "text": text,
                        "tables": [[[str(c) if c else "" for c in row] for row in t] for t in tables],
                        "images": images,
                        "image_count": img_count,
                        "scanned_page": page_scanned,
                    })
                # 全文扫描件标记
                if per_page_scanned and all(per_page_scanned):
                    result["scanned_pdf"] = True

        elif ext == ".docx":
            result["type"] = "docx"
            result["editable"] = False
            from docx import Document as DocxDocument
            doc = DocxDocument(str(f))
            paragraphs = []
            # 构建超链接映射：rId → URL
            hyperlink_map = {}
            for rel in doc.part.rels.values():
                if "hyperlink" in rel.reltype:
                    hyperlink_map[rel.rId] = rel.target_ref

            for p in doc.paragraphs:
                if p.text.strip():
                    runs_info = []
                    # 遍历 paragraph 的 XML 子元素，保持顺序
                    from lxml import etree
                    nsmap = {
                        'w': 'http://schemas.openxmlformats.org/wordprocessingml/2006/main',
                        'r': 'http://schemas.openxmlformats.org/officeDocument/2006/relationships',
                    }
                    for child in p._element:
                        tag = etree.QName(child).localname
                        if tag == 'r':
                            # 普通 run
                            t_el = child.find('.//w:t', nsmap)
                            text = t_el.text if t_el is not None else ''
                            if not text:
                                continue
                            ri = {"text": text}
                            rpr = child.find('w:rPr', nsmap)
                            if rpr is not None:
                                if rpr.find('w:b', nsmap) is not None:
                                    ri["bold"] = True
                                if rpr.find('w:i', nsmap) is not None:
                                    ri["italic"] = True
                                if rpr.find('w:u', nsmap) is not None:
                                    ri["underline"] = True
                                color_el = rpr.find('w:color', nsmap)
                                if color_el is not None and color_el.get('{http://schemas.openxmlformats.org/wordprocessingml/2006/main}val'):
                                    ri["color"] = color_el.get('{http://schemas.openxmlformats.org/wordprocessingml/2006/main}val')
                                sz_el = rpr.find('w:sz', nsmap)
                                if sz_el is not None:
                                    sz_val = sz_el.get('{http://schemas.openxmlformats.org/wordprocessingml/2006/main}val')
                                    if sz_val:
                                        ri["size"] = int(sz_val) / 2  # half-points to points
                            runs_info.append(ri)
                        elif tag == 'hyperlink':
                            # 超链接 run
                            rid = child.get('{http://schemas.openxmlformats.org/officeDocument/2006/relationships}id')
                            url = hyperlink_map.get(rid, '')
                            for r_el in child.findall('w:r', nsmap):
                                t_el = r_el.find('w:t', nsmap)
                                text = t_el.text if t_el is not None else ''
                                if not text:
                                    continue
                                ri = {"text": text, "href": url}
                                rpr = r_el.find('w:rPr', nsmap)
                                if rpr is not None:
                                    if rpr.find('w:b', nsmap) is not None:
                                        ri["bold"] = True
                                    if rpr.find('w:i', nsmap) is not None:
                                        ri["italic"] = True
                                    if rpr.find('w:u', nsmap) is not None:
                                        ri["underline"] = True
                                    color_el = rpr.find('w:color', nsmap)
                                    if color_el is not None and color_el.get('{http://schemas.openxmlformats.org/wordprocessingml/2006/main}val'):
                                        ri["color"] = color_el.get('{http://schemas.openxmlformats.org/wordprocessingml/2006/main}val')
                                    sz_el = rpr.find('w:sz', nsmap)
                                    if sz_el is not None:
                                        sz_val = sz_el.get('{http://schemas.openxmlformats.org/wordprocessingml/2006/main}val')
                                        if sz_val:
                                            ri["size"] = int(sz_val) / 2
                                runs_info.append(ri)
                    paragraphs.append({
                        "text": p.text.strip(),
                        "style": p.style.name if p.style else "Normal",
                        "runs": runs_info,
                    })
            tables = []
            for t in doc.tables:
                tables.append([[cell.text for cell in row.cells] for row in t.rows])
            # 内嵌图片
            images = []
            for rel in doc.part.rels.values():
                if "image" in rel.reltype:
                    images.append({"rel_id": rel.rId, "has_image": True})
            result["pages"] = [{"paragraphs": paragraphs, "tables": tables, "images": images}]

        elif ext == ".pptx":
            result["type"] = "pptx"
            result["editable"] = False
            from pptx import Presentation
            prs = Presentation(str(f))
            for i, slide in enumerate(prs.slides):
                texts = []
                for shape in slide.shapes:
                    if shape.has_text_frame:
                        for para in shape.text_frame.paragraphs:
                            t = para.text.strip()
                            if t:
                                texts.append(t)
                    if shape.has_table:
                        table = shape.table
                        texts.append([[cell.text for cell in row.cells] for row in table.rows])
                    if shape.shape_type == 13:  # 图片
                        texts.append({"type": "image", "name": shape.name})
                notes = ""
                if slide.has_notes_slide:
                    notes = slide.notes_slide.notes_text_frame.text.strip()
                result["pages"].append({"page": i + 1, "texts": texts, "notes": notes})
        else:
            # txt, md, csv — 可编辑
            result["type"] = ext.lstrip(".") or "text"
            result["editable"] = True
            result["text"] = f.read_text(encoding="utf-8", errors="ignore")

    except Exception as e:
        raise HTTPException(status_code=500, detail=f"解析失败: {str(e)}")

    # 生成统一 blocks + 特征统计 + 自动模板
    result["blocks"] = doc_content_to_blocks(result)
    result["blocks_stats"] = get_blocks_stats(result["blocks"])

    # #8 LLM 布局决策：首次解析调一次 LLM 选模板，结果写入 MD5 缓存
    # 强规则场景（扫描件/PPT）直接走 auto_select_template，不调 LLM
    rule_template = auto_select_template(result["blocks"], result.get("type", ""))
    if rule_template in ("scanned", "brief"):
        result["suggested_template"] = rule_template
        result["template_source"] = "rule"
    else:
        # 调 LLM 选模板（LLM 不可用时降级规则）
        llm_template, source = llm_select_template(
            result["blocks"],
            result["blocks_stats"],
            result.get("type", ""),
            result.get("filename", ""),
            rag_engine=rag_engine,
        )
        result["suggested_template"] = llm_template
        result["template_source"] = source  # "llm" 或 "rule"

    # #6 提取内嵌图片，并在 blocks 中注入 src 字段
    try:
        extracted = extract_images(str(f), doc_id)
        result["extracted_images"] = extracted
        result = _enrich_blocks_with_images(result, extracted)
        # 重新统计（extracted_image_count 会变化）
        result["blocks_stats"] = get_blocks_stats(result["blocks"])
    except Exception as e:
        result["extracted_images"] = []
        result["_image_extract_error"] = str(e)

    # 写入缓存
    try:
        cache_file.write_text(json.dumps(result, ensure_ascii=False), encoding="utf-8")
    except Exception:
        pass

    return {"data": result}


def _enrich_blocks_with_images(result: dict, extracted: list[dict]) -> dict:
    """把提取出的图片 src 注入到 blocks 的 image block 中。

    策略：按 source 字段匹配
    - Excel: source="excel:{sheet}:image{idx}" → 匹配 sheet_name
    - DOCX: source="docx:image{idx}" → 顺序注入
    - PDF: source="pdf:page{N}:..." → 匹配 page heading
    - PPTX: source="pptx:slide{N}:image{idx}" → 匹配 slide heading
    """
    if not extracted:
        return result

    blocks = result.get("blocks", [])
    # 构建按 source 键的索引
    by_source: dict[str, dict] = {}
    for img in extracted:
        by_source[img.get("source", "")] = img

    # PDF：每页的 image block 注入对应页的图片
    doc_type = result.get("type", "")
    if doc_type == "pdf":
        current_page = 0
        for b in blocks:
            if b.get("type") == "heading3" and "第" in b.get("text", ""):
                # 解析 "第 N 页"
                try:
                    current_page = int(b["text"].replace("第", "").replace("页", "").strip())
                except Exception:
                    pass
            elif b.get("type") == "image" and not b.get("src"):
                # 找该页的图片
                for img in extracted:
                    if img.get("page") == current_page:
                        b["src"] = img["src"]
                        b["width"] = img.get("width")
                        b["height"] = img.get("height")
                        b["filename"] = img.get("filename")
                        break
    elif doc_type == "excel":
        for b in blocks:
            if b.get("type") == "table" and b.get("has_images") and not b.get("image_srcs"):
                sheet_name = b.get("sheet_name", "")
                srcs = [img["src"] for img in extracted if img.get("sheet") == sheet_name]
                if srcs:
                    b["image_srcs"] = srcs
    elif doc_type == "docx":
        # DOCX 图片顺序注入到 image block
        idx = 0
        for b in blocks:
            if b.get("type") == "image" and not b.get("src"):
                if idx < len(extracted):
                    b["src"] = extracted[idx]["src"]
                    b["width"] = extracted[idx].get("width")
                    b["height"] = extracted[idx].get("height")
                    b["filename"] = extracted[idx].get("filename")
                    idx += 1
    elif doc_type == "pptx":
        # PPTX 按幻灯片号匹配
        current_slide = 0
        for b in blocks:
            if b.get("type") == "heading3" and "幻灯片" in b.get("text", ""):
                try:
                    current_slide = int(b["text"].replace("幻灯片", "").strip())
                except Exception:
                    pass
            elif b.get("type") == "image" and not b.get("src"):
                for img in extracted:
                    if img.get("slide") == current_slide:
                        b["src"] = img["src"]
                        b["width"] = img.get("width")
                        b["height"] = img.get("height")
                        b["filename"] = img.get("filename")
                        break

    return result


@router.get("/images/{doc_id}/{filename}")
async def serve_image(doc_id: str, filename: str):
    """提供提取出的内嵌图片静态文件服务"""
    # 安全：防止路径穿越
    if "/" in filename or "\\" in filename or ".." in filename or ".." in doc_id:
        raise HTTPException(status_code=400, detail="非法路径")
    img_path = IMAGES_DIR / doc_id / filename
    if not img_path.is_file():
        raise HTTPException(status_code=404, detail="图片不存在")
    return FileResponse(str(img_path))


@router.get("/documents/{doc_id}/file")
async def serve_document_file(doc_id: str):
    """#4 提供原始上传文件下载/原生预览（用于 Mode B 原生预览）"""
    f = _find_doc_file(doc_id)
    if f is None:
        raise HTTPException(status_code=404, detail="文档不存在")
    parts = f.name.split("_", 1)
    filename = parts[1] if len(parts) > 1 else f.name
    # 不传 filename 给 FileResponse，避免 Starlette 强制 attachment
    # 用 Response 手动设置 Content-Disposition: inline
    from fastapi.responses import Response
    data = f.read_bytes()
    # 根据扩展名推断 Content-Type
    ext = f.suffix.lower()
    content_type_map = {
        '.pdf': 'application/pdf',
        '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        '.xls': 'application/vnd.ms-excel',
        '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        '.doc': 'application/msword',
        '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
        '.ppt': 'application/vnd.ms-powerpoint',
        '.txt': 'text/plain; charset=utf-8',
        '.md': 'text/plain; charset=utf-8',
        '.csv': 'text/csv; charset=utf-8',
        '.png': 'image/png',
        '.jpg': 'image/jpeg',
        '.jpeg': 'image/jpeg',
        '.gif': 'image/gif',
        '.svg': 'image/svg+xml',
        '.webp': 'image/webp',
    }
    ct = content_type_map.get(ext, 'application/octet-stream')
    # RFC 5987 编码 filename，支持中文
    from urllib.parse import quote
    encoded_filename = quote(filename)
    headers = {
        'Content-Disposition': f'inline; filename*=utf-8\'\'{encoded_filename}',
    }
    return Response(content=data, media_type=ct, headers=headers)

class RevectorizeRequest(BaseModel):
    module: str = ""
    content: str = ""
    sheets: list = []  # Excel 编辑后的完整 sheet 数据

@router.put("/documents/{doc_id}/revectorize")
async def revectorize_document(doc_id: str, req: RevectorizeRequest):
    """编辑后重新向量化指定文档"""
    f = _find_doc_file(doc_id)
    if f is None:
        raise HTTPException(status_code=404, detail="文档不存在")

    parts = f.name.split("_", 1)
    filename = parts[1] if len(parts) > 1 else f.name
    module = req.module or _guess_module_from_filename(filename) or "industry_access"

    ext = f.suffix.lower()

    # txt/md/csv: 直接写 content
    if req.content and ext in (".txt", ".md", ".csv"):
        f.write_text(req.content, encoding="utf-8")

    # Excel: 写编辑后的 sheet 数据回原文件
    if req.sheets and ext in (".xlsx", ".xls"):
        try:
            import openpyxl
            wb = openpyxl.load_workbook(str(f))
            # 删除已有 sheets，用编辑后的数据重建
            for sn in list(wb.sheetnames):
                del wb[sn]
            for sheet_data in req.sheets:
                ws = wb.create_sheet(title=sheet_data.get("name", "Sheet1"))
                rows = sheet_data.get("rows", [])
                for ri, row in enumerate(rows, 1):
                    for ci, val in enumerate(row, 1):
                        if val:
                            ws.cell(row=ri, column=ci, value=str(val))
                # 还原合并单元格
                for mr in sheet_data.get("merged_cells", []):
                    try:
                        ws.merge_cells(
                            start_row=mr["min_row"], end_row=mr["max_row"],
                            start_column=mr["min_col"], end_column=mr["max_col"],
                        )
                    except Exception:
                        pass
            wb.save(str(f))
            wb.close()
        except Exception as e:
            raise HTTPException(status_code=500, detail=f"Excel写入失败: {str(e)}")

    # 删除旧向量
    for m in Module:
        vector_store.delete_by_doc_id(m.value, doc_id)

    # 清除旧缓存（文件已修改，MD5 变了）
    for cf in CACHE_DIR.glob(f"{doc_id}_*.json"):
        try:
            cf.unlink()
        except Exception:
            pass

    # 重新解析
    try:
        chunks = parser.parse(str(f), module, doc_id)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"解析失败: {str(e)}")

    if not chunks:
        raise HTTPException(status_code=422, detail="文件解析后无有效内容")

    added = vector_store.add_chunks(chunks)

    return {"data": {"doc_id": doc_id, "filename": filename, "module": module, "chunks": len(chunks), "vectorized": added}}

# 注意：orphaned 路由必须在 {module} 之前定义，否则会被 {module} 匹配
@router.get("/vectors/orphaned")
async def get_orphaned_vectors():
    """获取孤立向量：uploads 目录中已删除但向量库中残留的数据"""
    existing_doc_ids = set()
    for f in UPLOAD_DIR.iterdir():
        if f.is_file():
            parts = f.name.split("_", 1)
            existing_doc_ids.add(parts[0])

    orphaned = []
    for m in Module:
        try:
            collection = vector_store._get_or_create_collection(m.value)
            if collection is None:
                continue
            data = collection.get(include=["metadatas"])
            if data and data.get("ids"):
                for i, cid in enumerate(data["ids"]):
                    meta = data["metadatas"][i] if data.get("metadatas") else {}
                    doc_id = meta.get("doc_id", "")
                    if doc_id and doc_id not in existing_doc_ids:
                        orphaned.append({
                            "id": cid,
                            "module": m.value,
                            "module_label": MODULE_LABELS.get(m, ""),
                            "doc_id": doc_id,
                            "source_file": meta.get("source_file", ""),
                            "text_preview": (data["documents"][i][:100] + "...") if data.get("documents") and data["documents"][i] else "",
                        })
        except Exception:
            pass

    return {"data": {"orphaned": orphaned, "count": len(orphaned)}}

@router.delete("/vectors/orphaned")
async def delete_orphaned_vectors():
    """清理所有孤立向量"""
    existing_doc_ids = set()
    for f in UPLOAD_DIR.iterdir():
        if f.is_file():
            parts = f.name.split("_", 1)
            existing_doc_ids.add(parts[0])

    deleted_count = 0
    for m in Module:
        try:
            collection = vector_store._get_or_create_collection(m.value)
            if collection is None:
                continue
            data = collection.get(include=["metadatas"])
            if data and data.get("ids"):
                orphan_ids = []
                for i, cid in enumerate(data["ids"]):
                    meta = data["metadatas"][i] if data.get("metadatas") else {}
                    doc_id = meta.get("doc_id", "")
                    if doc_id and doc_id not in existing_doc_ids:
                        orphan_ids.append(cid)
                if orphan_ids:
                    collection.delete(ids=orphan_ids)
                    deleted_count += len(orphan_ids)
        except Exception:
            pass

    return {"data": {"deleted": deleted_count}}

@router.get("/vectors/{module}")
async def get_vectors_by_module(module: str):
    """获取指定模块的向量分块列表"""
    stats = vector_store.get_collection_stats(module)

    chunks_info = []
    try:
        collection = vector_store._get_or_create_collection(module)
        if collection is not None:
            data = collection.get(include=["documents", "metadatas"])
            if data and data.get("ids"):
                for i, cid in enumerate(data["ids"]):
                    meta = data["metadatas"][i] if data.get("metadatas") else {}
                    doc_text = data["documents"][i] if data.get("documents") else ""
                    chunks_info.append({
                        "id": cid,
                        "text": doc_text[:200] + "..." if len(doc_text) > 200 else doc_text,
                        "source_file": meta.get("source_file", ""),
                        "source_location": meta.get("source_location", ""),
                        "doc_id": meta.get("doc_id", ""),
                        "chunk_index": meta.get("chunk_index", 0),
                    })
    except Exception:
        pass

    return {"data": {
        "module": module,
        "total": stats.get("count", 0),
        "chunks": chunks_info[:200],
        "chunks_total": len(chunks_info),
    }}

@router.get("/llm-config")
async def get_llm_config():
    """获取当前 LLM 配置"""
    cfg = load_llm_config()
    # 不返回完整 api_key，只返回掩码
    api_key = cfg.get("api_key", "")
    masked = ""
    if api_key:
        masked = api_key[:8] + "***" + api_key[-4:] if len(api_key) > 12 else "***"
    return {
        "data": {
            "provider": cfg.get("provider", "qwen"),
            "base_url": cfg.get("base_url", ""),
            "model": cfg.get("model", ""),
            "api_key_masked": masked,
            "configured": bool(api_key),
            "providers": LLM_PROVIDERS,
        }
    }

class LLMConfigUpdate(BaseModel):
    provider: str = "qwen"
    api_key: str = ""
    base_url: str = ""
    model: str = ""

@router.put("/llm-config")
async def update_llm_config(config: LLMConfigUpdate):
    """更新 LLM 配置"""
    cfg = {
        "provider": config.provider,
        "api_key": config.api_key,
        "base_url": config.base_url or LLM_PROVIDERS.get(config.provider, {}).get("base_url", ""),
        "model": config.model,
    }
    save_llm_config(cfg)
    rag_engine.reload_config()
    return {"data": cfg}

@router.post("/llm-config/test")
async def test_llm_connection():
    """测试 LLM API 连接"""
    result = rag_engine.test_connection()
    return {"data": result}

@router.get("/modules/{module}/documents")
async def get_module_documents(module: str):
    """获取指定模块已上传的文档列表
    
    PDF/PPT 文件没有向量化，无法通过向量库元数据查到，
    所以用文件名规则匹配（上传时 doc_id 是随机的，但文件本身保存在 uploads 目录，
    通过 _guess_module_from_filename 判断模块归属）。
    其他文件仍通过向量库查（更精准）。
    """
    if module not in [m.value for m in Module]:
        raise HTTPException(status_code=400, detail=f"无效模块: {module}")
    documents = []
    stats = vector_store.get_collection_stats(module)
    for f in UPLOAD_DIR.iterdir():
        if not f.is_file():
            continue
        parts = f.name.split("_", 1)
        doc_id = parts[0]
        filename = parts[1] if len(parts) > 1 else f.name
        ext = f.suffix.lower()

        # PDF/PPT：没有向量，通过文件名匹配模块
        if ext in (".pdf", ".pptx", ".ppt"):
            guessed = _guess_module_from_filename(filename)
            if guessed == module:
                documents.append({
                    "doc_id": doc_id,
                    "filename": filename,
                    "size": f.stat().st_size,
                    "saved_name": f.name,
                    "module": module,
                    "ext": ext,
                    "chunks": 0,
                    "module_total": stats.get("count", 0),
                    "preview_only": True,
                })
            continue

        # 其他文件：通过向量库元数据检查归属模块
        try:
            collection = vector_store._get_or_create_collection(module)
            if collection is not None:
                existing = collection.get(where={"doc_id": doc_id})
                if existing and existing.get("ids"):
                    documents.append({
                        "doc_id": doc_id,
                        "filename": filename,
                        "size": f.stat().st_size,
                        "saved_name": f.name,
                        "module": module,
                        "ext": ext,
                        "chunks": len(existing["ids"]),
                        "module_total": stats.get("count", 0),
                    })
        except Exception:
            pass
    return {"data": documents}

@router.get("/status")
async def get_system_status():
    return {
        "data": {
            "vector_store": vector_store.get_status(),
            "rag_engine": rag_engine.get_status(),
            "upload_dir": str(UPLOAD_DIR),
            "data_dir": str(UPLOAD_DIR.parent / "data"),
        }
    }
