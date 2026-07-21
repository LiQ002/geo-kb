# GEO 知识库系统 — 项目开发与设计文档

> 版本：v2.3.0  
> 更新日期：2026-07-21  
> 作者：开发团队  
> 仓库：https://github.com/LiQ002/geo-kb

---

## 目录

1. [项目概述](#1-项目概述)
2. [架构设计](#2-架构设计)
3. [技术选型](#3-技术选型)
4. [核心模块](#4-核心模块)
5. [数据流设计](#5-数据流设计)
6. [统一 Blocks 结构](#6-统一-blocks-结构)
7. [向量检索与 AI 问答](#7-向量检索与-ai-问答)
8. [LLM 集成方案](#8-llm-集成方案)
9. [API 设计](#9-api-设计)
10. [前端页面设计](#10-前端页面设计)
11. [MD5 缓存机制](#11-md5-缓存机制)
12. [元标记向量化](#12-元标记向量化)
13. [部署说明](#13-部署说明)
14. [后续规划](#14-后续规划)

---

## 1. 项目概述

### 1.1 项目定位

GEO 知识库系统是一个面向 GEO（生成式引擎优化）业务的智能知识管理平台，将企业内部的报价表、行业准入表、产品介绍、服务流程、销售话术、成功案例、外宣素材等文档进行统一管理、结构化解析、向量检索，并通过 LLM API 实现智能问答。

### 1.2 核心能力

| 能力 | 说明 |
|------|------|
| 多格式文档上传 | 支持 Excel / PDF / Word / PPT / Markdown / TXT / 图片 |
| PDF/PPT 仅预览 | PDF/PPT 不上传向量化切分，仅存文件供原生预览 |
| 原生文档预览 | 全屏 iframe 渲染原始文件，零格式丢失，自适应页面 |
| 双模式切换 | 自动排版模式（blocks）↔ 原生预览模式（iframe），一键切换 |
| 结构化解析 | 统一 blocks 结构，保留合并单元格、超链接、样式 |
| 富文本预览编辑 | Excel 单元格编辑 + 行增删复制 + 写回文件 |
| 向量检索 | bge-large-zh-v1.5 embedding + ChromaDB 向量库 |
| AI 智能问答 | 通过 LLM API（通义千问/DeepSeek/豆包等）生成回答 |
| LLM 布局决策 | 首次上传调 LLM 选模板，结果写 MD5 缓存，降级切规则引擎 |
| 降级保障 | LLM 未配置/额度耗尽/超时 → 自动切纯代码规则引擎，5分钟冷却 |
| 特征统计引擎 | 统计 blocks 特征，规则匹配 7 种排版模板 |
| 内嵌图片提取 | Excel/DOCX/PDF/PPTX 提取图片存 data/images/，前端缩略图展示 |
| 扫描件检测 | PDF 无文字层时自动标记，前端醒目提示 |
| 元标记保留 | 超链接和图片以 [URL:][IMAGE:] 标记入库，AI 回答中可还原 |
| MD5 缓存 | 同一文件只解析一次，避免重复计算 |
| 向量管理 | 分模块查看分块、孤立向量检测清理 |

### 1.3 业务模块

| 模块 | 标识 | 说明 |
|------|------|------|
| 行业准入 | industry_access | 各行业 GEO 优化准入查询 |
| 产品报价 | pricing | 9版本对比矩阵 + 定制版服务流程 |
| 产品介绍 | product | 产品功能、特点 |
| 服务流程 | service | SOP、服务步骤 |
| 销售话术 | sales | 话术资料查看下载 + 场景化智能对话生成 + 追问 |
| 成功案例 | cases | 客户案例展示 |
| 外宣素材 | marketing | 外宣材料管理 |

---

## 2. 架构设计

### 2.1 双轨架构

系统采用「原文件存储 + 向量化分支」的双轨架构，确保展示和检索互不干扰：

```
┌─────────────────────────────────────────────────────┐
│                   原文件存储层                       │
│         uploads/ 目录，原样保存，绝不修改               │
│         用于：下载、预览、溯源                        │
└──────────────┬──────────────────┬──────────────────┘
               │                  │
    ┌──────────▼────────┐  ┌──────▼───────────────┐
    │    预览层          │  │   向量化分支          │
    │  结构化解析→blocks  │  │  提取纯文本+元标记     │
    │  合并单元格还原     │  │  → embedding → 入库   │
    │  超链接/样式保留    │  │  [URL:][IMAGE:] 标记  │
    │  MD5 缓存          │  │                       │
    └───────────────────┘  └───────────────────────┘
```

### 2.2 系统层次

```
前端 (React + Vite + TypeScript)
    ↕ HTTP API
后端 (FastAPI + Python)
    ├── 文档解析器 (document_parser)
    ├── Blocks 转换器 (blocks_converter)
    ├── 向量库 (ChromaDB + bge-large-zh)
    ├── RAG 引擎 (rag_engine → LLM API)
    └── 缓存层 (MD5 → JSON 缓存文件)
```

---

## 3. 技术选型

### 3.1 后端

| 组件 | 技术 | 版本 | 用途 |
|------|------|------|------|
| Web 框架 | FastAPI | 0.104+ | REST API |
| 解析库 | openpyxl | 3.1+ | Excel 解析（read_only=False） |
| 解析库 | pdfplumber | 0.10+ | PDF 解析 |
| 解析库 | python-docx | 1.1+ | Word 解析 |
| 解析库 | python-pptx | 0.6+ | PPT 解析 |
| 向量库 | ChromaDB | 0.4+ | 向量存储检索 |
| Embedding | sentence-transformers + bge-large-zh-v1.5 | 1024维 | 文本向量化 |
| HTTP 客户端 | httpx | 0.25+ | LLM API 调用 |

### 3.2 前端

| 组件 | 技术 | 用途 |
|------|------|------|
| 框架 | React 18 + TypeScript | SPA |
| 构建 | Vite 5 | 开发服务器 + 打包 |
| 样式 | 内联样式（无 UI 库依赖） | 快速迭代 |
| 渲染引擎 | BlocksRenderer 组件 | 统一渲染所有格式 |

### 3.3 LLM 集成

通过 OpenAI 兼容 API 调用，支持 8 个服务商：
- 通义千问、DeepSeek、豆包、KIMI、元宝、文心一言、智谱清言、自定义

---

## 4. 核心模块

### 4.1 后端文件结构

```
backend_app/
├── main.py              # FastAPI 入口，启动时预加载 embedding
├── config.py            # 配置：模块定义、路径、LLM 提供商
├── models.py            # 数据模型：Chunk, SearchResult
├── document_parser.py   # 文档解析器（Excel/PDF/Word/PPT/TXT/Image）
├── blocks_converter.py  # 统一 blocks 转换器 + 特征统计 + 规则/LLM模板匹配
├── image_extractor.py   # 内嵌图片提取器（Excel/DOCX/PDF/PPTX）
├── vector_store.py      # ChromaDB 向量存储与检索
├── rag_engine.py        # RAG 引擎：检索 + LLM 生成 + 降级保障 + 冷却窗口
└── routers/
    ├── admin.py         # 管理接口：上传/预览/编辑/向量/LLM/图片/原始文件
    └── search.py        # 搜索接口：ragChat
```

### 4.2 前端文件结构

```
src/
├── App.tsx                     # 路由 + 布局
├── api.ts                      # API 客户端 + 类型定义
├── components/
│   ├── BlocksRenderer.tsx      # 统一 blocks 渲染引擎
│   ├── MetaTagRenderer.tsx     # AI回答元标记渲染器
│   ├── ModuleBrowseView.tsx    # 模块文档列表（点击进入详情页）
│   ├── DocDetailPage.tsx       # 文档全屏详情页（iframe 原生预览）
│   ├── NativePreview.tsx       # 原生预览组件（PDF/图片/Office降级提示）
│   └── GenericDocViewer.tsx    # 通用文档预览器
└── pages/
    ├── IndustryPage.tsx        # 行业准入（结构化表格）
    ├── PricingPage.tsx         # 产品报价（9版本矩阵 + 定制版流程）
    ├── ProductPage.tsx         # 产品介绍
    ├── ServicePage.tsx         # 服务流程
    ├── ScriptsPage.tsx         # 销售话术（对话流 + 追问）
    ├── CasesPage.tsx           # 成功案例
    ├── MarketingPage.tsx       # 外宣素材
    ├── DocsPage.tsx            # 外宣素材入口页
    └── AdminPage.tsx           # 管理后台
```

---

## 5. 数据流设计

### 5.1 上传向量化流程

```
用户上传文件
    │
    ▼
后端接收 → 保存到 uploads/ → 计算 MD5
    │
    ├─ PDF/PPT/PPTX → 仅保存文件，跳过解析和向量化 (preview_only=true)
    │   └─ 返回 {doc_id, chunks:0, vectorized:0, preview_only:true}
    │
    └─ 其他格式（Excel/Word/TXT/MD/图片）
        │
        ▼
    document_parser.parse() → 提取纯文本 + [URL:][IMAGE:] 元标记
        │
        ▼
    vector_store.add_chunks() → bge embedding → ChromaDB 存储
        │
        ▼
    返回 {doc_id, chunks, vectorized}
```

### 5.2 预览流程

```
用户点击「预览/编辑」
    │
    ▼
GET /documents/{doc_id}/content
    │
    ├─ 检查 MD5 缓存 → 命中 → 直接返回
    │
    └─ 未命中 → 解析文件 → 生成 blocks → 写缓存 → 返回
    │
    ▼
前端 BlocksRenderer 组件渲染
```

### 5.3 AI 问答流程

```
用户提问
    │
    ▼
vector_store.search() → embedding + ChromaDB 检索
    │
    ▼
拼接 context（含 [URL:][IMAGE:] 标记）
    │
    ▼
rag_engine._generate() → LLM API（prompt 指示保留标记）
    │
    ▼
前端 MetaTagRenderer 渲染（[URL:]→链接, [IMAGE:]→图片）
```

---

## 6. 统一 Blocks 结构

### 6.1 设计目标

不同文件格式（Excel/PDF/Word/PPT/TXT）的解析结果统一为 `blocks` 数组，前端一套渲染引擎吃所有格式，新增格式只需写解析器，不用改前端。

### 6.2 Block 类型

```typescript
type BlockItem =
  | { type: "heading1" | "heading2" | "heading3", text: string }
  | { type: "paragraph", text: string }
  | { type: "list", items: string[], list_type: "ol" | "ul" }
  | { type: "table", data: TableCell[][], row_count: number, col_count: number, editable: boolean }
  | { type: "image", count?: number, note?: string, name?: string }
  | { type: "divider" }

interface TableCell {
  val: string;
  hidden?: boolean;           // 被合并单元格覆盖的单元格
  rowspan?: number;
  colspan?: number;
  hyperlink?: string;
  bg_color?: string;          // #RRGGBB
  font_color?: string;
  bold?: boolean;
  font_size?: number;
}
```

### 6.3 特征统计与模板匹配

系统提供两级模板决策：

**规则引擎** (`auto_select_template`)：
```python
# 纯代码规则，零 AI 依赖，零延迟
# 1. PPT → brief (分页简报)
# 2. scanned_pdf → brief (扫描件，仅原图)
# 3. 图片 ≥3 → gallery (图库)
# 4. 图片 ≥1 → brief
# 5. 表格 ≥2 或单表 >15行 → report (数据报表)
# 6. heading ≥3 且段落 ≥4 → article (长文阅读)
# 7. 纯文本 → simple
```

**LLM 决策** (`llm_select_template`)：
```python
# 首次解析时调一次 LLM API，传入 blocks_stats + 内容摘要
# LLM 从可用模板集合中选择最佳匹配
# 结果写入 MD5 缓存，同文件不重复调用
#
# 降级场景（不调用 LLM）：
# - LLM 未配置 API Key
# - LLM 处于冷却窗口（额度耗尽/连续失败）
# - LLM 输出无法解析
# → 自动降级到 auto_select_template 规则引擎
```

### 6.4 Block 新字段（v2.3）

```typescript
// image block 新增字段
{ type: "image", src?: string }          // 提取后的图片 URL

// table block 新增字段  
{ type: "table", image_srcs?: string[] } // Excel 工作表内嵌图片 URL 列表

// 特征统计新增字段
blocks_stats: {
  extracted_image_count: number,  // 实际提取出的图片数
  hyperlink_count: number,        // 超链接数
  scanned_pdf: boolean,           // 是否扫描版 PDF
  max_paragraph_length: number,   // 最长段落字数
  total_text_length: number,      // 总文本字数
  ...
}
```

### 6.5 模板集

| 模板 | 标识 | 适用场景 |
|------|------|---------|
| 数据报表 | report | 多表格、大表格、结构对比 |
| 图库 | gallery | 图片为主（≥3张） |
| 分页简报 | brief | PPT、扫描件、少量图片 |
| 长文阅读 | article | 多标题层级、大量段落 |
| 极简 | simple | 纯文本、短内容 |
| FAQ | qa | 问答格式（待实现） |

---

## 7. 向量检索与 AI 问答

### 7.1 向量库

- **Embedding 模型**：BAAI/bge-large-zh-v1.5（1024维，本地运行）
- **向量库**：ChromaDB（持久化到 data/chromadb/）
- **按模块分集合**：每个业务模块一个 collection

### 7.2 元标记向量化

向量化时不仅提取纯文本，还提取超链接和图片信息，以标记形式嵌入文本：

```
原始 Excel 单元格：「公司资质（点击查看）」+ 超链接 https://cert.com + 资质截图

向量化文本：
公司资质（点击查看） [URL:https://cert.com]
[IMAGE:excel:行业准入表.xlsx:Sheet1:image0]
```

LLM prompt 指示保留标记，前端用 MetaTagRenderer 组件把标记渲染为可点击链接和图片占位符。

### 7.3 降级模式

系统提供三级降级保障：

**级别 1：LLM 未配置**
- 向量检索正常工作
- 不调用 LLM，直接返回原始检索结果（带分数和来源）
- 前端提示「未配置 API Key」

**级别 2：LLM 额度耗尽 / 连续失败**
- `rag_engine` 记录连续失败计数 (`consecutive_failures`)
- 关键词检测（429 rate limit / quota / 余额 / timeout）
  - 命中 → 立即进入冷却窗口
  - 连续失败 ≥3 次 → 冷却窗口（默认 5 分钟）
- 冷却期间 `_is_in_cooldown()` 返回 True → 走纯代码规则引擎
- `get_status()` 暴露 `in_cooldown`、`consecutive_failures`、`cooldown_remaining` 字段
- AdminPage LLM 状态卡片显示「降级中」+ 剩余冷却时间倒计时

**级别 3：LLM 布局决策降级**
- `llm_select_template` 调用失败 → 自动降级到 `auto_select_template` 规则引擎
- 不影响文档解析和前端展示

---

## 8. LLM 集成方案

### 8.1 API 调用

通过 OpenAI 兼容 `/chat/completions` 接口调用，支持 8 个服务商：

| 服务商 | Base URL | 默认模型 |
|--------|----------|---------|
| 通义千问 | dashscope.aliyuncs.com/compatible-mode/v1 | qwen-plus |
| DeepSeek | api.deepseek.com/v1 | deepseek-chat |
| 豆包 | ark.cn-beijing.volces.com/api/v3 | doubao-pro-32k |
| KIMI | api.moonshot.cn/v1 | moonshot-v1-8k |
| 元宝 | api.lingyiwanwu.com/v1 | yi-large |
| 文心一言 | qianfan.baidubce.com/v2 | ernie-4.0-8k |
| 智谱清言 | open.bigmodel.cn/api/paas/v4 | glm-4 |
| 自定义 | 用户填写 | 用户填写 |

### 8.2 配置管理

配置存储在 `data/llm_config.json`，后台 LLM 配置页可在线修改：
- 选择服务商 → 自动填充 base_url 和推荐模型
- 输入 API Key（密码框，显示掩码）
- 测试连接按钮

### 8.3 Prompt 模板

每个业务模块有专属 system prompt，指导 LLM 输出结构化 JSON：

| 模块 | 输出格式 |
|------|---------|
| industry_access | {summary, items[], source} |
| pricing | {summary, plans[], source} |
| product | {summary, features[], details, source} |
| service | {summary, steps[], source} |
| sales | {scenario, opener, key_points[], full_script, source} |
| cases | {summary, cases[], source} |
| marketing | {summary, materials[], source} |

---

## 9. API 设计

### 9.1 核心接口

| 方法 | 路径 | 功能 |
|------|------|------|
| GET | /api/health | 健康检查 |
| POST | /api/search | AI 搜索问答 |
| GET | /api/admin/modules | 获取模块列表 |
| POST | /api/admin/upload | 上传文件 |
| GET | /api/admin/documents | 文档列表 |
| GET | /api/admin/documents/{id}/content | 文档预览（含 blocks + MD5缓存） |
| PUT | /api/admin/documents/{id}/revectorize | 编辑后重新向量化 |
| DELETE | /api/admin/documents/{id} | 删除文档（同步清向量+缓存） |
| POST | /api/admin/reindex | 重建全部索引 |
| GET | /api/admin/stats | 各模块向量统计 |
| GET | /api/admin/vectors/{module} | 模块向量分块列表 |
| GET | /api/admin/vectors/orphaned | 孤立向量检测 |
| DELETE | /api/admin/vectors/orphaned | 清理孤立向量 |
| GET | /api/admin/modules/{module}/documents | 模块文档列表（含 preview_only 标记） |
| GET | /api/admin/documents/{id}/file | 下载/预览原始文件（Raw FileResponse） |
| GET | /api/admin/images/{doc_id}/{filename} | 提取的内嵌图片静态服务 |
| GET | /api/admin/status | 系统状态（含 LLM 降级状态） |
| GET/PUT | /api/admin/llm-config | LLM 配置 |
| POST | /api/admin/llm-config/test | 测试 LLM 连接 |

### 9.2 文档预览返回结构

```json
{
  "data": {
    "doc_id": "39a990e7-711",
    "filename": "行业准入表.xlsx",
    "type": "excel",
    "editable": true,
    "preview_only": false,
    "file_md5": "43f2e4a1ec513e80...",
    "sheets": [...],
    "pages": [...],
    "text": "",
    "blocks": [...],
    "blocks_stats": {
      "heading2_count": 2,
      "table_count": 2,
      "max_table_rows": 275,
      "extracted_image_count": 0,
      "hyperlink_count": 12,
      "scanned_pdf": false,
      "max_paragraph_length": 580,
      "total_text_length": 15420
    },
    "suggested_template": "report",
    "template_source": "llm",
    "extracted_images": [],
    "scanned_pdf": false
  }
}
```

---

## 10. 前端页面设计

### 10.1 模块页面

| 页面 | 文档列表 | 详情页 | 特色 |
|------|---------|--------|------|
| 行业准入 | 卡片网格 + 格式标签 + 文件大小 | 全屏 iframe 原生预览 | 准入状态颜色区分 |
| 产品报价 | 卡片网格 + 格式标签 | 全屏 iframe 原生预览 | 9版本×30项目对比矩阵 |
| 产品介绍 | 卡片网格 + 格式标签 | 全屏 iframe 原生预览 | 原生格式零丢失 |
| 服务流程 | 卡片网格 + 格式标签 | 全屏 iframe 原生预览 | 步骤卡片展示 |
| 销售话术 | 卡片网格 + 格式标签 | 双 Tab 布局（场景对话 + 话术资料） | 话术资料可查看/下载；场景化智能对话，8 个场景快捷按钮，历史记录折叠，追问 |
| 成功案例 | 卡片网格 + 格式标签 | 全屏 iframe 原生预览 | 客户案例卡片 |
| 外宣素材 | 卡片网格 + 格式标签 | 全屏 iframe 原生预览 | 素材类型分组 |

> **交互设计**：点击文档卡片 → 进入全屏详情页（DocDetailPage），不弹窗。顶部工具栏：返回按钮 + 文件名 + 下载按钮 + 双模式切换（自动排版/原生预览）。内容区：iframe 100%自适应渲染原始文件。

### 10.2 管理后台

三个 Tab：
1. **文档管理**：上传、列表、预览/编辑（Excel 单元格编辑 + 行增删复制）、删除（同步清向量+缓存）、检索预览
2. **向量管理**：分模块查看分块列表、孤立向量检测清理
3. **LLM 配置**：服务商选择、API Key、Base URL、模型、测试连接、状态面板（含降级倒计时）

### 10.3 通用组件

- **BlocksRenderer**：统一渲染 heading/paragraph/table/image/list/divider
- **MetaTagRenderer**：AI 回答中的 [URL:][IMAGE:] 标记渲染
- **ModuleBrowseView**：模块文档卡片网格列表（点击进详情页）
- **DocDetailPage**：全屏文档详情页（iframe 原生预览 + 自动排版切换）
- **NativePreview**：原生预览组件（PDF/P图片 iframe + Office 降级提示）
- **ViewModeToggle**：自动排版 / 原生预览 模式切换

---

## 11. MD5 缓存机制

### 11.1 设计

```
文件 MD5 作为 key → 解析结果(blocks)缓存到 data/cache/{doc_id}_{md5}.json
同一文件只解析一次，后续请求直接读缓存
```

### 11.2 缓存失效

| 场景 | 处理 |
|------|------|
| 文件被编辑 | revectorize 写回文件 → MD5 变 → 旧缓存自动失效 |
| 文件被删除 | delete_document → 清除该 doc_id 的所有缓存 |
| 手动刷新 | GET /content?refresh=true → 强制重新解析 |

---

## 12. 元标记向量化

### 12.1 标记格式

| 标记 | 含义 | 来源 |
|------|------|------|
| `[URL:地址]` | 超链接 | Excel 单元格 hyperlink、PDF 页面超链接 |
| `[URL:地址 文字]` | 带文字的超链接 | 同上 |
| `[IMAGE:excel:文件名:Sheet:idx]` | Excel 内嵌图片 | openpyxl ws._images |
| `[IMAGE:pdf:文件名:page:idx]` | PDF 页面图片 | pdfplumber page.images |
| `[IMAGE:docx:文件名:idx]` | Word 内嵌图片 | docx part.rels image |

### 12.2 渲染流程

```
向量库中的文本（含标记）
    ↓ LLM 检索
LLM 回答（prompt 指示保留标记）
    ↓ 前端
MetaTagRenderer.renderMetaTags(text)
    [URL:xxx 文字] → <a href="xxx">文字</a>
    [IMAGE:xxx] → <span>[图片: xxx]</span>
```

---

## 13. 部署说明

### 13.1 环境要求

- Python 3.12+
- Node.js 22+
- 内存：≥4GB（embedding 模型加载）

### 13.2 启动命令

```bash
# 后端
cd geo-kb-v2
python -m uvicorn backend_app.main:app --host 0.0.0.0 --port 8092

# 前端
cd geo-kb-v2
npx vite --port 5174
```

### 13.3 目录结构

```
geo-kb-v2/
├── backend_app/          # 后端
├── src/                  # 前端
├── uploads/              # 上传文件（原文件存储）
├── data/
│   ├── chromadb/         # 向量库持久化
│   ├── cache/            # MD5 缓存（含 LLM 布局决策结果）
│   ├── images/           # 内嵌图片提取存储（#6）
│   └── llm_config.json   # LLM 配置
├── package.json
├── tsconfig.json
├── vite.config.ts
├── README.md             # 项目说明
├── DESIGN_DOC.md         # 设计文档
└── .gitignore
```

### 13.4 Embedding 模型路径

模型存储在 `~/.cache/modelscope/hub/models/BAAI/bge-large-zh-v1___5/`，支持新旧两种 modelscope 路径格式自动检测。

---

## 14. 后续规划

### 14.1 已完成（v2.3.0）

- [x] 统一 blocks 结构
- [x] MD5 缓存机制
- [x] 元标记向量化
- [x] Excel 单元格编辑 + 行增删复制
- [x] 删除文档同步清向量
- [x] LLM API 集成（8 服务商）
- [x] 富文本原格式展示（合并单元格/超链接/样式）
- [x] 各模块前端展示设计
- [x] PIDF/PPT 仅预览不向量化
- [x] 原生文档全屏预览（iframe 零格式丢失）
- [x] 双模式切换（自动排版 ↔ 原生预览）
- [x] 内嵌图片提取与存储（Excel/DOCX/PDF/PPTX）
- [x] 特征统计引擎 + 5 种模板规则匹配
- [x] LLM 布局决策（首次上传调一次 API，结果写缓存）
- [x] 降级保障（3 级：未配置→额度耗尽→LLM决策降级，5 分钟冷却窗口）
- [x] 扫描版 PDF 检测与提示
- [x] 页面内展开改为全屏详情页（DocDetailPage）
- [x] GitHub 仓库推送（https://github.com/LiQ002/geo-kb）

### 14.2 中期

- [ ] OnlyOffice 在线编辑（复杂格式零丢失，需 Docker + JWT + 回调）
- [ ] 多模块链接型文档自动化（官网链接直接提交，自动抓取+解析+向量化）
- [ ] 数据导出（知识库导出为标准格式）
- [ ] 文档版本管理（同一文档多版本对比）

### 14.3 长期

- [ ] 多模态 Embedding（图片内容检索）
- [ ] 用户权限管理（多用户、分模块权限）
- [ ] 定时自动同步（外部数据源定期拉取）
- [ ] 移动端适配

---

## 附录 A：关键 Bug 记录与教训

| Bug | 根因 | 教训 |
|-----|------|------|
| openpyxl read_only=True 只读1行 | 某些 Excel 在 read_only 模式下 iter_rows 异常 | 使用 read_only=False |
| cell_info tuple key JSON 序列化失败 | FastAPI 不支持 tuple 作为字典 key | 用 "row_col" 字符串 key |
| python-docx Run.hyperlink 不存在 | 超链接在 paragraph 级别，不在 run 级别 | 删除 run.hyperlink 代码 |
| revectorize 重建 Excel 丢失 sheet | 传几个 sheet 就只剩几个 | 确保所有 sheet 在编辑视图 |
| RGB 对象不可切片 | openpyxl 的 rgb 可能是对象不是字符串 | 用 str() 转换 |

## 附录 B：参考资料

- [豆包对话：多文件自动排版与前端展示方案](https://www.doubao.com/thread/x8df1a9be6cf18cc2800ae63fc653c540)
- [BAAI/bge-large-zh-v1.5 模型](https://modelscope.cn/models/BAAI/bge-large-zh-v1.5)
- [ChromaDB 文档](https://docs.trychroma.com/)
- [FastAPI 文档](https://fastapi.tiangolo.com/)
