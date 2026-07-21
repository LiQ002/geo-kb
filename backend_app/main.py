import json
import threading
from pathlib import Path
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

from .config import DIST_DIR
from .routers import admin, search
from .vector_store import vector_store
from .rag_engine import rag_engine

app = FastAPI(title="GEO 知识库系统", version="2.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(search.router)
app.include_router(admin.router)


@app.on_event("startup")
def _on_startup():
    """启动时后台预加载 embedding 模型（不阻塞 HTTP 服务就绪）"""
    t = threading.Thread(target=vector_store.preload_embedding, daemon=True)
    t.start()

@app.get("/api/health")
async def health():
    return {
        "status": "ok",
        "message": "GEO 知识库后端运行中",
        "docs": "/docs",
    }

if DIST_DIR.exists():
    app.mount("/assets", StaticFiles(directory=str(DIST_DIR / "assets")), name="assets")

    @app.get("/{full_path:path}")
    async def spa_fallback(full_path: str):
        if full_path.startswith("api"):
            return JSONResponse({"error": "not found"}, status_code=404)
        file_path = DIST_DIR / full_path
        if file_path.is_file():
            return FileResponse(str(file_path))
        return FileResponse(str(DIST_DIR / "index.html"))
else:
    @app.get("/")
    async def root():
        return {"message": "GEO 知识库 API", "docs": "/docs", "frontend": "未构建，请运行 npm run build"}
