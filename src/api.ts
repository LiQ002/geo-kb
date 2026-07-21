// ============================================================
// GEO知识库 API 层 v2 — 自建后端 RAG 系统
// 前端 → /api/* → FastAPI 后端 (向量检索 + LLM生成)
// ============================================================

const API_BASE = '/api';

// ---------- 类型定义 ----------

export interface ModuleInfo {
  value: string;
  label: string;
}

export interface SearchResult {
  text: string;
  module: string;
  module_label: string;
  source_file: string;
  source_location: string;
  page: number | null;
  sheet: string | null;
  score: number;
}

export interface SourceRef {
  file: string;
  location: string;
  page: number | null;
  sheet: string | null;
  score: number;
  preview: string;
}

export interface RAGResponse {
  summary?: string;
  items?: any[];
  plans?: any[];
  features?: string[];
  details?: string;
  steps?: any[];
  scenario?: string;
  opener?: string;
  key_points?: string[];
  full_script?: string;
  cases?: any[];
  materials?: any[];
  answer?: string;
  sources: SourceRef[];
  module: string | null;
  fallback?: boolean;
  raw?: boolean;
}

export interface DocInfo {
  doc_id: string;
  filename: string;
  module?: string;
  module_label?: string;
  chunks?: number;
  vectorized?: number;
  size: number;
  saved_name?: string;
}

export interface ModuleStats {
  count: number;
  module: string;
}

export interface SystemStatus {
  vector_store: {
    chroma_ready: boolean;
    embedding_model: string;
    embedding_loaded: boolean;
    model_type: string;
    db_path: string;
  };
  rag_engine: {
    llm_mode: string;
    provider: string;
    provider_label: string;
    model: string;
    base_url: string;
    configured: boolean;
    top_k: number;
    in_cooldown?: boolean;
    consecutive_failures?: number;
    cooldown_remaining?: number;
    degraded?: boolean;
  };
  upload_dir: string;
  data_dir: string;
}

// ---------- API 函数 ----------

/** 获取模块列表 */
export async function getModules(): Promise<ModuleInfo[]> {
  const resp = await fetch(`${API_BASE}/modules`);
  const result = await resp.json();
  return result.data || [];
}

/** 向量检索 */
export async function vectorSearch(query: string, module?: string, topK = 5): Promise<SearchResult[]> {
  const resp = await fetch(`${API_BASE}/search`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ query, module, top_k: topK }),
  });
  const result = await resp.json();
  return result.data || [];
}

/** RAG 问答（检索 + LLM生成） */
export async function ragChat(query: string, module?: string, history: any[] = [], topK = 5): Promise<RAGResponse> {
  const resp = await fetch(`${API_BASE}/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ query, module, history, top_k: topK }),
  });
  const result = await resp.json();
  return result.data;
}

/** 获取模块统计 */
export async function getModuleStats(module: string): Promise<ModuleStats> {
  const resp = await fetch(`${API_BASE}/modules/${module}/stats`);
  const result = await resp.json();
  return result.data;
}

// ---------- 管理后台 API ----------

/** 上传文件 */
export async function uploadFile(file: File, module: string): Promise<any> {
  const formData = new FormData();
  formData.append('file', file);
  formData.append('module', module);
  const resp = await fetch(`${API_BASE}/admin/upload`, {
    method: 'POST',
    body: formData,
  });
  const result = await resp.json();
  if (result.detail) throw new Error(result.detail);
  return result.data;
}

/** 获取文档列表 */
export async function getDocuments(): Promise<DocInfo[]> {
  const resp = await fetch(`${API_BASE}/admin/documents`);
  const result = await resp.json();
  return result.data || [];
}

/** 删除文档 */
export async function deleteDocument(docId: string): Promise<any> {
  const resp = await fetch(`${API_BASE}/admin/documents/${docId}`, { method: 'DELETE' });
  const result = await resp.json();
  return result.data;
}

/** 重建索引 */
export async function reindexAll(): Promise<any> {
  const resp = await fetch(`${API_BASE}/admin/reindex`, { method: 'POST' });
  const result = await resp.json();
  return result.data;
}

/** 获取系统状态 */
export async function getSystemStatus(): Promise<SystemStatus> {
  const resp = await fetch(`${API_BASE}/admin/status`);
  const result = await resp.json();
  return result.data;
}

/** 检索预览 */
export async function previewSearch(query: string, module?: string, topK = 5): Promise<SearchResult[]> {
  const resp = await fetch(`${API_BASE}/admin/preview`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ query, module, top_k: topK }),
  });
  const result = await resp.json();
  return result.data || [];
}

/** 获取各模块统计 */
export async function getAllStats(): Promise<Record<string, ModuleStats>> {
  const resp = await fetch(`${API_BASE}/admin/stats`);
  const result = await resp.json();
  return result.data || {};
}

/** 获取模块已上传文档列表 */
export interface ModuleDocInfo {
  doc_id: string;
  filename: string;
  size: number;
  saved_name: string;
  module: string;
  ext: string;
  chunks: number;
  module_total: number;
  preview_only?: boolean;
}
export async function getModuleDocuments(module: string): Promise<ModuleDocInfo[]> {
  const resp = await fetch(`${API_BASE}/admin/modules/${module}/documents`);
  const result = await resp.json();
  return result.data || [];
}

// ---------- 文档内容预览 & 编辑 ----------

export interface MergedRange {
  min_row: number;
  max_row: number;
  min_col: number;
  max_col: number;
}
export interface CellInfo {
  hyperlink?: string;
  bg_color?: string;
  font_color?: string;
  bold?: boolean;
  font_size?: number;
}
export interface DocContentSheet {
  name: string;
  rows: string[][];
  row_count: number;
  col_count: number;
  merged_cells: MergedRange[] | string[];
  cell_info?: Record<string, CellInfo>;
  images?: any[];
  has_images?: boolean;
}
export interface DocContentPage {
  page?: number;
  text?: string;
  tables?: string[][][];
  paragraphs?: { text: string; style: string; runs?: any[] }[];
  texts?: any[];
  notes?: string;
  images?: any[];
  image_count?: number;
}
export interface RichRun {
  t: string;        // 文本内容
  b?: boolean;      // 加粗
  i?: boolean;      // 斜体
  u?: boolean;      // 下划线
  c?: string;       // 颜色（如 "FF0000" 或 "#FF0000"）
  s?: number;       // 字号
  href?: string;    // 超链接 URL
  code?: boolean;   // 行内代码
}

export interface BlockItem {
  type: string;
  text?: string;
  data?: any[];
  items?: string[];
  list_type?: string;
  count?: number;
  note?: string;
  name?: string;
  rowspan?: number;
  colspan?: number;
  hyperlink?: string;
  bg_color?: string;
  font_color?: string;
  bold?: boolean;
  font_size?: number;
  row_count?: number;
  col_count?: number;
  editable?: boolean;
  sheet_index?: number;
  sheet_name?: string;
  has_images?: boolean;
  image_count?: number;
  src?: string;       // 提取后的图片 URL（#6 内嵌图片）
  scanned?: boolean;  // 扫描件标记（#9）
  filename?: string;   // 图片文件名
  width?: number;
  height?: number;
  image_srcs?: string[];  // Excel 工作表提取的多张图片 URL
  runs?: RichRun[];          // 富文本 runs（段落/标题/DOCX）
  runs_items?: RichRun[][];  // 列表项的富文本 runs
}

export interface BlocksStats {
  heading1_count: number;
  heading2_count: number;
  heading3_count: number;
  paragraph_count: number;
  table_count: number;
  image_count: number;
  extracted_image_count?: number;
  hyperlink_count?: number;
  list_count: number;
  divider_count: number;
  scanned_pdf?: boolean;
  max_table_rows?: number;
  max_paragraph_length?: number;
  total_text_length?: number;
  total_blocks: number;
}

export interface ExtractedImage {
  filename: string;
  src: string;
  mime: string;
  size: number;
  source: string;
  sheet?: string;
  page?: number;
  slide?: number;
  width?: number;
  height?: number;
}

export interface DocContent {
  doc_id: string;
  filename: string;
  ext: string;
  type: string;
  sheets: DocContentSheet[];
  pages: DocContentPage[];
  text: string;
  vectorizable?: boolean;
  editable?: boolean;
  file_md5?: string;
  blocks?: BlockItem[];
  blocks_stats?: BlocksStats;
  suggested_template?: string;
  template_source?: string;           // #8 模板来源：llm | rule
  extracted_images?: ExtractedImage[];  // #6 提取出的内嵌图片列表
  scanned_pdf?: boolean;                // #9 扫描版 PDF 标记
  preview_only?: boolean;               // PDF/PPT 仅预览，不向量化
}

/** 获取文档结构化预览内容 */
export async function getDocumentContent(docId: string): Promise<DocContent> {
  const resp = await fetch(`${API_BASE}/admin/documents/${docId}/content`);
  const result = await resp.json();
  if (result.detail) throw new Error(result.detail);
  return result.data;
}

/** #4 获取原始上传文件 URL（用于 Mode B 原生预览） */
export function getDocumentFileUrl(docId: string): string {
  return `${API_BASE}/admin/documents/${docId}/file`;
}

/** 编辑后重新向量化 */
export async function revectorizeDocument(
  docId: string,
  module: string,
  content?: string,
  sheets?: any[]
): Promise<any> {
  const body: any = { module, content: content || "" };
  if (sheets) body.sheets = sheets;
  const resp = await fetch(`${API_BASE}/admin/documents/${docId}/revectorize`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const result = await resp.json();
  if (result.detail) throw new Error(result.detail);
  return result.data;
}

// ---------- 向量管理 ----------

export interface VectorChunk {
  id: string;
  text: string;
  source_file: string;
  source_location: string;
  doc_id: string;
  chunk_index: number;
}
export interface VectorList {
  module: string;
  total: number;
  chunks: VectorChunk[];
  chunks_total: number;
}
export interface OrphanedVector {
  id: string;
  module: string;
  module_label: string;
  doc_id: string;
  source_file: string;
  text_preview: string;
}

/** 获取模块向量列表 */
export async function getVectorsByModule(module: string): Promise<VectorList> {
  const resp = await fetch(`${API_BASE}/admin/vectors/${module}`);
  const result = await resp.json();
  return result.data;
}

/** 获取孤立向量 */
export async function getOrphanedVectors(): Promise<{ orphaned: OrphanedVector[]; count: number }> {
  const resp = await fetch(`${API_BASE}/admin/vectors/orphaned`);
  const result = await resp.json();
  return result.data;
}

/** 清理孤立向量 */
export async function deleteOrphanedVectors(): Promise<{ deleted: number }> {
  const resp = await fetch(`${API_BASE}/admin/vectors/orphaned`, { method: 'DELETE' });
  const result = await resp.json();
  return result.data;
}

// ---------- LLM 配置 ----------

export interface LLMProvider {
  label: string;
  base_url: string;
  models: string[];
}
export interface LLMConfig {
  provider: string;
  base_url: string;
  model: string;
  api_key_masked: string;
  configured: boolean;
  providers: Record<string, LLMProvider>;
}

/** 获取 LLM 配置 */
export async function getLLMConfig(): Promise<LLMConfig> {
  const resp = await fetch(`${API_BASE}/admin/llm-config`);
  const result = await resp.json();
  return result.data;
}

/** 更新 LLM 配置 */
export async function updateLLMConfig(config: {
  provider: string;
  api_key: string;
  base_url: string;
  model: string;
}): Promise<any> {
  const resp = await fetch(`${API_BASE}/admin/llm-config`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(config),
  });
  const result = await resp.json();
  if (result.detail) throw new Error(result.detail);
  return result.data;
}

/** 测试 LLM 连接 */
export async function testLLMConnection(): Promise<{ success: boolean; response?: string; error?: string }> {
  const resp = await fetch(`${API_BASE}/admin/llm-config/test`, { method: 'POST' });
  const result = await resp.json();
  return result.data;
}
