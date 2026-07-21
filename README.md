# GEO 知识库系统（geo-kb-v2）

> 基于 RAG 架构的企业级知识库系统 — 向量检索 + LLM 智能问答 + 多格式文档管理

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)

---

## 📋 项目简介

GEO 知识库是一套面向企业内部使用的智能知识管理系统，核心能力：

- **AI 智能问答**：输入问题 → 自动向量检索 → LLM 生成精准回答（带引用来源）
- **多格式文档管理**：支持 Excel/Word/PDF/PPT/Markdown/TXT/图片等格式上传
- **向量检索引擎**：基于 ChromaDB + bge-large-zh 向量模型，语义级匹配
- **模块化知识库**：7 大业务模块（行业准入 / 产品报价 / 产品介绍 / 服务流程 / 销售话术 / 成功案例 / 外宣素材）
- **原生文档预览**：全屏 iframe 渲染原始文件，零格式丢失
- **Excel 行级编辑**：支持单元格编辑、行增删复制、重新向量化
- **降级保障**：LLM 不可用时自动切换纯代码规则引擎

## 🏗️ 技术架构

```
┌─────────────────────────────────────────────┐
│              前端 (React + Vite + TS)         │
│   · 模块浏览 · AI 检索 · 文档预览 · 管理后台  │
└──────────────────┬──────────────────────────┘
                   │ HTTP API
┌──────────────────▼──────────────────────────┐
│           后端 (FastAPI + Python)             │
│  · 文档解析 · 向量检索 · LLM 生成 · 管理接口  │
└──────┬──────────────┬───────────────────────┘
       │              │
┌──────▼──────┐  ┌───▼──────────┐
│  ChromaDB   │  │  LLM API     │
│  (向量库)   │  │ (DeepSeek等) │
└─────────────┘  └──────────────┘
```

| 层 | 技术栈 |
|---|---|
| **前端** | React 18 + TypeScript + Vite + Tailwind CSS |
| **后端** | FastAPI + Python 3.12 + Uvicorn |
| **向量库** | ChromaDB（本地持久化） |
| **Embedding** | bge-large-zh-v1.5（1024 维，本地运行） |
| **LLM** | OpenAI 兼容 API（DeepSeek / 通义千问 / 智谱 / 豆包等 8 家服务商） |
| **文档解析** | openpyxl / python-docx / pdfplumber / python-pptx |

## 📁 项目结构

```
geo-kb-v2/
├── backend_app/              # 后端 Python 应用
│   ├── main.py               # FastAPI 入口 + 静态文件服务
│   ├── config.py             # 配置管理（模块、路径、LLM 预设）
│   ├── models.py             # 数据模型（Chunk, SearchResult）
│   ├── document_parser.py    # 多格式文档解析器
│   ├── blocks_converter.py   # 统一 blocks 转换 + 特征统计 + LLM 模板决策
│   ├── image_extractor.py    # 内嵌图片提取（Excel/DOCX/PDF/PPTX）
│   ├── vector_store.py       # ChromaDB 向量存储 + 检索
│   ├── rag_engine.py         # RAG 引擎（检索 + LLM 生成 + 降级保障）
│   └── routers/
│       ├── admin.py          # 管理后台 API（上传/编辑/向量管理）
│       └── chat.py           # AI 问答 API
├── src/                      # 前端 React 应用
│   ├── App.tsx               # 主入口（Tab 导航 + AI 搜索栏）
│   ├── api.ts                # API 调用层 + 类型定义
│   ├── components/
│   │   ├── ModuleBrowseView.tsx  # 模块文档列表
│   │   ├── DocDetailPage.tsx     # 文档全屏详情页
│   │   ├── BlocksRenderer.tsx    # 统一 blocks 渲染引擎
│   │   ├── NativePreview.tsx     # 原生预览组件
│   │   └── MetaTagRenderer.tsx   # 元标记渲染（URL/图片）
│   └── pages/
│       ├── IndustryPage.tsx     # 行业准入（结构化表格）
│       ├── PricingPage.tsx     # 产品报价（9 版本对比矩阵）
│       ├── ProductPage.tsx     # 产品介绍
│       ├── ServicePage.tsx     # 服务流程
│       ├── ScriptsPage.tsx     # 销售话术
│       ├── CasesPage.tsx       # 成功案例
│       ├── MarketingPage.tsx   # 外宣素材
│       └── AdminPage.tsx       # 管理后台
├── data/                     # 运行时数据（不入库）
│   ├── chromadb/             #   向量数据库
│   ├── cache/                #   MD5 缓存
│   └── images/               #   提取出的内嵌图片
├── uploads/                  # 上传文件（不入库）
├── DESIGN_DOC.md             # 详细设计文档
├── ARCHITECTURE.md           # 架构文档
├── backend-requirements.txt  # Python 依赖
├── package.json              # Node 依赖
└── vite.config.ts            # Vite 配置
```

## 🚀 快速开始

### 1. 环境要求

- **Python** 3.10+（推荐 3.12）
- **Node.js** 18+（推荐 22）
- **npm** 或 **pnpm**

### 2. 后端启动

```bash
# 安装 Python 依赖
pip install -r backend-requirements.txt

# 启动后端（端口 8092）
cd backend_app
python -m uvicorn main:app --host 0.0.0.0 --port 8092 --reload
```

首次启动会自动下载 bge-large-zh-v1.5 嵌入模型（约 1.2GB），需耐心等待。

### 3. 前端启动

```bash
# 安装 Node 依赖
npm install

# 启动开发服务器（端口 5174）
npm run dev
```

### 4. 配置 LLM

访问 `http://localhost:5174`，点击右上角「管理后台」→「LLM 配置」，选择服务商并填写 API Key。

支持的 LLM 服务商：

| 服务商 | 默认 base_url |
|---|---|
| DeepSeek | https://api.deepseek.com/v1 |
| 通义千问 | https://dashscope.aliyuncs.com/compatible-mode/v1 |
| 智谱 AI | https://open.bigmodel.cn/api/paas/v4 |
| 豆包 | https://ark.cn-beijing.volces.com/api/v3 |
| 百川 | https://api.baichuan-ai.com/v1 |
| Moonshot | https://api.moonshot.cn/v1 |
| 零一万物 | https://api.lingyiwanwu.com/v1 |
| 自定义 | 任意 OpenAI 兼容 API |

### 5. 上传文档

在管理后台上传文件，系统自动解析、向量化、入库。

## 📸 项目场景

### 产品报价
![产品报价](docs/screenshots/01-pricing.png)

### 行业准入
![行业准入](docs/screenshots/02-industry-access.png)

### 管理后台
![管理后台](docs/screenshots/03-admin-dashboard.png)

## 📖 核心功能

### AI 智能问答

输入问题 → 系统从知识库中语义检索相关片段 → LLM 生成结构化回答，附带引用来源和相似度评分。

### 多格式文档管理

| 格式 | 向量化 | 原生预览 | 编辑 |
|---|---|---|---|
| Excel (.xlsx) | ✅ 按 Sheet 分块 | ✅ iframe | ✅ 行级增删改 |
| Word (.docx) | ✅ 段落+表格 | ✅ 下载 | — |
| PDF | 仅预览 | ✅ iframe | — |
| PPT | 仅预览 | ✅ 下载 | — |
| Markdown | ✅ 全文 | ✅ iframe | ✅ 文本编辑 |
| TXT/CSV | ✅ 全文 | ✅ iframe | ✅ 文本编辑 |
| 图片 | OCR | ✅ img | — |

### 统一 Blocks 渲染引擎

所有格式统一转换为 `blocks` 数组结构：
- heading1 / heading2 / heading3
- paragraph / list / table / image / divider

一套渲染逻辑适配所有文件格式，新增格式只需写解析器。

### 特征统计 + LLM 模板决策

- **规则引擎**：统计 heading/table/image/paragraph 数量，自动匹配模板
- **LLM 决策**：首次解析调一次 LLM API 选模板，结果缓存（MD5），不重复调用
- 模板类型：`report` / `gallery` / `article` / `brief` / `qa` / `simple` / `native`

### 降级保障

| 场景 | 行为 |
|---|---|
| LLM 未配置 | 纯代码规则引擎，返回原始检索结果 |
| LLM API 429/配额耗尽 | 5 分钟冷却窗口，期间走规则引擎 |
| LLM 超时/网络错误 | 连续失败 3 次后切规则引擎 |

### 内嵌图片提取

- Excel：openpyxl `ws._images` → PNG
- DOCX：`doc.part.rels` image 类型 → blob
- PDF：pypdf / pdfplumber → 图片字节
- 存储到 `data/images/{doc_id}/`，前端可展示缩略图

## 🔧 配置说明

### 后端配置文件（llm_config.json）

```json
{
  "provider": "deepseek",
  "api_key": "sk-xxx",
  "base_url": "https://api.deepseek.com/v1",
  "model": "deepseek-chat"
}
```

> ⚠️ **此文件包含 API Key，已在 .gitignore 中排除，不会上传到 GitHub。**

### 环境变量

| 变量 | 说明 | 默认值 |
|---|---|---|
| `MAX_FILE_SIZE_MB` | 最大上传文件大小 | 50 |

## 📊 API 概览

| 方法 | 路径 | 说明 |
|---|---|---|
| POST | `/api/chat` | AI 智能问答 |
| POST | `/api/search` | 向量检索 |
| GET | `/api/modules` | 获取模块列表 |
| GET | `/api/modules/{module}/stats` | 模块统计 |
| POST | `/api/admin/upload` | 上传文件 |
| GET | `/api/admin/documents` | 文档列表 |
| GET | `/api/admin/documents/{id}/content` | 文档内容 |
| GET | `/api/admin/documents/{id}/file` | 原始文件下载 |
| PUT | `/api/admin/documents/{id}/revectorize` | 编辑后重新向量化 |
| DELETE | `/api/admin/documents/{id}` | 删除文档 |
| GET | `/api/admin/status` | 系统状态 |
| GET/PUT | `/api/admin/llm-config` | LLM 配置 |
| POST | `/api/admin/llm-config/test` | 测试 LLM 连接 |

## 📝 开发说明

### 构建前端

```bash
npm run build  # 产出 dist/ 目录
```

后端 `main.py` 已配置静态文件服务，构建后直接访问 `http://localhost:8092` 即可。

### 技术要点

- **openpyxl read_only=False**：True 模式会丢失行数据，必须用 False
- **cell_info 用字符串 key**：`(row, col)` tuple 不可 JSON 序列化，用 `"row_col"` 字符串
- **元标记向量化**：`[URL:地址]` `[IMAGE:路径]` 嵌入向量文本，RAG 检索时保留原样输出
- **MD5 缓存**：`data/cache/{doc_id}_{md5}.json`，同文件不重复解析
- **PDF/PPT 不向量化**：只做预览，不做文字提取和切分

## 📜 许可证

MIT License

## 🤝 贡献

本项目为内部使用，如需提交问题或建议，请联系开发团队。
