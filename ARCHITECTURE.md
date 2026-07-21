# GEO 知识库系统 v2 — 架构说明文档

## 一、项目概述

从 Dify 托管模式重构为自建后台 + 本地模型架构。

**核心变化：**
- ❌ 旧：数据存在 Dify，通过 Dify 知识库 API 检索
- ✅ 新：数据存在本地，自建后端做向量化 + RAG 检索

## 二、系统架构

```
用户浏览器 (React 前端)
       ↓ /api/*
FastAPI 后端 (:8092)
  ├── /api/search    — 向量检索
  ├── /api/chat      — RAG 问答（检索 + LLM 生成）
  ├── /api/admin/*   — 文件上传/索引管理/系统状态
  └── /*             — 托管前端 dist/
       ↓
  ┌──────────────────┐
  │  向量化层         │
  │  - 文档解析       │  PDF/Excel/Word/PPT/图片/TXT
  │  - 语义切分       │  512 token, 50 overlap
  │  - Embedding      │  魔塔 bge-large-zh-v1.5
  │  - 向量库         │  ChromaDB
  └──────────────────┘
       ↓
  ┌──────────────────┐
  │  模型层           │
  │  - 向量模型       │  ModelScope 本地部署
  │  - 智能体模型     │  Qwen2.5-7B-Instruct (魔塔)
  │  - RAG 生成       │  检索增强 + 结构化 JSON
  └──────────────────┘
```

## 三、七大业务模块

| 模块 | 值 | 说明 |
|------|-----|------|
| 行业准入 | industry_access | 行业能不能做，准入白名单 |
| 产品报价 | pricing | 套餐价格，服务内容 |
| 产品介绍 | product | 产品功能，特点说明 |
| 服务流程 | service | SOP，交付流程 |
| 销售话术 | sales | 话术库，异议处理，快问快答 |
| 成功案例 | cases | 行业案例，效果展示 |
| 外宣素材 | marketing | 宣传文案，推广素材 |

## 四、文件结构

```
geo-kb/
├── src/                         # 前端 (React + Vite + TS)
│   ├── App.tsx                  # 主应用 — 顶部导航 + AI 检索栏
│   ├── api.ts                   # API 层 — 全部接口定义
│   ├── pages/
│   │   ├── IndustryPage.tsx     # 行业准入 — 分类导航 + 卡片 + AI 查询
│   │   ├── PricingPage.tsx      # 产品报价 — AI 检索 + 套餐卡片
│   │   ├── ProductPage.tsx      # 产品介绍 — AI 检索 + 功能列表
│   │   ├── ServicePage.tsx      # 服务流程 — AI 检索 + 步骤展示
│   │   ├── ScriptsPage.tsx      # 销售话术 — 话术卡片流 + 原文引用 + 追问
│   │   ├── CasesPage.tsx        # 成功案例 — AI 检索 + 案例卡片
│   │   ├── MarketingPage.tsx    # 外宣素材 — AI 检索 + 素材卡片
│   │   └── AdminPage.tsx        # 管理后台 — 上传/删除/重建/预览
│   └── components/ui/           # shadcn/ui 组件库（56个）
│
├── backend/                     # 后端 (FastAPI)
│   ├── app/
│   │   ├── main.py              # FastAPI 入口 + 路由注册 + 静态文件托管
│   │   ├── config.py            # 配置：模型路径/向量库/切分参数
│   │   ├── models.py            # Chunk / SearchResult 数据类
│   │   ├── document_parser.py   # 多格式解析器（PDF/Excel/Word/PPT/图片）
│   │   ├── chunk_splitter.py    # 语义分块器
│   │   ├── vector_store.py      # 向量库（Chroma + Embedding）
│   │   ├── rag_engine.py        # RAG 引擎（检索 + LLM 生成）
│   │   └── routers/
│   │       ├── search.py        # /api/search, /api/chat
│   │       └── admin.py         # /api/admin/upload, /documents, /reindex
│   ├── uploads/                 # 上传文件存储
│   ├── data/                     # ChromaDB 数据
│   ├── requirements.txt         # Python 依赖
│   └── server_dify_legacy.py    # 旧 Dify 版本（备份）
│
├── vite.config.ts               # Vite 配置 — 代理 /api 到 :8092
└── package.json                 # 前端依赖
```

## 五、核心数据流

### 5.1 上传流程
```
管理后台上传文件 → 选择模块 → DocumentParser 解析 → ChunkSplitter 分块
→ Embedding 向量化 → ChromaDB 存储（按模块分 collection）
```

### 5.2 检索流程
```
用户输入问题 → /api/chat → 向量检索 top-5 → 组装 context
→ 魔塔 LLM 生成 → 结构化 JSON → 前端渲染卡片/列表/步骤
```

### 5.3 降级机制
- **向量库未就绪**：hash 伪向量（可运行但不精准）
- **Embedding 模型未加载**：hash 降级
- **LLM 模型未加载**：返回原始检索结果（不生成结构化回答）
- **文档解析库未安装**：退回纯文本读取

## 六、模型下载（魔塔 ModelScope）

```bash
# 安装 modelscope
pip install modelscope

# 下载向量模型（约 1.3GB）
modelscope download --model BAAI/bge-large-zh-v1.5

# 下载智能体模型（约 15GB，需 GPU）
modelscope download --model Qwen/Qwen2.5-7B-Instruct
```

环境变量配置：
```bash
export GEO_EMBEDDING_MODEL=BAAI/bge-large-zh-v1.5
export GEO_LLM_MODEL=Qwen/Qwen2.5-7B-Instruct
export GEO_CHUNK_SIZE=512
export GEO_CHUNK_OVERLAP=50
export GEO_TOP_K=5
```

## 七、启动方式

### 开发模式
```bash
# 终端 1：启动后端
cd backend
pip install -r requirements.txt
python -m uvicorn app.main:app --reload --port 8092

# 终端 2：启动前端
npm install
npm run dev
```

### 生产模式
```bash
# 构建前端
npm run build

# 后端托管前端（一键启动）
cd backend
python -m uvicorn app.main:app --host 0.0.0.0 --port 8092
```

## 八、前端交互设计

### 8.1 布局（保持顶部导航）
- **顶部导航栏** (56px)：Logo + 7个 Tab + 管理后台按钮
- **AI 检索栏**：页面标题 + 全局 AI 检索输入框
- **内容区**：各模块页面

### 8.2 交互模式
1. **AI 检索**：输入问题 → AI 向量检索 + LLM 生成 → 结构化展示
2. **追问**：在结果下方追问，支持上下文连续对话
3. **原文引用**：每个结果都标注来源文件、位置、相似度
4. **快捷问题**：每个模块预置 3-4 个建议问题

### 8.3 销售话术模块特殊设计
- **话术卡片流**：开场白 + 核心要点 + 完整话术
- **原文引用折叠**：点击展开查看原始资料
- **追问改写**：支持「换个说法」「更委婉」等追问
- **多格式保留**：PDF 保留段落层级、Excel 保留表格、Word 保留格式

## 九、API 接口清单

| 方法 | 路径 | 说明 |
|------|------|------|
| POST | /api/search | 向量检索 |
| POST | /api/chat | RAG 问答 |
| GET | /api/modules | 获取模块列表 |
| GET | /api/modules/{module}/stats | 模块统计 |
| GET | /api/admin/modules | 管理用模块列表 |
| POST | /api/admin/upload | 上传文件 |
| GET | /api/admin/documents | 文档列表 |
| GET | /api/admin/documents/{id} | 文档详情 |
| DELETE | /api/admin/documents/{id} | 删除文档 |
| GET | /api/admin/stats | 各模块统计 |
| POST | /api/admin/reindex | 重建索引 |
| POST | /api/admin/preview | 检索预览 |
| GET | /api/admin/status | 系统状态 |
| GET | /api/health | 健康检查 |
