from typing import Optional
from fastapi import APIRouter, Depends
from pydantic import BaseModel

from ..config import Module, MODULE_LABELS, TOP_K
from ..vector_store import vector_store
from ..rag_engine import rag_engine
from ..auth import require_kb

router = APIRouter(prefix="/api", tags=["search"], dependencies=[Depends(require_kb)])

class SearchRequest(BaseModel):
    query: str
    module: Optional[str] = None
    top_k: int = TOP_K

class ChatRequest(BaseModel):
    query: str
    module: Optional[str] = None
    history: list = []
    top_k: int = TOP_K

@router.post("/search")
async def search(req: SearchRequest):
    results = vector_store.search(req.query, module=req.module, top_k=req.top_k)
    return {
        "data": [
            {
                "text": r.chunk.text,
                "module": r.chunk.module,
                "module_label": MODULE_LABELS.get(Module(r.chunk.module) if r.chunk.module in [m.value for m in Module] else Module.INDUSTRY, ""),
                "source_file": r.chunk.source_file,
                "source_location": r.chunk.source_location,
                "page": r.chunk.page,
                "sheet": r.chunk.sheet,
                "score": round(r.score, 4),
            }
            for r in results
        ]
    }

@router.post("/chat")
async def chat(req: ChatRequest):
    result = rag_engine.query(
        user_query=req.query,
        module=req.module,
        history=req.history,
        top_k=req.top_k,
    )
    return {"data": result}

@router.get("/modules")
async def get_modules():
    from ..config import MODULE_LABELS, MODULE_GEO_SCOPE, Module
    return {
        "data": [
            {"value": m.value, "label": l, "geo_scope": MODULE_GEO_SCOPE.get(m, "domestic")}
            for m, l in MODULE_LABELS.items()
        ]
    }

@router.get("/modules/{module}/stats")
async def get_module_stats(module: str):
    if module not in [m.value for m in Module]:
        from fastapi import HTTPException
        raise HTTPException(status_code=400, detail="无效模块")
    return {"data": vector_store.get_collection_stats(module)}
