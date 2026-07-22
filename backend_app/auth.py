"""
GEO 知识库系统 — 管理后台认证模块

设计原则：
- 知识库前端完全公开，无需认证
- 管理后台使用 JWT-like 签名令牌认证（独立密钥）
- 默认密码 admin123，可通过管理后台修改
"""

import os
import hashlib
import hmac
import time
import json
import secrets
from typing import Optional
from pathlib import Path

# ============================================================
# 配置 — 从环境变量读取，有安全默认值
# ============================================================

# 密码持久化文件
_PASSWORD_FILE = Path(__file__).parent.parent / "data" / "auth_passwords.json"


def _load_passwords() -> dict:
    """从文件加载密码哈希"""
    if _PASSWORD_FILE.is_file():
        try:
            with open(_PASSWORD_FILE, "r", encoding="utf-8") as f:
                return json.load(f)
        except Exception:
            pass
    return {}


def _save_passwords(data: dict):
    """保存密码哈希到文件"""
    _PASSWORD_FILE.parent.mkdir(parents=True, exist_ok=True)
    with open(_PASSWORD_FILE, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=2)


# 管理后台认证
_DEFAULT_ADMIN_PASSWORD_HASH = os.getenv(
    "GEO_ADMIN_PASSWORD_HASH",
    hashlib.sha256("admin123".encode()).hexdigest(),
)


def _get_admin_password_hash() -> str:
    """获取管理后台密码哈希（优先从文件读取）"""
    data = _load_passwords()
    return data.get("admin_password_hash", _DEFAULT_ADMIN_PASSWORD_HASH)


def _set_admin_password_hash(new_hash: str):
    """设置管理后台密码哈希（持久化到文件）"""
    data = _load_passwords()
    data["admin_password_hash"] = new_hash
    _save_passwords(data)


# 知识库前端认证
_DEFAULT_KB_PASSWORD = os.getenv("GEO_KB_PASSWORD", "88888888")


def _get_kb_password() -> str:
    """获取知识库访问密码（优先从文件读取）"""
    data = _load_passwords()
    return data.get("kb_password", _DEFAULT_KB_PASSWORD)


def _set_kb_password(new_password: str):
    """设置知识库访问密码（明文存储，因为需要用于精确匹配验证）"""
    data = _load_passwords()
    data["kb_password"] = new_password
    _save_passwords(data)


ADMIN_JWT_SECRET = os.getenv(
    "GEO_ADMIN_JWT_SECRET",
    secrets.token_urlsafe(32),  # 每次启动随机生成（生产环境应通过环境变量固定）
)
ADMIN_TOKEN_PREFIX = "geo_admin_"
ADMIN_COOKIE_NAME = "geo_admin_token"
ADMIN_TOKEN_EXPIRE_SECONDS = 86400 * 7  # 7天

# 知识库前端 — 无需认证（完全公开）
# KB 相关认证已废弃，保留函数仅为向后兼容
KB_TOKEN_SECRET = os.getenv(
    "GEO_KB_TOKEN_SECRET",
    secrets.token_urlsafe(32),
)
KB_TOKEN_PREFIX = "geo_kb_"
KB_COOKIE_NAME = "geo_kb_token"
KB_TOKEN_EXPIRE_SECONDS = 86400 * 30  # 30天


# ============================================================
# 工具函数
# ============================================================

def _hash_token(payload: str, secret: str) -> str:
    """HMAC-SHA256 签名"""
    return hmac.new(secret.encode(), payload.encode(), hashlib.sha256).hexdigest()


def _create_token(prefix: str, secret: str, expire_seconds: int, extra: dict = None) -> str:
    """创建签名令牌：prefix.timestamp_nonce.extra.hmac"""
    timestamp = int(time.time())
    nonce = secrets.token_hex(8)
    body = json.dumps({"t": timestamp, "e": timestamp + expire_seconds, "n": nonce, **(extra or {})})
    import base64
    body_b64 = base64.urlsafe_b64encode(body.encode()).decode().rstrip("=")
    sig = _hash_token(body_b64, secret)
    return f"{prefix}{body_b64}.{sig}"


def _verify_token(token: str, prefix: str, secret: str) -> Optional[dict]:
    """验证令牌，返回 payload 或 None"""
    if not token or not token.startswith(prefix):
        return None
    raw = token[len(prefix):]
    parts = raw.split(".", 1)
    if len(parts) != 2:
        return None
    body_b64, sig = parts
    expected_sig = _hash_token(body_b64, secret)
    if not hmac.compare_digest(sig, expected_sig):
        return None
    # 补齐 base64 padding
    padding = 4 - len(body_b64) % 4
    if padding != 4:
        body_b64 += "=" * padding
    try:
        import base64
        body = json.loads(base64.urlsafe_b64decode(body_b64))
    except Exception:
        return None
    # 检查过期
    if int(time.time()) > body.get("e", 0):
        return None
    return body


# ============================================================
# 管理后台认证
# ============================================================

def verify_admin_password(password: str) -> bool:
    """验证管理后台密码"""
    input_hash = hashlib.sha256(password.encode()).hexdigest()
    return hmac.compare_digest(input_hash, _get_admin_password_hash())


def create_admin_token(username: str = "admin") -> str:
    """创建管理后台 JWT-like 令牌"""
    return _create_token(ADMIN_TOKEN_PREFIX, ADMIN_JWT_SECRET, ADMIN_TOKEN_EXPIRE_SECONDS, {"u": username})


def verify_admin_token(token: str) -> Optional[dict]:
    """验证管理后台令牌"""
    return _verify_token(token, ADMIN_TOKEN_PREFIX, ADMIN_JWT_SECRET)


# ============================================================
# 知识库前端 — 无需认证（已废弃，保留兼容）
# ============================================================

def verify_kb_password(password: str) -> bool:
    """验证知识库访问密码（已废弃，始终返回 True）"""
    return True


def create_kb_token() -> str:
    """创建知识库访问令牌（已废弃，仍返回令牌以兼容旧逻辑）"""
    return _create_token(KB_TOKEN_PREFIX, KB_TOKEN_SECRET, KB_TOKEN_EXPIRE_SECONDS)


def verify_kb_token(token: str) -> Optional[dict]:
    """验证知识库令牌（已废弃，始终返回有效）"""
    return {"t": int(time.time()), "e": int(time.time()) + 86400 * 30, "n": "deprecated"}


# ============================================================
# 修改密码
# ============================================================

def change_admin_password(old_password: str, new_password: str) -> bool:
    """修改管理后台密码，验证旧密码后写入新哈希。返回是否成功。"""
    if not verify_admin_password(old_password):
        return False
    new_hash = hashlib.sha256(new_password.encode()).hexdigest()
    _set_admin_password_hash(new_hash)
    return True


def change_kb_password(old_password: str, new_password: str) -> bool:
    """修改知识库访问密码（已废弃，知识库无需密码）"""
    return True


# ============================================================
# FastAPI 依赖
# ============================================================

from fastapi import Request, HTTPException, Header


async def require_admin(request: Request) -> dict:
    """管理后台 API 依赖 — 从 Cookie 或 Authorization Header 获取令牌"""
    token = None
    # 1. 从 Cookie 获取
    token = request.cookies.get(ADMIN_COOKIE_NAME)
    # 2. 从 Authorization Header 获取
    if not token:
        auth_header = request.headers.get("Authorization", "")
        if auth_header.startswith("Bearer "):
            token = auth_header[7:]
    # 3. 从自定义 Header 获取
    if not token:
        token = request.headers.get("X-Admin-Token", "")

    if not token:
        raise HTTPException(status_code=401, detail="未登录，请先认证", headers={"WWW-Authenticate": "Bearer"})

    payload = verify_admin_token(token)
    if not payload:
        raise HTTPException(status_code=401, detail="令牌无效或已过期", headers={"WWW-Authenticate": "Bearer"})

    return payload


async def require_kb(request: Request) -> dict:
    """知识库 API 依赖 — 已废弃，知识库无需认证，直接放行"""
    return {"scope": "kb", "public": True}


# ============================================================
# 双通道认证 — 接受 Admin 或 KB Token
# ============================================================

async def require_admin_or_kb(request: Request) -> dict:
    """接受 Admin Token 或直接放行（知识库无需认证）
    如果有 Admin Token，验证之；否则直接放行（KB 端点公开）
    """
    # 1. 尝试 Admin Token（Cookie / Header / query param）
    token = request.cookies.get(ADMIN_COOKIE_NAME)
    if not token:
        auth_header = request.headers.get("Authorization", "")
        if auth_header.startswith("Bearer "):
            token = auth_header[7:]
    if not token:
        token = request.query_params.get("token", "")
        if token and not token.startswith(ADMIN_TOKEN_PREFIX):
            token = None
    if not token:
        token = request.headers.get("X-Admin-Token", "")

    if token:
        payload = verify_admin_token(token)
        if payload:
            return payload

    # 知识库无需认证，直接放行
    return {"scope": "kb", "public": True}


# ============================================================
# 允许文件类型白名单
# ============================================================

ALLOWED_FILE_EXTENSIONS = {
    ".pdf", ".docx", ".doc", ".xlsx", ".xls", ".pptx", ".ppt",
    ".md", ".txt", ".csv",
    ".png", ".jpg", ".jpeg", ".gif", ".webp",
}

ALLOWED_MIME_TYPES = {
    "application/pdf",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    "application/vnd.ms-excel",
    "application/vnd.ms-powerpoint",
    "application/msword",
    "text/plain", "text/markdown", "text/csv",
    "image/png", "image/jpeg", "image/gif", "image/webp",
}
