import re
from .models import Chunk

class ChunkSplitter:
    def __init__(self, chunk_size: int = 512, overlap: int = 50):
        self.chunk_size = chunk_size
        self.overlap = overlap

    def split(self, chunk: Chunk) -> list[Chunk]:
        text = chunk.text
        if len(text) <= self.chunk_size * 4:
            return [chunk]

        paragraphs = re.split(r'\n{2,}', text)
        chunks = []
        current = ""
        idx = 0

        for para in paragraphs:
            para = para.strip()
            if not para:
                continue

            if len(current) + len(para) + 1 <= self.chunk_size * 4:
                current = (current + "\n\n" + para).strip()
            else:
                if current:
                    idx = self._append(chunks, chunk, current, idx)
                    overlap_text = current[-self.overlap * 4:] if self.overlap > 0 else ""
                    current = (overlap_text + "\n\n" + para).strip()
                else:
                    sub_paras = self._split_long(para)
                    for sp in sub_paras:
                        idx = self._append(chunks, chunk, sp, idx)
                    current = ""

        if current.strip():
            idx = self._append(chunks, chunk, current, idx)

        return chunks if chunks else [chunk]

    def _append(self, chunks: list[Chunk], original: Chunk, text: str, idx: int) -> int:
        from dataclasses import replace
        new_chunk = replace(
            original,
            text=text.strip(),
            chunk_index=idx,
        )
        chunks.append(new_chunk)
        return idx + 1

    def _split_long(self, text: str) -> list[str]:
        max_len = self.chunk_size * 4
        if len(text) <= max_len:
            return [text]
        sentences = re.split(r'(?<=[。！？.!?；;])', text)
        parts = []
        current = ""
        for s in sentences:
            if len(current) + len(s) <= max_len:
                current += s
            else:
                if current:
                    parts.append(current)
                if len(s) > max_len:
                    for i in range(0, len(s), max_len):
                        parts.append(s[i:i+max_len])
                else:
                    current = s
        if current:
            parts.append(current)
        return parts
