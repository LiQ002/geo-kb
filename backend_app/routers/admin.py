import json
import hashlib
import shutil
import uuid
import os
from datetime import datetime
from pathlib import Path
from typing import Optional
from fastapi import APIRouter, UploadFile, File, Form, HTTPException, Depends, Request
from fastapi.responses import FileResponse, StreamingResponse, Response
from pydantic import BaseModel

from ..config import Module, MODULE_LABELS, MODULE_GEO_SCOPE, UPLOAD_DIR, DATA_DIR, IMAGES_DIR, MAX_FILE_SIZE_MB, LLM_PROVIDERS, load_llm_config, save_llm_config
from ..models import Chunk
from ..document_parser import DocumentParser
from ..blocks_converter import doc_content_to_blocks, get_blocks_stats, auto_select_template, llm_select_template
from ..image_extractor import extract_images
from ..vector_store import vector_store
from ..rag_engine import rag_engine
from ..auth import require_admin, require_kb, require_admin_or_kb, verify_admin_token, verify_kb_token, ALLOWED_FILE_EXTENSIONS

# 管理后台路由 — 默认需要 Admin 认证
# 部分 KB 可访问端点通过 require_admin_or_kb 覆盖
router = APIRouter(prefix="/api/admin", tags=["admin"])

parser = DocumentParser()

# 缓存目录
CACHE_DIR = DATA_DIR / "cache"
CACHE_DIR.mkdir(parents=True, exist_ok=True)

# 文档元数据文件（记录每个文档的 module / 上传时间 / 原始文件名）
DOC_META_FILE = DATA_DIR / "doc_meta.json"


def _load_doc_meta() -> dict:
    """加载文档元数据 {doc_id: {module, filename, upload_time, size}}"""
    if DOC_META_FILE.exists():
        try:
            with open(DOC_META_FILE, "r", encoding="utf-8") as f:
                return json.load(f)
        except Exception:
            pass
    return {}


def _save_doc_meta(meta: dict):
    """保存文档元数据"""
    with open(DOC_META_FILE, "w", encoding="utf-8") as f:
        json.dump(meta, f, ensure_ascii=False, indent=2)


def _record_doc(doc_id: str, filename: str, module: str, size: int):
    """记录/更新文档元数据"""
    meta = _load_doc_meta()
    meta[doc_id] = {
        "filename": filename,
        "module": module,
        "upload_time": datetime.now().isoformat(),
        "size": size,
    }
    _save_doc_meta(meta)


def _get_doc_module(doc_id: str) -> str:
    """从元数据获取文档的模块归属"""
    meta = _load_doc_meta()
    entry = meta.get(doc_id)
    if entry and entry.get("module"):
        return entry["module"]
    return ""  # 空字符串表示无记录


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

@router.get("/modules", dependencies=[Depends(require_admin)])
async def get_modules(scope: Optional[str] = None):
    """获取模块列表，支持按 geo_scope 过滤（domestic / overseas）"""
    result = []
    for m, label in MODULE_LABELS.items():
        geo_scope = MODULE_GEO_SCOPE.get(m, "domestic")
        if scope and scope != geo_scope:
            continue
        result.append({"value": m.value, "label": label, "geo_scope": geo_scope})
    return {"data": result}

@router.post("/upload", dependencies=[Depends(require_admin)])
async def upload_file(
    file: UploadFile = File(...),
    module: str = Form(...),
):
    if module not in [m.value for m in Module]:
        raise HTTPException(status_code=400, detail=f"无效的模块: {module}")

    # 安全：清洗文件名 — 只取文件名部分，移除路径分隔符和 ..
    raw_filename = file.filename or "unknown"
    safe_filename = Path(raw_filename).name  # 只取文件名，去除路径遍历
    if not safe_filename or safe_filename in (".", ".."):
        raise HTTPException(status_code=400, detail="非法文件名")

    # 安全：文件类型白名单校验
    file_ext = Path(safe_filename).suffix.lower()
    if file_ext not in ALLOWED_FILE_EXTENSIONS:
        raise HTTPException(status_code=400, detail=f"不支持的文件类型: {file_ext}")

    content = await file.read()
    if len(content) > MAX_FILE_SIZE_MB * 1024 * 1024:
        raise HTTPException(status_code=400, detail=f"文件超过{MAX_FILE_SIZE_MB}MB限制")

    doc_id = str(uuid.uuid4())[:12]
    saved_name = f"{doc_id}_{safe_filename}"
    saved_path = UPLOAD_DIR / saved_name

    # 安全校验：确保 saved_path 在 UPLOAD_DIR 范围内
    try:
        saved_path.resolve().relative_to(UPLOAD_DIR.resolve())
    except ValueError:
        raise HTTPException(status_code=400, detail="非法文件路径")

    # 重名文件检查
    existing_files = [f.name for f in UPLOAD_DIR.iterdir() if f.is_file()]
    name_conflict = any(
        fn.split("_", 1)[1] == safe_filename if "_" in fn else fn == safe_filename
        for fn in existing_files
        if fn != saved_name
    )

    with open(saved_path, "wb") as f:
        f.write(content)

    # 记录文档元数据（module / filename / size）
    _record_doc(doc_id, safe_filename, module, len(content))

    # 判断是否需要向量化：出海GEO只存储文件不做向量化
    mod_obj = Module(module)
    geo_scope = MODULE_GEO_SCOPE.get(mod_obj, "domestic")
    skip_vectorize = (geo_scope == "overseas")

    # PDF/PPT/出海GEO 只存文件供预览，不做向量化切分
    ext_lower = file_ext
    preview_only_exts = {".pdf", ".pptx", ".ppt"}
    if ext_lower in preview_only_exts or skip_vectorize:
        return {
            "data": {
                "doc_id": doc_id,
                "filename": safe_filename,
                "module": module,
                "module_label": MODULE_LABELS.get(mod_obj, ""),
                "chunks": 0,
                "vectorized": 0,
                "size": len(content),
                "preview_only": True,
                "skip_vectorize": skip_vectorize,
                "name_conflict": name_conflict,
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
            "filename": safe_filename,
            "module": module,
            "module_label": MODULE_LABELS.get(Module(module), ""),
            "chunks": len(chunks),
            "vectorized": added,
            "size": len(content),
            "name_conflict": name_conflict,
        }
    }

@router.get("/documents", dependencies=[Depends(require_admin)])
async def list_documents():
    meta = _load_doc_meta()
    documents = []
    for f in UPLOAD_DIR.iterdir():
        if f.is_file():
            parts = f.name.split("_", 1)
            doc_id = parts[0] if parts else ""
            filename = parts[1] if len(parts) > 1 else f.name
            # 从元数据获取 module，没有则空字符串
            doc_module = meta.get(doc_id, {}).get("module", "")
            documents.append({
                "doc_id": doc_id,
                "filename": filename,
                "size": f.stat().st_size,
                "saved_name": f.name,
                "module": doc_module,
                "upload_time": meta.get(doc_id, {}).get("upload_time", ""),
            })
    return {"data": documents}

@router.get("/documents/{doc_id}", dependencies=[Depends(require_admin)])
async def get_document(doc_id: str):
    for f in UPLOAD_DIR.iterdir():
        if f.is_file():
            parts = f.name.split("_", 1)
            if parts[0] == doc_id:  # 精确匹配 doc_id
                filename = parts[1] if len(parts) > 1 else f.name
                return {
                    "data": {
                        "doc_id": doc_id,
                        "filename": filename,
                        "size": f.stat().st_size,
                    }
                }
    raise HTTPException(status_code=404, detail="文档不存在")

@router.delete("/documents/{doc_id}", dependencies=[Depends(require_admin)])
async def delete_document(doc_id: str):
    deleted = False
    filename = ""
    for f in UPLOAD_DIR.iterdir():
        if f.is_file():
            parts = f.name.split("_", 1)
            if parts[0] == doc_id:  # 精确匹配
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
    # 清除元数据
    meta = _load_doc_meta()
    if doc_id in meta:
        del meta[doc_id]
        _save_doc_meta(meta)
    return {"data": {"deleted": deleted, "doc_id": doc_id, "filename": filename, "vectors_deleted": vector_deleted}}


class MoveModuleRequest(BaseModel):
    module: str


@router.put("/documents/{doc_id}/move", dependencies=[Depends(require_admin)])
async def move_document_module(doc_id: str, req: MoveModuleRequest):
    """移动文档到其他模块（更新元数据 + 旧模块删向量 + 新模块重新向量化）"""
    if req.module not in [m.value for m in Module]:
        raise HTTPException(status_code=400, detail=f"无效的模块: {req.module}")

    # 找到文件
    file_path = None
    filename = ""
    for f in UPLOAD_DIR.iterdir():
        if f.is_file():
            parts = f.name.split("_", 1)
            if parts[0] == doc_id:  # 精确匹配
                file_path = f
                filename = parts[1] if len(parts) > 1 else f.name
                break
    if not file_path:
        raise HTTPException(status_code=404, detail="文档不存在")

    old_module = _get_doc_module(doc_id)

    # 删除旧模块的向量
    vectors_deleted = 0
    if old_module and old_module != req.module:
        vectors_deleted = vector_store.delete_by_doc_id(old_module, doc_id)

    # 更新元数据
    meta = _load_doc_meta()
    if doc_id not in meta:
        meta[doc_id] = {}
    meta[doc_id]["module"] = req.module
    _save_doc_meta(meta)

    # 新模块重新向量化（如果不是 overseas / PDF / PPT）
    mod_obj = Module(req.module)
    geo_scope = MODULE_GEO_SCOPE.get(mod_obj, "domestic")
    skip_vectorize = (geo_scope == "overseas")
    ext_lower = Path(filename).suffix.lower()
    preview_only_exts = {".pdf", ".pptx", ".ppt"}

    chunks_created = 0
    vectorized = 0
    if not skip_vectorize and ext_lower not in preview_only_exts:
        try:
            chunks = parser.parse(str(file_path), req.module, doc_id)
            if chunks:
                vectorized = vector_store.add_chunks(chunks)
                chunks_created = len(chunks)
        except Exception:
            pass

    return {
        "data": {
            "doc_id": doc_id,
            "filename": filename,
            "old_module": old_module,
            "new_module": req.module,
            "vectors_deleted": vectors_deleted,
            "chunks_created": chunks_created,
            "vectorized": vectorized,
        }
    }

@router.get("/stats", dependencies=[Depends(require_admin)])
async def get_stats():
    stats = {}
    for m in Module:
        stats[m.value] = vector_store.get_collection_stats(m.value)
    return {"data": stats}

@router.post("/reindex", dependencies=[Depends(require_admin)])
async def reindex():
    results = {}
    # 正确清除所有旧向量：直接删除并重建 collection
    for m in Module:
        try:
            # 删除 collection 中所有向量
            collection = vector_store._get_or_create_collection(m.value)
            if collection is not None:
                all_data = collection.get()
                if all_data and all_data.get("ids"):
                    collection.delete(ids=all_data["ids"])
                results[m.value] = {"deleted_old": len(all_data.get("ids", []))}
            else:
                results[m.value] = {"deleted_old": 0}
        except Exception:
            results[m.value] = {"deleted_old": 0, "error": True}

    total_chunks = 0
    meta = _load_doc_meta()
    for f in UPLOAD_DIR.iterdir():
        if not f.is_file():
            continue
        parts = f.name.split("_", 1)
        doc_id = parts[0] if parts else ""
        # 优先从元数据获取 module
        module = meta.get(doc_id, {}).get("module", "")
        if not module:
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
    # 出海GEO关键词优先匹配
    overseas_mapping = {
        "出海": "overseas", "overseas": "overseas", "海外": "overseas",
    }
    is_overseas = False
    for key in overseas_mapping:
        if key in name:
            is_overseas = True
            break

    # 优先匹配复合关键词（如"GEO销售知识库"整体匹配 sales）
    # 避免文件名中包含其他模块关键词（如"服务交付FAQ"中的"服务"）导致误判
    compound_mapping = {
        "geo销售知识库": "sales", "geo销售话术": "sales",
        "销售知识库": "sales", "销售话术": "sales",
    }
    for key, mod in compound_mapping.items():
        if key in name:
            if is_overseas:
                return f"overseas_{mod}"
            return mod

    # 通用关键词映射（按优先级排序，靠前的优先级更高）
    mapping = [
        ("行业", "industry_access"), ("准入", "industry_access"), ("industry", "industry_access"),
        ("报价", "pricing"), ("价格", "pricing"), ("pricing", "pricing"),
        ("产品介绍", "product"), ("产品差异", "product"), ("介绍", "product"), ("product", "product"), ("产品", "product"),
        ("流程", "service"), ("sop", "service"), ("服务", "service"),
        ("话术", "sales"), ("销售", "sales"), ("sales", "sales"),
        ("案例", "cases"), ("成功", "cases"), ("case", "cases"),
        ("外宣", "marketing"), ("素材", "marketing"), ("marketing", "marketing"),
    ]
    for key, mod in mapping:
        if key in name:
            if is_overseas:
                return f"overseas_{mod}"
            return mod

    # 诊断 — 仅在出海模式下有效
    if is_overseas and ("诊断" in name or "diagnosis" in name):
        return "overseas_diagnosis"

    return None

class PreviewRequest(BaseModel):
    query: str
    module: Optional[str] = None
    top_k: int = 5

@router.post("/preview", dependencies=[Depends(require_admin)])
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
    """根据 doc_id 找到上传的文件（精确匹配 doc_id 前缀）"""
    for f in UPLOAD_DIR.iterdir():
        if f.is_file():
            parts = f.name.split("_", 1)
            if parts[0] == doc_id:  # 精确匹配
                return f
    return None


# ---------- DOCX 辅助函数 ----------

def _get_paragraph_style(p_elem, nsmap):
    """从段落 XML 元素提取样式名"""
    from lxml import etree
    pPr = p_elem.find('w:pPr', nsmap)
    if pPr is not None:
        pStyle = pPr.find('w:pStyle', nsmap)
        if pStyle is not None:
            val = pStyle.get('{http://schemas.openxmlformats.org/wordprocessingml/2006/main}val')
            if val:
                return val
    return "Normal"


def _parse_docx_runs(p_elem, nsmap, hyperlink_map):
    """从段落 XML 元素提取 runs（含富文本格式和超链接）"""
    from lxml import etree
    runs_info = []
    for child in p_elem:
        tag = etree.QName(child).localname
        if tag == 'r':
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
                        ri["size"] = int(sz_val) / 2
            runs_info.append(ri)
        elif tag == 'hyperlink':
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
    return runs_info


@router.get("/documents/{doc_id}/content", dependencies=[Depends(require_admin_or_kb)])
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

                # 收集 Excel 原始列宽（用于前端还原比例）
                col_widths = []
                for ci in range(1, len(rows[0]) + 1 if rows else 1):
                    col_letter = openpyxl.utils.get_column_letter(ci)
                    col_dim = ws.column_dimensions.get(col_letter)
                    if col_dim and col_dim.width:
                        # openpyxl 列宽单位 ≈ 字符数，转 px（1 unit ≈ 7px）
                        col_widths.append(max(int(col_dim.width * 7 + 5), 30))
                    else:
                        col_widths.append(80)  # 默认宽度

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
                    "col_widths": col_widths,
                    "images": images,
                    "has_images": len(ws._images) > 0 if hasattr(ws, "_images") else False,
                })
            wb.close()

        elif ext == ".docx":
            result["type"] = "docx"
            result["editable"] = True
            from docx import Document as DocxDocument
            doc = DocxDocument(str(f))
            # 构建超链接映射：rId → URL
            hyperlink_map = {}
            for rel in doc.part.rels.values():
                if "hyperlink" in rel.reltype:
                    hyperlink_map[rel.rId] = rel.target_ref

            # 统一遍历 body 子元素，保持图文表格的原始顺序
            from lxml import etree
            nsmap = {
                'w': 'http://schemas.openxmlformats.org/wordprocessingml/2006/main',
                'r': 'http://schemas.openxmlformats.org/officeDocument/2006/relationships',
                'wp': 'http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing',
                'a': 'http://schemas.openxmlformats.org/drawingml/2006/main',
                'pic': 'http://schemas.openxmlformats.org/drawingml/2006/picture',
            }
            body = doc.element.body
            paragraphs = []
            tables = []
            images = []  # 仍然收集，用于 image_extractor 的去重参考
            body_order = []  # 统一顺序列表: ["para:0", "table:0", "para:1", "image:rId7", ...]

            table_idx = 0
            for child in body:
                tag = etree.QName(child).localname
                if tag == 'p':
                    # 检查是否包含图片
                    drawings = child.findall('.//w:drawing', nsmap)
                    blips = child.findall('.//a:blip', nsmap)
                    image_rids = []
                    for blip in blips:
                        embed = blip.get('{http://schemas.openxmlformats.org/officeDocument/2006/relationships}embed')
                        if embed:
                            image_rids.append(embed)

                    if image_rids:
                        # 图片段落 — 记录 rId，后续 _enrich 按 rId 匹配
                        for rid in image_rids:
                            body_order.append({"type": "image", "rel_id": rid})
                            images.append({"rel_id": rid, "has_image": True})

                    # 同段落也可能有文字
                    texts = child.findall('.//w:t', nsmap)
                    text = ''.join(t.text or '' for t in texts).strip()
                    if text:
                        # 构建 runs
                        runs_info = _parse_docx_runs(child, nsmap, hyperlink_map)
                        para_idx = len(paragraphs)
                        paragraphs.append({
                            "text": text,
                            "style": _get_paragraph_style(child, nsmap),
                            "runs": runs_info,
                        })
                        body_order.append({"type": "paragraph", "para_idx": para_idx})

                elif tag == 'tbl':
                    # 提取表格
                    tbl_data = []
                    for tr in child.findall('w:tr', nsmap):
                        row_data = []
                        for tc in tr.findall('w:tc', nsmap):
                            cell_texts = []
                            for t in tc.findall('.//w:t', nsmap):
                                cell_texts.append(t.text or '')
                            row_data.append(''.join(cell_texts))
                        tbl_data.append(row_data)
                    tables.append(tbl_data)
                    body_order.append({"type": "table", "table_idx": table_idx})
                    table_idx += 1

            result["pages"] = [{"paragraphs": paragraphs, "tables": tables, "images": images, "body_order": body_order}]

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
        # DOCX 图片按 rel_id 匹配注入
        # extracted 中的 source 格式为 "docx:image{idx}"，但我们需要按 rId 匹配
        # 先构建 rId → extracted 映射（通过 image_extractor 的去重顺序）
        idx = 0
        # 如果 block 有 rel_id，按 rel_id 匹配；否则按顺序注入
        has_rel_id = any(b.get("rel_id") for b in blocks if b.get("type") == "image")
        if has_rel_id:
            for b in blocks:
                if b.get("type") == "image" and not b.get("src"):
                    rid = b.get("rel_id", "")
                    if rid and idx < len(extracted):
                        b["src"] = extracted[idx]["src"]
                        b["width"] = extracted[idx].get("width")
                        b["height"] = extracted[idx].get("height")
                        b["filename"] = extracted[idx].get("filename")
                        idx += 1
        else:
            # 旧格式：顺序注入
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


@router.get("/images/{doc_id}/{filename}", dependencies=[Depends(require_admin_or_kb)])
async def serve_image(doc_id: str, filename: str):
    """提供提取出的内嵌图片静态文件服务"""
    # 安全：防止路径穿越 — 解析后检查是否在 IMAGES_DIR 范围内
    img_path = (IMAGES_DIR / doc_id / filename).resolve()
    try:
        img_path.relative_to(IMAGES_DIR.resolve())
    except ValueError:
        raise HTTPException(status_code=400, detail="非法路径")
    if not img_path.is_file():
        raise HTTPException(status_code=404, detail="图片不存在")
    return FileResponse(str(img_path))


@router.get("/documents/{doc_id}/file", dependencies=[Depends(require_admin_or_kb)])
async def serve_document_file(doc_id: str):
    """#4 提供原始上传文件下载/原生预览（流式响应，避免大文件 OOM）"""
    f = _find_doc_file(doc_id)
    if f is None:
        raise HTTPException(status_code=404, detail="文档不存在")
    parts = f.name.split("_", 1)
    filename = parts[1] if len(parts) > 1 else f.name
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
    from urllib.parse import quote
    encoded_filename = quote(filename)
    headers = {
        'Content-Disposition': f'inline; filename*=utf-8\'\'{encoded_filename}',
    }

    def iterfile():
        with open(str(f), "rb") as file_obj:
            while True:
                chunk = file_obj.read(65536)
                if not chunk:
                    break
                yield chunk

    return StreamingResponse(iterfile(), media_type=ct, headers=headers)

class RevectorizeRequest(BaseModel):
    module: str = ""
    content: str = ""
    sheets: list = []  # Excel 编辑后的完整 sheet 数据
    docx_paras: list = []  # DOCX 编辑后的段落文本列表 [{text, style}]
    docx_tables: list = []  # DOCX 编辑后的表格数据 [[[row1cell1, row1cell2], [row2cell1, row2cell2]]]

@router.put("/documents/{doc_id}/revectorize", dependencies=[Depends(require_admin)])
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

    # DOCX: 写编辑后的段落和表格文本回原文件
    if ext == ".docx" and (req.docx_paras or req.docx_tables):
        try:
            from docx import Document as DocxDocument
            from lxml import etree
            doc = DocxDocument(str(f))
            nsmap = {
                'w': 'http://schemas.openxmlformats.org/wordprocessingml/2006/main',
            }
            body = doc.element.body
            para_idx = 0
            table_idx = 0
            for child in body:
                tag = etree.QName(child).localname
                if tag == 'p':
                    # 跳过图片段落（无纯文本段落在 paras 列表中）
                    texts = child.findall('.//w:t', nsmap)
                    text = ''.join(t.text or '' for t in texts).strip()
                    if text and para_idx < len(req.docx_paras):
                        new_text = req.docx_paras[para_idx].get("text", "")
                        if new_text != text:
                            # 修改第一个 w:t 的文本，清空其余的
                            if texts:
                                texts[0].text = new_text
                                for t in texts[1:]:
                                    t.text = ""
                        para_idx += 1
                elif tag == 'tbl':
                    if table_idx < len(req.docx_tables):
                        edited_rows = req.docx_tables[table_idx]
                        rows = child.findall('w:tr', nsmap)
                        for ri, tr in enumerate(rows):
                            if ri >= len(edited_rows):
                                break
                            tcs = tr.findall('w:tc', nsmap)
                            for ci, tc in enumerate(tcs):
                                if ci >= len(edited_rows[ri]):
                                    break
                                new_val = edited_rows[ri][ci]
                                # 找到第一个 w:t，设置文本，清空其余
                                cell_ts = tc.findall('.//w:t', nsmap)
                                if cell_ts:
                                    cell_ts[0].text = str(new_val) if new_val else ""
                                    for t in cell_ts[1:]:
                                        t.text = ""
                    table_idx += 1
            doc.save(str(f))
        except Exception as e:
            raise HTTPException(status_code=500, detail=f"DOCX写入失败: {str(e)}")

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
@router.get("/vectors/orphaned", dependencies=[Depends(require_admin)])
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

@router.delete("/vectors/orphaned", dependencies=[Depends(require_admin)])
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

@router.get("/vectors/{module}", dependencies=[Depends(require_admin)])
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

@router.get("/llm-config", dependencies=[Depends(require_admin)])
async def get_llm_config():
    """获取当前 LLM 配置"""
    cfg = load_llm_config()
    # 不返回完整 api_key，只返回掩码（仅末尾4位）
    api_key = cfg.get("api_key", "")
    masked = ""
    if api_key:
        masked = "****" + api_key[-4:] if len(api_key) > 4 else "****"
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

@router.put("/llm-config", dependencies=[Depends(require_admin)])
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

@router.post("/llm-config/test", dependencies=[Depends(require_admin)])
async def test_llm_connection():
    """测试 LLM API 连接"""
    result = rag_engine.test_connection()
    return {"data": result}

@router.get("/modules/{module}/documents", dependencies=[Depends(require_admin_or_kb)])
async def get_module_documents(module: str):
    """获取指定模块已上传的文档列表

    优先使用 doc_meta.json 中的模块分配来判断归属（用户选择 > 文件名猜测）。
    向量库仅用于获取 chunks 数量。如果元数据显示属于某模块但向量库中找不到，
    仍显示该文档并标记 chunks=0（提示需要重新向量化）。
    """
    if module not in [m.value for m in Module]:
        raise HTTPException(status_code=400, detail=f"无效模块: {module}")
    documents = []
    stats = vector_store.get_collection_stats(module)
    meta = _load_doc_meta()
    for f in UPLOAD_DIR.iterdir():
        if not f.is_file():
            continue
        parts = f.name.split("_", 1)
        doc_id = parts[0]
        filename = parts[1] if len(parts) > 1 else f.name
        ext = f.suffix.lower()

        # 优先从 doc_meta.json 获取模块归属
        doc_module = meta.get(doc_id, {}).get("module", "")

        # 如果元数据中没有记录，回退到文件名猜测
        if not doc_module:
            doc_module = _guess_module_from_filename(filename) or ""

        if doc_module != module:
            continue

        # PDF/PPT：仅预览，没有向量
        if ext in (".pdf", ".pptx", ".ppt"):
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

        # 其他文件：从向量库获取 chunks 数量
        chunks = 0
        try:
            collection = vector_store._get_or_create_collection(module)
            if collection is not None:
                existing = collection.get(where={"doc_id": doc_id})
                if existing and existing.get("ids"):
                    chunks = len(existing["ids"])
        except Exception:
            pass

        documents.append({
            "doc_id": doc_id,
            "filename": filename,
            "size": f.stat().st_size,
            "saved_name": f.name,
            "module": module,
            "ext": ext,
            "chunks": chunks,
            "module_total": stats.get("count", 0),
        })
    return {"data": documents}

@router.get("/marketing/materials", dependencies=[Depends(require_admin_or_kb)])
async def get_marketing_materials(scope: Optional[str] = None):
    """获取外宣素材卡片数据 — 从已上传的 marketing Excel 中提取素材列表
    scope=domestic → marketing 模块
    scope=overseas → overseas_marketing 模块
    """
    target_module = "overseas_marketing" if scope == "overseas" else "marketing"
    materials = []

    # 优先从 doc_meta.json 获取模块归属
    meta = _load_doc_meta()

    for f in UPLOAD_DIR.iterdir():
        if not f.is_file():
            continue
        parts = f.name.split("_", 1)
        doc_id = parts[0]
        filename = parts[1] if len(parts) > 1 else f.name
        ext = f.suffix.lower()
        if ext not in (".xlsx", ".xls"):
            continue
        # 检查是否属于 marketing 模块 — 优先用元数据，再用文件名猜测
        doc_module = meta.get(doc_id, {}).get("module", "")
        if not doc_module:
            doc_module = _guess_module_from_filename(filename)
        if doc_module != target_module:
            continue

        try:
            import openpyxl
            wb = openpyxl.load_workbook(str(f), data_only=True)
            ws = wb.active
            # 列: 上传日期 / 所属产品 / 产品版本 / 素材介绍 / 素材类型 / 外宣素材(链接) / 外宣文案
            for row in ws.iter_rows(min_row=2, values_only=True):
                if not row or not any(row):
                    continue
                upload_date = str(row[0] or "")[:10] if len(row) > 0 else ""
                product = str(row[1] or "") if len(row) > 1 else ""
                version = str(row[2] or "") if len(row) > 2 else ""
                intro = str(row[3] or "") if len(row) > 3 else ""
                mat_type = str(row[4] or "") if len(row) > 4 else ""
                mat_link = str(row[5] or "") if len(row) > 5 else ""
                copy_text = str(row[6] or "") if len(row) > 6 else ""
                if not intro and not mat_link:
                    continue
                materials.append({
                    "doc_id": doc_id,
                    "upload_date": upload_date,
                    "product": product,
                    "version": version,
                    "intro": intro,
                    "type": mat_type,
                    "link": mat_link,
                    "copy_text": copy_text,
                })
        except Exception:
            pass

    return {"data": materials}

@router.get("/training/courses", dependencies=[Depends(require_admin_or_kb)])
async def get_training_courses(
    category: Optional[str] = None,
    year: Optional[str] = None,
    q: Optional[str] = None,
):
    """获取培训课程列表（从 data/training_courses.json 读取）"""
    courses_file = DATA_DIR / "training_courses.json"
    if not courses_file.exists():
        return {"data": []}
    try:
        with open(courses_file, "r", encoding="utf-8") as f:
            courses = json.load(f)
    except Exception:
        return {"data": []}

    # 过滤
    filtered = []
    for c in courses:
        if category and c.get("category") != category:
            continue
        if year:
            cdate = c.get("date", "")
            if not cdate.startswith(year):
                continue
        if q:
            text = f"{c.get('title','')} {c.get('description','')} {c.get('category','')}".lower()
            if q.lower() not in text:
                continue
        filtered.append(c)

    # 按日期降序
    filtered.sort(key=lambda x: x.get("date", ""), reverse=True)
    return {"data": filtered}


class CourseCreate(BaseModel):
    title: str
    category: str
    date: str
    source: str
    url: str
    description: str = ""

class CourseUpdate(BaseModel):
    id: str
    title: Optional[str] = None
    category: Optional[str] = None
    date: Optional[str] = None
    source: Optional[str] = None
    url: Optional[str] = None
    description: Optional[str] = None

def _load_courses():
    courses_file = DATA_DIR / "training_courses.json"
    if not courses_file.exists():
        return []
    try:
        with open(courses_file, "r", encoding="utf-8") as f:
            return json.load(f)
    except Exception:
        return []

def _save_courses(courses):
    courses_file = DATA_DIR / "training_courses.json"
    with open(courses_file, "w", encoding="utf-8") as f:
        json.dump(courses, f, ensure_ascii=False, indent=2)

@router.post("/training/courses", dependencies=[Depends(require_admin)])
async def create_course(req: CourseCreate):
    courses = _load_courses()
    new_id = str(uuid.uuid4())[:12]
    course = {
        "id": new_id,
        "title": req.title,
        "category": req.category,
        "date": req.date,
        "source": req.source,
        "url": req.url,
        "description": req.description,
    }
    courses.append(course)
    _save_courses(courses)
    return {"data": course}

@router.put("/training/courses/{course_id}", dependencies=[Depends(require_admin)])
async def update_course(course_id: str, req: CourseUpdate):
    courses = _load_courses()
    found = None
    for c in courses:
        if c.get("id") == course_id:
            if req.title is not None: c["title"] = req.title
            if req.category is not None: c["category"] = req.category
            if req.date is not None: c["date"] = req.date
            if req.source is not None: c["source"] = req.source
            if req.url is not None: c["url"] = req.url
            if req.description is not None: c["description"] = req.description
            found = c
            break
    if not found:
        raise HTTPException(status_code=404, detail="课程不存在")
    _save_courses(courses)
    return {"data": found}

@router.delete("/training/courses/{course_id}", dependencies=[Depends(require_admin)])
async def delete_course(course_id: str):
    courses = _load_courses()
    before = len(courses)
    courses = [c for c in courses if c.get("id") != course_id]
    if len(courses) == before:
        raise HTTPException(status_code=404, detail="课程不存在")
    _save_courses(courses)
    return {"data": {"deleted": True, "id": course_id}}


# ---- iframe URL 配置 ----

IFRAME_CONFIG_FILE = DATA_DIR / "iframe_urls.json"

DEFAULT_IFRAME_URLS = {
    "geoanalyze": "https://geoanalyze.rocdesk.com/",
    "geotool": "https://geotool.rocdesk.com/",
}

def _load_iframe_urls():
    if not IFRAME_CONFIG_FILE.exists():
        return dict(DEFAULT_IFRAME_URLS)
    try:
        with open(IFRAME_CONFIG_FILE, "r", encoding="utf-8") as f:
            return json.load(f)
    except Exception:
        return dict(DEFAULT_IFRAME_URLS)

def _save_iframe_urls(urls):
    with open(IFRAME_CONFIG_FILE, "w", encoding="utf-8") as f:
        json.dump(urls, f, ensure_ascii=False, indent=2)

@router.get("/config/iframe-urls", dependencies=[Depends(require_admin_or_kb)])
async def get_iframe_urls():
    return {"data": _load_iframe_urls()}

class IframeUrlUpdate(BaseModel):
    geoanalyze: Optional[str] = None
    geotool: Optional[str] = None

@router.put("/config/iframe-urls", dependencies=[Depends(require_admin)])
async def update_iframe_urls(req: IframeUrlUpdate):
    urls = _load_iframe_urls()
    if req.geoanalyze is not None:
        urls["geoanalyze"] = req.geoanalyze
    if req.geotool is not None:
        urls["geotool"] = req.geotool
    _save_iframe_urls(urls)
    return {"data": urls}

@router.get("/status", dependencies=[Depends(require_admin)])
async def get_system_status():
    vs_status = vector_store.get_status()
    rag_status = rag_engine.get_status()
    # 安全：隐藏内部路径，不暴露服务器目录结构
    vs_status_safe = {
        k: v for k, v in vs_status.items()
        if k not in ("db_path",)
    }
    rag_status_safe = {
        k: v for k, v in rag_status.items()
        if k not in ("base_url",)
    }
    return {
        "data": {
            "vector_store": vs_status_safe,
            "rag_engine": rag_status_safe,
        }
    }


@router.get("/dashboard", dependencies=[Depends(require_admin)])
async def get_dashboard():
    """总览仪表盘：存储用量 + 向量统计 + 最近上传"""
    import os
    from datetime import datetime

    # 存储用量
    total_size = 0
    file_count = 0
    recent_files = []
    for f in UPLOAD_DIR.iterdir():
        if not f.is_file():
            continue
        stat = f.stat()
        total_size += stat.st_size
        file_count += 1
        parts = f.name.split("_", 1)
        doc_id = parts[0] if parts else ""
        filename = parts[1] if len(parts) > 1 else f.name
        recent_files.append({
            "doc_id": doc_id,
            "filename": filename,
            "size": stat.st_size,
            "mtime": stat.st_mtime,
            "module": _guess_module_from_filename(filename) or "",
        })
    recent_files.sort(key=lambda x: x["mtime"], reverse=True)
    recent_5 = recent_files[:5]
    for rf in recent_5:
        rf["mtime_str"] = datetime.fromtimestamp(rf["mtime"]).strftime("%Y-%m-%d %H:%M")
        del rf["mtime"]

    # 向量统计
    module_stats = {}
    total_vectors = 0
    for m in Module:
        s = vector_store.get_collection_stats(m.value)
        scope = MODULE_GEO_SCOPE.get(m, "domestic")
        module_stats[m.value] = {
            "label": MODULE_LABELS.get(m, ""),
            "count": s.get("count", 0),
            "scope": scope,
        }
        total_vectors += s.get("count", 0)

    # 孤立向量数
    existing_doc_ids = set()
    for f in UPLOAD_DIR.iterdir():
        if f.is_file():
            parts = f.name.split("_", 1)
            existing_doc_ids.add(parts[0])
    orphaned_count = 0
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
                        orphaned_count += 1
        except Exception:
            pass

    # LLM 状态
    llm_status = rag_engine.get_status()

    return {
        "data": {
            "storage": {
                "total_size_mb": round(total_size / 1024 / 1024, 1),
                "file_count": file_count,
            },
            "vectors": {
                "total": total_vectors,
                "orphaned_count": orphaned_count,
                "modules": module_stats,
            },
            "llm": {
                "configured": llm_status.get("configured", False),
                "degraded": llm_status.get("degraded", False),
                "provider_label": llm_status.get("provider_label", ""),
                "model": llm_status.get("model", ""),
            },
            "recent_uploads": recent_5,
        }
    }

