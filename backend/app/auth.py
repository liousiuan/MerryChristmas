import hashlib
import hmac
import ipaddress
import os
import secrets
import time
from typing import Annotated

from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError
from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import Field
from sqlalchemy import delete
from sqlalchemy.orm import Session

from .config import SECURE_COOKIES
from .database import Administrator, DB, LoginRate, LoginSession, studio_settings, write
from .schemas import StudioModel

ADMIN_COOKIE = "studio_admin"
VISITOR_COOKIE = "studio_visitor"
AUTH_TTL = 12 * 60 * 60
hasher = PasswordHasher()
router = APIRouter(prefix="/api")


class Login(StudioModel):
    username: str = Field(min_length=1, max_length=48)
    password: str = Field(min_length=1, max_length=256)


class Setup(Login):
    username: str = Field(min_length=3, max_length=48)
    password: str = Field(min_length=12, max_length=256)
    token: str = Field("", max_length=256)


class PasswordChange(StudioModel):
    current: str = Field(min_length=1, max_length=256)
    password: str = Field(min_length=12, max_length=256)


class VisitorPassword(StudioModel):
    password: str = Field(min_length=1, max_length=256)


def digest(value: str):
    return hashlib.sha256(value.encode()).hexdigest()


def verify(password: str, password_hash: str):
    try:
        return hasher.verify(password_hash, password)
    except (VerificationError, InvalidHashError):
        return False


def session_valid(request: Request, db: Session, kind: str):
    cookie = request.cookies.get(ADMIN_COOKIE if kind == "admin" else VISITOR_COOKIE, "")
    if not 32 <= len(cookie) <= 100:
        return False
    session = db.get(LoginSession, digest(cookie))
    return bool(session and session.kind == kind and session.expires_at > int(time.time()))


def require_admin(request: Request, db: DB):
    if not session_valid(request, db, "admin"):
        raise HTTPException(401, "请先登录 Christmas Studio。")


Admin = Annotated[None, Depends(require_admin)]


def can_visit(request: Request, db: Session):
    return (not studio_settings(db).visitor_password_hash
            or session_valid(request, db, "visitor") or session_valid(request, db, "admin"))


def require_visitor(request: Request, db: Session):
    if not can_visit(request, db):
        raise HTTPException(401, "此作品需要访问密码。")


def issue_session(request: Request, response: Response, db: Session, kind: str):
    token = secrets.token_urlsafe(32)
    now = int(time.time())
    db.execute(delete(LoginSession).where(LoginSession.expires_at <= now))
    db.add(LoginSession(token_hash=digest(token), kind=kind, expires_at=now + AUTH_TTL))
    response.set_cookie(ADMIN_COOKIE if kind == "admin" else VISITOR_COOKIE, token,
                        max_age=AUTH_TTL, httponly=True, samesite="lax",
                        secure=request.url.scheme == "https" or SECURE_COOKIES)


def consume_attempt(db: Session, request: Request, kind: str):
    key = digest(f"{kind}:{request.client.host if request.client else 'unknown'}")
    now = int(time.time())
    with write(db):
        db.execute(delete(LoginRate).where(LoginRate.started_at < now - 900))
        rate = db.get(LoginRate, key)
        if rate is None:
            db.add(LoginRate(key=key, started_at=now, attempts=1))
        elif rate.attempts >= 8:
            raise HTTPException(429, "尝试次数过多，请稍后再试。", headers={"Retry-After": "900"})
        else:
            rate.attempts += 1
    return key


def setup_allowed(request: Request, token: str):
    configured = os.environ.get("STUDIO_SETUP_TOKEN", "")
    if configured:
        return hmac.compare_digest(configured.encode(), token.encode())
    if SECURE_COOKIES:
        return False
    try:
        return (bool(request.client) and ipaddress.ip_address(request.client.host).is_loopback
                and request.url.hostname in {"localhost", "127.0.0.1", "::1"})
    except ValueError:
        return False


@router.get("/bootstrap")
def bootstrap(request: Request, db: DB):
    return {"initialized": db.get(Administrator, 1) is not None,
            "authenticated": session_valid(request, db, "admin"),
            "private": bool(studio_settings(db).visitor_password_hash),
            "setupNeedsToken": bool(os.environ.get("STUDIO_SETUP_TOKEN"))}


@router.post("/auth/setup", status_code=201)
def setup(body: Setup, request: Request, response: Response, db: DB):
    if not setup_allowed(request, body.token):
        raise HTTPException(403, "请在服务器本机初始化管理员，或输入部署者提供的初始化令牌。")
    if not all(char.isalnum() or char in "._-" for char in body.username):
        raise HTTPException(422, "账号仅支持文字、字母、数字和 . _ -。")
    with write(db):
        if db.get(Administrator, 1):
            raise HTTPException(409, "管理员已经初始化，请登录。")
        db.add(Administrator(id=1, username=body.username, password_hash=hasher.hash(body.password)))
        issue_session(request, response, db, "admin")
    return {"username": body.username}


@router.post("/auth/login")
def login(body: Login, request: Request, response: Response, db: DB):
    rate = consume_attempt(db, request, "admin")
    admin = db.get(Administrator, 1)
    if not admin or not verify(body.password, admin.password_hash) or admin.username.casefold() != body.username.casefold():
        raise HTTPException(401, "账号或密码有误。")
    username, old_hash = admin.username, admin.password_hash
    with write(db):
        if db.get(Administrator, 1).password_hash != old_hash:
            raise HTTPException(401, "密码已变更，请重新登录。")
        db.execute(delete(LoginRate).where(LoginRate.key == rate))
        issue_session(request, response, db, "admin")
    return {"username": username}


@router.post("/auth/visitor")
def visitor(body: VisitorPassword, request: Request, response: Response, db: DB):
    rate = consume_attempt(db, request, "visitor")
    old_hash = studio_settings(db).visitor_password_hash
    if not old_hash or not verify(body.password, old_hash):
        raise HTTPException(401, "访问密码有误。")
    with write(db):
        if studio_settings(db).visitor_password_hash != old_hash:
            raise HTTPException(401, "访问密码已变更，请重新输入。")
        db.execute(delete(LoginRate).where(LoginRate.key == rate))
        issue_session(request, response, db, "visitor")
    return {"ok": True}


@router.post("/auth/logout")
def logout(request: Request, response: Response, db: DB):
    token = request.cookies.get(ADMIN_COOKIE, "")
    with write(db):
        db.execute(delete(LoginSession).where(LoginSession.token_hash == digest(token), LoginSession.kind == "admin"))
    response.delete_cookie(ADMIN_COOKIE)
    return {"ok": True}


@router.post("/auth/password")
def password(body: PasswordChange, request: Request, response: Response, db: DB, _admin: Admin):
    with write(db):
        admin = db.get(Administrator, 1)
        if not verify(body.current, admin.password_hash):
            raise HTTPException(401, "原密码有误。")
        admin.password_hash = hasher.hash(body.password)
        db.execute(delete(LoginSession).where(LoginSession.kind == "admin"))
        issue_session(request, response, db, "admin")
    return {"ok": True}
