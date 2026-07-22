"""
认证路由 — 管理后台和知识库使用独立的登录/验证端点
"""

from fastapi import APIRouter, Request, HTTPException, Response, Depends
from pydantic import BaseModel, field_validator
from ..auth import (
    verify_admin_password, create_admin_token, verify_admin_token,
    verify_kb_password, create_kb_token, verify_kb_token,
    ADMIN_COOKIE_NAME, KB_COOKIE_NAME,
    change_admin_password, change_kb_password,
    require_admin,
)

router = APIRouter(prefix="/api/auth", tags=["auth"])


# ============================================================
# 管理后台认证
# ============================================================

class AdminLoginRequest(BaseModel):
    password: str


@router.post("/admin/login")
async def admin_login(req: AdminLoginRequest, response: Response):
    """管理后台登录"""
    if not verify_admin_password(req.password):
        raise HTTPException(status_code=401, detail="密码错误")
    token = create_admin_token()
    # 设置 HttpOnly Cookie（管理后台专用）
    is_https = req.headers.get("x-forwarded-proto") == "https"
    response.set_cookie(
        key=ADMIN_COOKIE_NAME,
        value=token,
        httponly=True,
        secure=is_https,
        samesite="lax",
        max_age=86400 * 7,
        path="/",
    )
    return {"data": {"token": token, "expires_in": 86400 * 7}}


@router.post("/admin/logout")
async def admin_logout(response: Response):
    """管理后台登出"""
    response.delete_cookie(ADMIN_COOKIE_NAME, path="/")
    return {"data": {"ok": True}}


@router.get("/admin/verify")
async def admin_verify(request: Request):
    """验证管理后台令牌是否有效"""
    token = request.cookies.get(ADMIN_COOKIE_NAME)
    if not token:
        auth_header = request.headers.get("Authorization", "")
        if auth_header.startswith("Bearer "):
            token = auth_header[7:]
    if not token:
        token = request.headers.get("X-Admin-Token", "")
    if not token:
        raise HTTPException(status_code=401, detail="未登录")
    payload = verify_admin_token(token)
    if not payload:
        raise HTTPException(status_code=401, detail="令牌无效或已过期")
    return {"data": {"valid": True, "username": payload.get("u", "admin")}}


# ============================================================
# 知识库前端认证
# ============================================================

class KBLoginRequest(BaseModel):
    password: str


@router.post("/kb/login")
async def kb_login(req: KBLoginRequest, response: Response):
    """知识库访问登录"""
    if not verify_kb_password(req.password):
        raise HTTPException(status_code=401, detail="访问密码错误")
    token = create_kb_token()
    # 设置 HttpOnly Cookie（知识库专用）
    response.set_cookie(
        key=KB_COOKIE_NAME,
        value=token,
        httponly=True,
        samesite="lax",
        max_age=86400 * 30,
        path="/",
    )
    return {"data": {"token": token, "expires_in": 86400 * 30}}


@router.post("/kb/logout")
async def kb_logout(response: Response):
    """知识库登出"""
    response.delete_cookie(KB_COOKIE_NAME, path="/")
    return {"data": {"ok": True}}


@router.get("/kb/verify")
async def kb_verify(request: Request):
    """验证知识库令牌是否有效"""
    token = request.cookies.get(KB_COOKIE_NAME)
    if not token:
        auth_header = request.headers.get("Authorization", "")
        if auth_header.startswith("Bearer "):
            token = auth_header[7:]
    if not token:
        token = request.headers.get("X-KB-Token", "")
    if not token:
        raise HTTPException(status_code=401, detail="需要访问密码")
    payload = verify_kb_token(token)
    if not payload:
        raise HTTPException(status_code=401, detail="令牌无效或已过期")
    return {"data": {"valid": True}}


# ============================================================
# 修改密码（需要 Admin 认证）
# ============================================================

class ChangeAdminPasswordRequest(BaseModel):
    old_password: str
    new_password: str

    @field_validator("new_password")
    @classmethod
    def validate_new_password(cls, v: str) -> str:
        if len(v) < 6:
            raise ValueError("新密码至少6位")
        if len(v) > 64:
            raise ValueError("新密码不能超过64位")
        return v


class ChangeKBPasswordRequest(BaseModel):
    old_password: str
    new_password: str

    @field_validator("new_password")
    @classmethod
    def validate_new_password(cls, v: str) -> str:
        if len(v) < 4:
            raise ValueError("新密码至少4位")
        if len(v) > 64:
            raise ValueError("新密码不能超过64位")
        return v


@router.post("/admin/change-password", dependencies=[Depends(require_admin)])
async def admin_change_password(req: ChangeAdminPasswordRequest, response: Response):
    """修改管理后台密码"""
    if not change_admin_password(req.old_password, req.new_password):
        raise HTTPException(status_code=400, detail="原密码错误")
    # 密码修改后清除旧 Cookie，要求重新登录
    response.delete_cookie(ADMIN_COOKIE_NAME, path="/")
    return {"data": {"ok": True, "message": "密码修改成功，请重新登录"}}


@router.post("/kb/change-password", dependencies=[Depends(require_admin)])
async def kb_change_password(req: ChangeKBPasswordRequest, response: Response):
    """修改知识库访问密码（仅管理员可操作）"""
    if not change_kb_password(req.old_password, req.new_password):
        raise HTTPException(status_code=400, detail="原密码错误")
    # KB 密码修改后清除旧 KB Cookie，要求知识库用户重新登录
    response.delete_cookie(KB_COOKIE_NAME, path="/")
    return {"data": {"ok": True, "message": "知识库密码修改成功，知识库用户需重新登录"}}
