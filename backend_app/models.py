from dataclasses import dataclass, field
from typing import Optional
import uuid

@dataclass
class Chunk:
    text: str
    module: str
    source_file: str
    source_location: str = ""
    chunk_index: int = 0
    page: Optional[int] = None
    sheet: Optional[str] = None
    doc_id: str = ""
    extra: dict = field(default_factory=dict)

    def to_dict(self) -> dict:
        # ChromaDB metadata 不支持 None，过滤掉 None 值
        d = {
            "module": self.module,
            "source_file": self.source_file,
            "source_location": self.source_location or "",
            "chunk_index": self.chunk_index,
            "doc_id": self.doc_id or "",
        }
        if self.page is not None:
            d["page"] = self.page
        if self.sheet is not None:
            d["sheet"] = self.sheet
        # extra 里也过滤 None
        if self.extra:
            for k, v in self.extra.items():
                if v is not None and isinstance(v, (str, int, float, bool)):
                    d[k] = v
        return d

@dataclass
class SearchResult:
    chunk: Chunk
    score: float
