# GEO 知识库系统

企业级 GEO（Generative Engine Optimization）知识库与销售辅助系统。

## 技术栈

| 层级 | 技术 | 版本 |
|------|------|------|
| 前端框架 | React 19 + TypeScript | React 19, TS 5.6 |
| 构建工具 | Vite 6 | 6.x |
| UI 样式 | Tailwind CSS + 内联样式 | Tailwind 3 |
| Excel 预览 | react-preview-excel + xlsx | - |
| 后端框架 | FastAPI (Python) | 0.115.6 |
| ASGI 服务器 | Uvicorn | 0.34.0 |
| 向量数据库 | ChromaDB | 0.6.3 |
| Embedding 模型 | BAAI/bge-large-zh-v1.5 (本地) | sentence-transformers 3.3.1 |
| LLM 接口 | OpenAI 兼容格式 (DeepSeek/通义千问/KIMI等) | httpx |
| 文档解析 | pdfplumber, python-docx, openpyxl, python-pptx | - |
| 认证 | HMAC-SHA256 签名令牌 + HttpOnly Cookie | - |

## 项目结构

```
geo-kb-v2/
├── src/                        # 前端源码
│   ├── App.tsx                 # 主应用（导航栏、路由、认证流程）
│   ├── api.ts                  # API 请求层
│   ├── pages/                  # 页面组件
│   │   ├── PricingPage.tsx     # 产品报价（功能对比表）
│   │   ├── ProductPage.tsx     # 产品介绍
│   │   ├── IndustryPage.tsx    # 行业准入
│   │   ├── ServicePage.tsx     # 服务流程
│   │   ├── CasesPage.tsx       # 成功案例
│   │   ├── MarketingPage.tsx   # 外宣素材
│   │   ├── ScriptsPage.tsx     # 销售培训资料
│   │   ├── AdminPage.tsx       # 管理后台
│   │   ├── AdminLoginPage.tsx  # 管理后台登录页
│   │   ├── OverseasPage.tsx          # 出海GEO通用模块页
│   │   ├── OverseasIndustryPage.tsx  # 出海行业准入（信息展示）
│   │   ├── OverseasCasesPage.tsx     # 出海成功案例（外部链接）
│   │   └── OverseasDiagnosisPage.tsx # 出海售前诊断
│   └── components/             # 通用组件
│       ├── ModuleBrowseView.tsx    # 文档浏览视图
│       ├── DocDetailPage.tsx       # 文档详情页
│       ├── NativePreview.tsx       # 文件预览
│       └── UniverSheet.tsx         # Excel 表格组件
├── backend_app/                # 后端源码
│   ├── main.py                 # FastAPI 主应用（CORS、SPA、全局异常处理）
│   ├── config.py               # 配置（路径、模块枚举、LLM 提供商）
│   ├── auth.py                 # 认证模块（令牌签发/验证、密码管理）
│   ├── vector_store.py         # 向量存储（ChromaDB + Embedding）
│   ├── rag_engine.py           # RAG 引擎（检索 + LLM 生成）
│   ├── parsers/                # 文档解析器
│   │   ├── pdf_parser.py
│   │   ├── docx_parser.py
│   │   ├── xlsx_parser.py
│   │   ├── pptx_parser.py
│   │   └── image_extractor.py
│   └── routers/                # API 路由
│       ├── admin.py            # 管理后台 API（上传/删除/文档管理）
│       ├── search.py           # 搜索 API（RAG 问答/模块浏览）
│       └── auth.py             # 认证 API（登录/验证/改密码）
├── data/                       # 运行时数据（不入 Git）
│   ├── chromadb/               # 向量数据库
│   ├── cache/                  # 文档解析缓存
│   ├── images/                 # 提取的内嵌图片
│   ├── doc_meta.json           # 文档元数据
│   └── auth_passwords.json     # 密码哈希（修改密码后生成）
├── uploads/                    # 上传文件（不入 Git）
├── dist/                       # 前端构建输出（不入 Git）
├── .env.example                # 环境变量模板
├── .gitignore
├── vite.config.ts              # Vite 配置
├── tsconfig.json
├── package.json
├── backend-requirements.txt    # Python 依赖
└── README.md
```

## 功能模块

### 国内 GEO
- **行业准入** — 行业是否能做 GEO 的准入判断资料
- **产品报价** — 套餐价格、功能对比明细表（Excel 解析展示）
- **产品介绍** — 产品功能说明文档
- **服务流程** — SOP 标准交付流程
- **成功案例** — 行业案例展示
- **外宣素材** — 宣传文案和推广素材

### 出海 GEO
- **行业准入** — 准入规则信息展示（标准 GEO vs 品牌 GEO）
- **产品报价 / 产品介绍 / 服务流程** — 文档浏览
- **售前诊断** — 外部 AI 工具嵌入
- **成功案例** — 外部案例系统链接引导
- **外宣素材** — 出海推广素材

### 销售培训
- **销售话术** — 完整销售知识库（10 个部分，支持 AI 问答）

### 管理后台
- **文档管理** — 上传/删除文档，按模块分类
- **向量管理** — 查看向量库状态
- **LLM 配置** — 配置 AI 模型提供商和 API Key
- **系统设置** — 修改管理后台密码
- **数据仪表盘** — 系统整体状态概览

## 快速开始

### 1. 环境要求

- Node.js >= 18
- Python >= 3.10
- 推荐使用虚拟环境（venv/conda）

### 2. 前端开发

```bash
# 安装依赖
npm install

# 开发模式启动（默认端口 5173，支持局域网访问）
npm run dev

# 生产构建
npm run build

# 预览生产构建
npm run preview
```

### 3. 后端开发

```bash
# 安装 Python 依赖（建议在虚拟环境中）
pip install -r backend-requirements.txt

# 启动后端（默认端口 8000）
python -m uvicorn backend_app.main:app --host 0.0.0.0 --port 8000 --reload
```

### 4. 环境变量配置

```bash
# 复制环境变量模板
cp .env.example .env

# 编辑 .env 文件，设置以下关键项：
# - GEO_ADMIN_JWT_SECRET     # JWT 密钥（生产环境必须固定）
# - GEO_ADMIN_PASSWORD_HASH   # 管理后台密码哈希
# - GEO_CORS_ORIGINS          # 允许的前端来源
```

### 5. 访问系统

- **知识库前端**：`http://localhost:5173`
- **管理后台**：`http://localhost:5173/#admin`
- **API 文档**：`http://localhost:8000/docs`
- **健康检查**：`http://localhost:8000/api/health`

管理后台默认密码：`admin123`（部署后请立即修改）

## 生产环境部署

### 方式一：前后端一体部署（推荐）

```bash
# 1. 构建前端
npm run build
# 输出到 dist/ 目录

# 2. 后端自动服务前端静态文件
# config.py 中 DIST_DIR = BASE_DIR / "dist"
# FastAPI main.py 会自动挂载 dist/ 目录并做 SPA fallback

# 3. 启动后端（同时服务 API + 前端）
pip install -r backend-requirements.txt
python -m uvicorn backend_app.main:app --host 0.0.0.0 --port 8000

# 4. 访问 http://your-server:8000 即可
#    管理后台: http://your-server:8000/#admin
```

### 方式二：前后端分离部署

```bash
# 前端
npm run build
# 将 dist/ 部署到 Nginx/CDN
# Nginx 配置 /api 反向代理到后端

# 后端
pip install -r backend-requirements.txt
python -m uvicorn backend_app.main:app --host 0.0.0.0 --port 8000
```

**Nginx 配置示例：**

```nginx
server {
    listen 80;
    server_name geo.example.com;

    # 前端静态文件
    location / {
        root /path/to/dist;
        try_files $uri $uri/ /index.html;  # SPA fallback
    }

    # API 反向代理
    location /api/ {
        proxy_pass http://127.0.0.1:8000;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_set_header X-Real-IP $remote_addr;
    }
}
```

### 地址跳转说明

前端使用相对路径 `/api` 作为 API 基地址（`src/api.ts` 中 `API_BASE = '/api'`）：

- **开发环境**：Vite proxy 将 `/api` 转发到 `localhost:8000`
- **生产一体部署**：前后端同域，`/api` 直接命中后端路由
- **生产分离部署**：Nginx 将 `/api` 反向代理到后端

管理后台入口通过 URL hash 实现：`/#admin`，无需额外路由配置。

### 关键环境变量

| 变量 | 说明 | 默认值 | 必须修改 |
|------|------|--------|---------|
| `GEO_CORS_ORIGINS` | CORS 允许来源 | localhost | 生产环境必须设置 |
| `GEO_ADMIN_JWT_SECRET` | JWT 签名密钥 | 随机生成 | 生产环境必须固定 |
| `GEO_ADMIN_PASSWORD_HASH` | 管理后台密码哈希 | admin123 | 生产环境必须修改 |
| `GEO_EMBEDDING_MODEL` | Embedding 模型路径 | bge-large-zh | 可选 |
| `GEO_CHUNK_SIZE` | 文档分块大小 | 512 | 可选 |
| `GEO_TOP_K` | 检索 Top-K | 5 | 可选 |

## 安全说明

- 知识库前端完全公开（无需登录即可浏览）
- 管理后台需要密码登录（HMAC-SHA256 签名令牌 + HttpOnly Cookie）
- 文件上传有扩展名白名单 + 路径遍历防护
- 全局异常处理器确保错误返回 JSON 而非泄露内部信息
- LLM API Key 存储在 `llm_config.json`（已加入 .gitignore）
- 密码哈希存储在 `data/auth_passwords.json`（已加入 .gitignore）

## API 概览

| 方法 | 路径 | 说明 | 认证 |
|------|------|------|------|
| POST | `/api/auth/admin/login` | 管理后台登录 | 无 |
| GET | `/api/auth/admin/verify` | 验证令牌 | 无 |
| POST | `/api/auth/admin/change-password` | 修改密码 | Admin |
| GET | `/api/search` | RAG 问答搜索 | 无 |
| POST | `/api/chat` | RAG 对话 | 无 |
| GET | `/api/modules` | 获取模块列表 | 无 |
| GET | `/api/modules/{module}/documents` | 获取模块文档 | 无 |
| GET | `/api/admin/documents/{doc_id}/content` | 获取文档内容 | 无 |
| GET | `/api/admin/modules` | 管理后台-模块列表 | Admin |
| POST | `/api/admin/upload` | 上传文档 | Admin |
| DELETE | `/api/admin/documents/{doc_id}` | 删除文档 | Admin |
| GET | `/api/admin/dashboard` | 仪表盘数据 | Admin |
| GET | `/api/admin/llm/config` | LLM 配置 | Admin |
| PUT | `/api/admin/llm/config` | 更新 LLM 配置 | Admin |
| POST | `/api/admin/llm/test` | 测试 LLM 连接 | Admin |
| GET | `/api/admin/iframe-urls` | iframe URL 配置 | Admin |
| PUT | `/api/admin/iframe-urls` | 更新 iframe URL | Admin |

## 技术架构

```
┌─────────────────────────────────────────────────┐
│                   浏览器                          │
│  ┌──────────────┐  ┌──────────────────────────┐ │
│  │  知识库前端  │  │      管理后台前端         │ │
│  │  (公开访问)  │  │  (#admin, 需密码登录)     │ │
│  └──────┬───────┘  └────────┬─────────────────┘ │
│         │  /api/*           │  /api/admin/*       │
└─────────┼───────────────────┼────────────────────┘
          │                   │
┌─────────▼───────────────────▼────────────────────┐
│              FastAPI 后端 (端口 8000)              │
│  ┌─────────┐  ┌──────────┐  ┌─────────────────┐ │
│  │ auth.py │  │ search   │  │  admin.py       │ │
│  │ (认证)  │  │ (RAG)   │  │  (文档管理)      │ │
│  └─────────┘  └────┬─────┘  └────────┬────────┘ │
│                     │                  │          │
│  ┌──────────────────▼──────────────────▼──────┐  │
│  │           向量存储 + 文档解析               │  │
│  │  ┌──────────┐  ┌──────────┐  ┌─────────┐ │  │
│  │  │ ChromaDB │  │ Embedding│  │ Parsers │ │  │
│  │  │ (向量库) │  │ (bge)   │  │ (PDF等) │ │  │
│  │  └──────────┘  └──────────┘  └─────────┘ │  │
│  └────────────────────────────────────────────┘  │
│                                                   │
│  ┌─────────────────────────────────────────────┐  │
│  │              LLM API (httpx)                │  │
│  │  DeepSeek / 通义千问 / KIMI / 豆包 / 文心   │  │
│  └─────────────────────────────────────────────┘  │
│                                                   │
│  ┌─────────────────────────────────────────────┐  │
│  │           SPA 静态文件服务 (dist/)          │  │
│  └─────────────────────────────────────────────┘  │
└───────────────────────────────────────────────────┘
```

## License

Internal use only. All rights reserved.
