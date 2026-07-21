"""
#6 内嵌图片提取器

从 Excel / DOCX / PDF 中提取内嵌图片字节，存到 data/images/{doc_id}/ 目录。
返回 [{filename, src, mime, width, height, source}] 列表。

src 字段供前端 <img src> 直接使用，格式：/api/images/{doc_id}/{filename}
"""
from pathlib import Path
from typing import Any
from hashlib import md5

from .config import IMAGES_DIR


def extract_images(file_path: str, doc_id: str) -> list[dict]:
    """从文件中提取内嵌图片，返回图片信息列表。

    Args:
        file_path: 上传文件的绝对路径
        doc_id: 文档 ID，用于隔离不同文档的图片

    Returns:
        [{filename, src, mime, width, height, source}]
        src 字段可直接用于前端 img src
    """
    p = Path(file_path)
    ext = p.suffix.lower()
    if ext in (".xlsx", ".xls"):
        return _extract_excel_images(p, doc_id)
    elif ext == ".docx":
        return _extract_docx_images(p, doc_id)
    elif ext == ".pdf":
        return _extract_pdf_images(p, doc_id)
    elif ext == ".pptx":
        return _extract_pptx_images(p, doc_id)
    return []


def _save_image(doc_id: str, data: bytes, suffix: str, source: str, idx: int) -> dict | None:
    """保存图片字节到 data/images/{doc_id}/ 目录，返回图片信息"""
    if not data or len(data) < 100:
        # 过滤太小的图片（可能是图标/占位符）
        return None
    img_dir = IMAGES_DIR / doc_id
    img_dir.mkdir(parents=True, exist_ok=True)
    # 用内容 hash 去重
    h = md5(data).hexdigest()[:10]
    filename = f"img_{idx:03d}_{h}.{suffix}"
    out_path = img_dir / filename
    if not out_path.exists():
        out_path.write_bytes(data)

    mime_map = {
        "png": "image/png",
        "jpg": "image/jpeg",
        "jpeg": "image/jpeg",
        "gif": "image/gif",
        "bmp": "image/bmp",
        "webp": "image/webp",
        "emf": "image/emf",
        "wmf": "image/wmf",
        "tiff": "image/tiff",
    }
    return {
        "filename": filename,
        "src": f"/api/admin/images/{doc_id}/{filename}",
        "mime": mime_map.get(suffix, "image/png"),
        "size": len(data),
        "source": source,
    }


def _extract_excel_images(path: Path, doc_id: str) -> list[dict]:
    """从 Excel 提取工作表内嵌图片"""
    try:
        import openpyxl
    except ImportError:
        return []
    results: list[dict] = []
    idx = 0
    wb = openpyxl.load_workbook(str(path), data_only=True)
    for sn in wb.sheetnames:
        ws = wb[sn]
        if not hasattr(ws, "_images") or not ws._images:
            continue
        for img in ws._images:
            try:
                # openpyxl image 对象 .ref 是 PIL Image
                from io import BytesIO
                buf = BytesIO()
                fmt = (img.format or "PNG").lower()
                if fmt == "jpeg":
                    fmt = "jpg"
                img.ref.save(buf, format=fmt.upper() if fmt != "jpg" else "JPEG")
                info = _save_image(doc_id, buf.getvalue(), fmt, f"excel:{sn}:image{idx}", idx)
                if info:
                    info["sheet"] = sn
                    info["width"] = getattr(img.ref, "width", None)
                    info["height"] = getattr(img.ref, "height", None)
                    results.append(info)
                    idx += 1
            except Exception:
                continue
    wb.close()
    return results


def _extract_docx_images(path: Path, doc_id: str) -> list[dict]:
    """从 DOCX 提取内嵌图片（通过 rels 遍历 image parts）"""
    try:
        from docx import Document as DocxDocument
    except ImportError:
        return []
    doc = DocxDocument(str(path))
    results: list[dict] = []
    idx = 0
    seen_parts = set()
    for rel in doc.part.rels.values():
        if "image" not in rel.reltype:
            continue
        try:
            part = rel.target_part
            # 去重：同一个 image part 可能被多个 rel 引用
            if id(part) in seen_parts:
                continue
            seen_parts.add(id(part))
            blob = part.blob
            # 从 content_type 推断后缀
            ct = part.content_type or "image/png"
            suffix = ct.split("/")[-1]
            if suffix == "jpeg":
                suffix = "jpg"
            if suffix not in ("png", "jpg", "jpeg", "gif", "bmp", "webp", "tiff", "emf", "wmf"):
                suffix = "png"
            info = _save_image(doc_id, blob, suffix, f"docx:image{idx}", idx)
            if info:
                results.append(info)
                idx += 1
        except Exception:
            continue
    return results


def _extract_pdf_images(path: Path, doc_id: str) -> list[dict]:
    """从 PDF 提取页面内嵌图片。

    用 pypdf 提取（如果装了），否则降级用 pdfplumber 的 page.images 定位 + page.to_image 截图。
    """
    results: list[dict] = []
    idx = 0

    # 方案1: pypdf 提取 XObject 图片字节
    try:
        from pypdf import PdfReader
        reader = PdfReader(str(path))
        for pno, page in enumerate(reader.pages):
            try:
                resources = page.get("/Resources", {})
                xobjects = resources.get("/XObject", {})
                if hasattr(xobjects, "get_object"):
                    xobjects = xobjects.get_object()
                for name, xobj_ref in xobjects.items():
                    try:
                        xobj = xobj_ref.get_object()
                        if xobj.get("/Subtype") != "/Image":
                            continue
                        data = xobj.get_data()  # 解码后的字节
                        # 推断格式
                        filters = xobj.get("/Filter", "")
                        if isinstance(filters, list):
                            filters = " ".join(str(f) for f in filters)
                        filters = str(filters).lower()
                        if "dctdecode" in filters:
                            suffix = "jpg"
                        elif "fl89decode" in filters or "flatedecode" in filters:
                            suffix = "png"  # 实际是 raw bytes，但写成 png 兼容前端
                            # 裸数据不能直接当 png，需要重组装，这里降级跳过
                            try:
                                from PIL import Image
                                import io
                                w = int(xobj.get("/Width", 0))
                                h = int(xobj.get("/Height", 0))
                                cs = str(xobj.get("/ColorSpace", "/DeviceRGB"))
                                if "RGB" in cs or "RGB" in cs.upper():
                                    mode = "RGB"
                                elif "Gray" in cs or "Gray" in cs.upper():
                                    mode = "L"
                                else:
                                    mode = "RGB"
                                img = Image.frombytes(mode, (w, h), data)
                                buf = io.BytesIO()
                                img.save(buf, format="PNG")
                                data = buf.getvalue()
                                suffix = "png"
                            except Exception:
                                continue
                        elif "jpxdecode" in filters:
                            suffix = "jpg"
                        else:
                            suffix = "png"

                        info = _save_image(doc_id, data, suffix, f"pdf:page{pno+1}:image{idx}", idx)
                        if info:
                            info["page"] = pno + 1
                            info["width"] = int(xobj.get("/Width", 0)) or None
                            info["height"] = int(xobj.get("/Height", 0)) or None
                            results.append(info)
                            idx += 1
                    except Exception:
                        continue
            except Exception:
                continue
        if results:
            return results
    except ImportError:
        pass
    except Exception:
        pass

    # 方案2: 降级用 pdfplumber + Pillow 截图整页（仅在有图片的页）
    try:
        import pdfplumber
        from PIL import Image
        import io
        with pdfplumber.open(str(path)) as pdf:
            for pno, page in enumerate(pdf.pages):
                if not hasattr(page, "images") or not page.images:
                    continue
                # 只对前 10 页截图，避免大 PDF 太慢
                if pno >= 10:
                    break
                try:
                    im = page.to_image(resolution=100)
                    buf = io.BytesIO()
                    im.original.save(buf, format="PNG")
                    info = _save_image(doc_id, buf.getvalue(), "png", f"pdf:page{pno+1}:screenshot", idx)
                    if info:
                        info["page"] = pno + 1
                        info["width"] = im.original.width
                        info["height"] = im.original.height
                        results.append(info)
                        idx += 1
                except Exception:
                    continue
    except ImportError:
        pass
    except Exception:
        pass

    return results


def _extract_pptx_images(path: Path, doc_id: str) -> list[dict]:
    """从 PPTX 提取幻灯片内嵌图片"""
    try:
        from pptx import Presentation
    except ImportError:
        return []
    prs = Presentation(str(path))
    results: list[dict] = []
    idx = 0
    for sno, slide in enumerate(prs.slides):
        for shape in slide.shapes:
            if shape.shape_type != 13:  # PICTURE
                continue
            try:
                img = shape.image
                blob = img.blob
                ct = img.content_type or "image/png"
                suffix = ct.split("/")[-1]
                if suffix == "jpeg":
                    suffix = "jpg"
                if suffix not in ("png", "jpg", "jpeg", "gif", "bmp", "webp", "tiff", "emf", "wmf"):
                    suffix = "png"
                info = _save_image(doc_id, blob, suffix, f"pptx:slide{sno+1}:image{idx}", idx)
                if info:
                    info["slide"] = sno + 1
                    results.append(info)
                    idx += 1
            except Exception:
                continue
    return results
