from pathlib import Path
from typing import Optional
from .models import Chunk

class DocumentParser:
    SUPPORTED_EXTENSIONS = {".pdf", ".xlsx", ".xls", ".docx", ".doc", ".pptx", ".ppt", ".txt", ".md", ".csv", ".png", ".jpg", ".jpeg"}

    def parse(self, file_path: str, module: str, doc_id: str = "") -> list[Chunk]:
        p = Path(file_path)
        ext = p.suffix.lower()
        if ext == ".pdf":
            return self._parse_pdf(p, module, doc_id)
        elif ext in (".xlsx", ".xls"):
            return self._parse_excel(p, module, doc_id)
        elif ext == ".docx":
            return self._parse_docx(p, module, doc_id)
        elif ext == ".pptx":
            return self._parse_pptx(p, module, doc_id)
        elif ext in (".txt", ".md", ".csv"):
            return self._parse_text(p, module, doc_id)
        elif ext in (".png", ".jpg", ".jpeg"):
            return self._parse_image(p, module, doc_id)
        else:
            return self._parse_text(p, module, doc_id)

    def _parse_pdf(self, path: Path, module: str, doc_id: str) -> list[Chunk]:
        chunks = []
        try:
            import pdfplumber
        except ImportError:
            return [Chunk(text=path.read_text(encoding="utf-8", errors="ignore"), module=module, source_file=path.name, source_location="全文(无pdfplumber)", doc_id=doc_id, extra={"format": "pdf", "fallback": True})]
        with pdfplumber.open(str(path)) as pdf:
            total_pages = len(pdf.pages)
            # 先做全文扫描件检测：所有页都没文字且没表格但有图片
            per_page_scanned = []
            for i, page in enumerate(pdf.pages):
                text = page.extract_text() or ""
                tables = page.extract_tables()
                img_count = len(page.images) if hasattr(page, "images") and page.images else 0
                per_page_scanned.append((not text.strip() and not tables and img_count > 0, img_count))

            all_scanned = bool(per_page_scanned) and all(s for s, _ in per_page_scanned)

            # 全文扫描件：直接返回一个 Chunk，标明扫描件，供 RAG 跳过 LLM
            if all_scanned:
                img_total = sum(c for _, c in per_page_scanned)
                scan_note = f"扫描版 PDF（共 {total_pages} 页，含 {img_total} 张图片），未提取到文字层，不做 OCR。"
                return [Chunk(
                    text=scan_note, module=module, source_file=path.name,
                    source_location="全文(扫描件)", doc_id=doc_id,
                    extra={
                        "format": "pdf", "total_pages": total_pages,
                        "scanned": True, "image_total": img_total,
                    },
                )]

            for i, page in enumerate(pdf.pages):
                text = page.extract_text() or ""
                tables = page.extract_tables()
                for t_idx, table in enumerate(tables):
                    text += "\n\n[表格]\n" + self._table_to_text(table)
                # 提取页面内嵌图片标记
                if hasattr(page, "images") and page.images:
                    for idx in range(len(page.images)):
                        text += f"\n[IMAGE:pdf:{path.name}:page{i+1}:image{idx}]"
                # 提取超链接
                if hasattr(page, "hyperlinks") and page.hyperlinks:
                    for hl in page.hyperlinks:
                        text += f"\n[URL:{hl.get('uri', '')} {hl.get('text', '')}]"
                text = text.strip()
                page_scanned, img_cnt = per_page_scanned[i]
                # 扫描页：追加提示文本，让 RAG 能识别
                if page_scanned:
                    text = f"[扫描页提示] 第{i+1}页为扫描件（{img_cnt}张图片），无文字层，不做OCR。"
                if text:
                    chunks.append(Chunk(
                        text=text, module=module, source_file=path.name,
                        source_location=f"第{i+1}页", page=i+1, doc_id=doc_id,
                        extra={
                            "format": "pdf", "total_pages": total_pages,
                            "scanned_page": page_scanned,
                            "image_count": img_cnt,
                        }
                    ))
        return chunks

    def _parse_excel(self, path: Path, module: str, doc_id: str) -> list[Chunk]:
        chunks = []
        try:
            import openpyxl
        except ImportError:
            return [Chunk(text=path.read_text(encoding="utf-8", errors="ignore"), module=module, source_file=path.name, source_location="全文(无openpyxl)", doc_id=doc_id, extra={"format": "excel", "fallback": True})]
        wb = openpyxl.load_workbook(str(path), data_only=True, read_only=False)
        for sheet_name in wb.sheetnames:
            ws = wb[sheet_name]
            rows = list(ws.iter_rows())
            if not rows:
                continue
            # 带元标记的文本：超链接和图片以标记形式嵌入
            lines = []
            for row in rows:
                cells = []
                for cell in row:
                    val = str(cell.value) if cell.value is not None else ""
                    # 提取超链接
                    if cell.hyperlink:
                        val += f" [URL:{cell.hyperlink.target or ''}]"
                    cells.append(val)
                lines.append(" | ".join(cells))
            # 提取工作表内嵌图片
            if hasattr(ws, "_images") and ws._images:
                for idx, img in enumerate(ws._images):
                    lines.append(f"[IMAGE:excel:{path.name}:{sheet_name}:image{idx}]")
            text = "\n".join(lines)
            if text.strip():
                chunks.append(Chunk(
                    text=text, module=module, source_file=path.name,
                    source_location=f"Sheet: {sheet_name}", sheet=sheet_name, doc_id=doc_id,
                    extra={"format": "excel", "rows": len(rows)}
                ))
        wb.close()
        return chunks

    def _parse_docx(self, path: Path, module: str, doc_id: str) -> list[Chunk]:
        chunks = []
        try:
            from docx import Document as DocxDocument
        except ImportError:
            return [Chunk(text=path.read_text(encoding="utf-8", errors="ignore"), module=module, source_file=path.name, source_location="全文(无python-docx)", doc_id=doc_id, extra={"format": "docx", "fallback": True})]
        doc = DocxDocument(str(path))
        parts = []
        for para in doc.paragraphs:
            if para.text.strip():
                style = para.style.name if para.style else "Normal"
                prefix = ""
                if "Heading" in style:
                    level = int(style.split()[-1]) if style.split()[-1].isdigit() else 1
                    prefix = "#" * min(level, 6) + " "
                parts.append(prefix + para.text.strip())

        for table in doc.tables:
            rows = [[cell.text for cell in row.cells] for row in table.rows]
            parts.append("[表格]\n" + self._table_to_text(rows))

        # 提取内嵌图片标记
        img_idx = 0
        for rel in doc.part.rels.values():
            if "image" in rel.reltype:
                parts.append(f"[IMAGE:docx:{path.name}:image{img_idx}]")
                img_idx += 1

        text = "\n".join(parts)
        if text.strip():
            chunks.append(Chunk(
                text=text, module=module, source_file=path.name,
                source_location="全文", doc_id=doc_id,
                extra={"format": "docx", "paragraphs": len(doc.paragraphs), "images": img_idx}
            ))
        return chunks

    def _parse_pptx(self, path: Path, module: str, doc_id: str) -> list[Chunk]:
        chunks = []
        try:
            from pptx import Presentation
        except ImportError:
            return [Chunk(text=path.read_text(encoding="utf-8", errors="ignore"), module=module, source_file=path.name, source_location="全文(无python-pptx)", doc_id=doc_id, extra={"format": "pptx", "fallback": True})]
        prs = Presentation(str(path))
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
                    rows = [[cell.text for cell in row.cells] for row in table.rows]
                    texts.append("[表格]\n" + self._table_to_text(rows))
            if slide.has_notes_slide:
                note = slide.notes_slide.notes_text_frame.text.strip()
                if note:
                    texts.append(f"[备注] {note}")
            text = "\n".join(texts)
            if text.strip():
                chunks.append(Chunk(
                    text=text, module=module, source_file=path.name,
                    source_location=f"第{i+1}页", page=i+1, doc_id=doc_id,
                    extra={"format": "pptx", "total_slides": len(prs.slides)}
                ))
        return chunks

    def _parse_text(self, path: Path, module: str, doc_id: str) -> list[Chunk]:
        text = path.read_text(encoding="utf-8", errors="ignore")
        if text.strip():
            return [Chunk(
                text=text, module=module, source_file=path.name,
                source_location="全文", doc_id=doc_id,
                extra={"format": path.suffix.lstrip(".")}
            )]
        return []

    def _parse_image(self, path: Path, module: str, doc_id: str) -> list[Chunk]:
        try:
            from paddleocr import PaddleOCR
            ocr = PaddleOCR(use_angle_cls=True, lang="ch", show_log=False)
            result = ocr.ocr(str(path), cls=True)
            texts = []
            if result and result[0]:
                for line in result[0]:
                    texts.append(line[1][0])
            text = "\n".join(texts)
            if text.strip():
                return [Chunk(
                    text=text, module=module, source_file=path.name,
                    source_location="OCR识别", doc_id=doc_id,
                    extra={"format": "image", "ocr": True, "original_file": path.name}
                )]
        except ImportError:
            pass
        return []

    def _table_to_text(self, table) -> str:
        if not table:
            return ""
        lines = []
        for row in table:
            cells = [str(c) if c is not None else "" for c in row]
            lines.append(" | ".join(cells))
        return "\n".join(lines)
