import os
import threading
import traceback
from pathlib import Path
from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

from .config import DIST_DIR
from .routers import admin, search, auth as auth_router
from .vector_store import vector_store
from .rag_engine import rag_engine

app = FastAPI(title="GEO 知识库系统", version="2.1.0")

# ============================================================
# CORS — 从环境变量读取允许的域名，不再使用通配符
# ============================================================
ALLOWED_ORIGINS = os.getenv(
    "GEO_CORS_ORIGINS",
    "http://localhost:5173,http://localhost:4173,http://localhost:3000,http://127.0.0.1:5173",
).split(",")

app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "DELETE", "PATCH", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type", "X-Admin-Token"],
)

# ============================================================
# 全局异常处理器 — 确保所有 500 错误返回 JSON 而非纯文本
# ============================================================
@app.exception_handler(Exception)
async def global_exception_handler(request: Request, exc: Exception):
    tb = traceback.format_exc()
    print(f"[UNHANDLED EXCEPTION] {request.method} {request.url.path}: {exc}")
    print(tb)
    return JSONResponse(
        status_code=500,
        content={"detail": "服务器内部错误", "type": type(exc).__name__},
    )

# ============================================================
# 路由注册
# ============================================================
app.include_router(auth_router.router)   # /api/auth/*（无需认证）
app.include_router(search.router)        # /api/search, /api/chat, /api/modules（需 KB 认证）
app.include_router(admin.router)         # /api/admin/*（混合认证：管理操作需 Admin，浏览操作接受 KB 或 Admin）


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
        "version": "2.1.0",
    }


# ============================================================
# SPA 静态文件服务 — 带路径遍历防护
# ============================================================
if DIST_DIR.exists():
    app.mount("/assets", StaticFiles(directory=str(DIST_DIR / "assets")), name="assets")

    @app.get("/{full_path:path}")
    async def spa_fallback(full_path: str):
        if full_path.startswith("api"):
            return JSONResponse({"error": "not found"}, status_code=404)

        # 路径遍历防护：解析后检查是否在 DIST_DIR 范围内
        file_path = (DIST_DIR / full_path).resolve()
        try:
            file_path.relative_to(DIST_DIR.resolve())
        except ValueError:
            # 路径逃逸出 DIST_DIR
            return JSONResponse({"error": "forbidden"}, status_code=403)

        if file_path.is_file():
            return FileResponse(str(file_path))
        return FileResponse(str(DIST_DIR / "index.html"))
else:
    @app.get("/")
    async def root():
        return {"message": "GEO 知识库 API", "docs": "/docs", "frontend": "未构建，请运行 npm run build"}
