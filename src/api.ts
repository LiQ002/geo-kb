// ============================================================
// GEO知识库 API 层 v2.1 — 双通道认证
// 管理后台：Admin Token（独立密钥）
// 知识库前端：KB Token（密码 88888888，独立密钥）
// ============================================================

const API_BASE = '/api';

// ============================================================
// 认证管理
// ============================================================

const ADMIN_TOKEN_KEY = 'geo_admin_token';
const KB_TOKEN_KEY = 'geo_kb_token';

/** 获取管理后台 Token */
export function getAdminToken(): string | null {
  return localStorage.getItem(ADMIN_TOKEN_KEY);
}

/** 设置管理后台 Token */
export function setAdminToken(token: string) {
  localStorage.setItem(ADMIN_TOKEN_KEY, token);
}

/** 清除管理后台 Token */
export function clearAdminToken() {
  localStorage.removeItem(ADMIN_TOKEN_KEY);
}

/** 获取知识库 Token */
export function getKbToken(): string | null {
  return localStorage.getItem(KB_TOKEN_KEY);
}

/** 设置知识库 Token */
export function setKbToken(token: string) {
  localStorage.setItem(KB_TOKEN_KEY, token);
}

/** 清除知识库 Token */
export function clearKbToken() {
  localStorage.removeItem(KB_TOKEN_KEY);
}

/** 判断是否已登录管理后台 */
export function isAdminAuthenticated(): boolean {
  return !!getAdminToken();
}

/** 判断是否已登录知识库 */
export function isKbAuthenticated(): boolean {
  return !!getKbToken();
}

// ============================================================
// 认证 API
// ============================================================

/** 管理后台登录 */
export async function adminLogin(password: string): Promise<{ token: string; expires_in: number }> {
  const resp = await fetch(`${API_BASE}/auth/admin/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ password }),
    credentials: 'include',
  });
  if (!resp.ok) {
    const result = await resp.json().catch(() => ({}));
    throw new Error(result.detail || `登录失败 (${resp.status})`);
  }
  const result = await resp.json();
  if (result.detail) throw new Error(result.detail);
  if (!result.data?.token) throw new Error('服务器返回异常');
  setAdminToken(result.data.token);
  return result.data;
}

/** 管理后台登出 */
export async function adminLogout(): Promise<void> {
  await fetch(`${API_BASE}/auth/admin/logout`, { method: 'POST' });
  clearAdminToken();
}

/** 验证管理后台 Token */
export async function adminVerify(): Promise<boolean> {
  const token = getAdminToken();
  if (!token) return false;
  try {
    const resp = await fetch(`${API_BASE}/auth/admin/verify`, {
      headers: { 'Authorization': `Bearer ${token}` },
      credentials: 'include',
    });
    if (resp.status === 401) {
      clearAdminToken();
      return false;
    }
    if (!resp.ok) return false;
    const result = await resp.json();
    return result.data?.valid || false;
  } catch {
    return false;
  }
}

/** 知识库登录 */
export async function kbLogin(password: string): Promise<{ token: string; expires_in: number }> {
  const resp = await fetch(`${API_BASE}/auth/kb/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ password }),
    credentials: 'include',
  });
  if (!resp.ok) {
    const result = await resp.json().catch(() => ({}));
    throw new Error(result.detail || `登录失败 (${resp.status})`);
  }
  const result = await resp.json();
  if (result.detail) throw new Error(result.detail);
  if (!result.data?.token) throw new Error('服务器返回异常');
  setKbToken(result.data.token);
  return result.data;
}

/** 知识库登出 */
export async function kbLogout(): Promise<void> {
  await fetch(`${API_BASE}/auth/kb/logout`, { method: 'POST' });
  clearKbToken();
}

/** 验证知识库 Token */
export async function kbVerify(): Promise<boolean> {
  const token = getKbToken();
  if (!token) return false;
  try {
    const resp = await fetch(`${API_BASE}/auth/kb/verify`, {
      headers: { 'Authorization': `Bearer ${token}` },
      credentials: 'include',
    });
    if (resp.status === 401) {
      clearKbToken();
      return false;
    }
    if (!resp.ok) {
      return false;
    }
    const result = await resp.json();
    return result.data?.valid || false;
  } catch {
    return false;
  }
}

// ============================================================
// 请求封装 — 自动携带 Token
// ============================================================

/** KB fetch — 知识库前端 API 请求（无需认证，直接请求） */
async function kbFetch(url: string, options: RequestInit = {}): Promise<Response> {
  const resp = await fetch(url, options);
  return resp;
}

/** Admin 认证 fetch — 管理后台 API 请求 */
async function adminFetch(url: string, options: RequestInit = {}): Promise<Response> {
  const token = getAdminToken();
  const headers: Record<string, string> = {
    ...(options.headers as Record<string, string> || {}),
  };
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }
  const resp = await fetch(url, { ...options, headers });
  if (resp.status === 401) {
    clearAdminToken();
    window.dispatchEvent(new CustomEvent('admin-unauthorized'));
    throw new Error('NEED_ADMIN_LOGIN');
  }
  return resp;
}

/** 修改管理后台密码 */
export async function changeAdminPassword(oldPassword: string, newPassword: string): Promise<void> {
  const resp = await adminFetch(`${API_BASE}/auth/admin/change-password`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ old_password: oldPassword, new_password: newPassword }),
  });
  const result = await resp.json();
  if (result.detail) throw new Error(result.detail);
  // 密码修改成功，清除旧 token
  clearAdminToken();
}

/** 修改知识库访问密码 */
export async function changeKbPassword(oldPassword: string, newPassword: string): Promise<void> {
  const resp = await adminFetch(`${API_BASE}/auth/kb/change-password`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ old_password: oldPassword, new_password: newPassword }),
  });
  const result = await resp.json();
  if (result.detail) throw new Error(result.detail);
}

// ---------- 类型定义 ----------

export interface ModuleInfo {
  value: string;
  label: string;
  geo_scope?: string;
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
  };
  rag_engine: {
    llm_mode: string;
    provider: string;
    provider_label: string;
    model: string;
    configured: boolean;
    top_k: number;
    in_cooldown?: boolean;
    consecutive_failures?: number;
    cooldown_remaining?: number;
    degraded?: boolean;
  };
}

// ---------- 知识库 API（KB 认证）----------

/** 获取模块列表（KB 认证 — 知识库前端使用） */
export async function getModules(scope?: string): Promise<ModuleInfo[]> {
  const url = new URL(`${API_BASE}/modules`, window.location.origin);
  if (scope) url.searchParams.set('scope', scope);
  const resp = await kbFetch(url.toString());
  const result = await resp.json();
  return result.data || [];
}

/** 获取模块列表（Admin 认证 — 管理后台使用） */
export async function getModulesAdmin(scope?: string): Promise<ModuleInfo[]> {
  const url = new URL(`${API_BASE}/admin/modules`, window.location.origin);
  if (scope) url.searchParams.set('scope', scope);
  const resp = await adminFetch(url.toString());
  const result = await resp.json();
  return result.data || [];
}

/** 向量检索 */
export async function vectorSearch(query: string, module?: string, topK = 5): Promise<SearchResult[]> {
  const resp = await kbFetch(`${API_BASE}/search`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ query, module, top_k: topK }),
  });
  const result = await resp.json();
  return result.data || [];
}

/** RAG 问答 */
export async function ragChat(query: string, module?: string, history: any[] = [], topK = 5): Promise<RAGResponse> {
  const resp = await kbFetch(`${API_BASE}/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ query, module, history, top_k: topK }),
  });
  const result = await resp.json();
  return result.data;
}

/** 获取模块统计 */
export async function getModuleStats(module: string): Promise<ModuleStats> {
  const resp = await kbFetch(`${API_BASE}/modules/${module}/stats`);
  const result = await resp.json();
  return result.data;
}

// ---------- 知识库前端 — 文档浏览（KB 认证）----------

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
  const resp = await kbFetch(`${API_BASE}/admin/modules/${module}/documents`);
  const result = await resp.json();
  return result.data || [];
}

export interface MarketingMaterial {
  doc_id: string;
  upload_date: string;
  product: string;
  version: string;
  intro: string;
  type: string;
  link: string;
  copy_text: string;
}
export async function getMarketingMaterials(scope?: string): Promise<MarketingMaterial[]> {
  const url = new URL(`${API_BASE}/admin/marketing/materials`, window.location.origin);
  if (scope) url.searchParams.set('scope', scope);
  const resp = await kbFetch(url.toString());
  const result = await resp.json();
  return result.data || [];
}

/** 获取外宣素材（Admin 认证 — 管理后台使用） */
export async function getMarketingMaterialsAdmin(scope?: string): Promise<MarketingMaterial[]> {
  const url = new URL(`${API_BASE}/admin/marketing/materials`, window.location.origin);
  if (scope) url.searchParams.set('scope', scope);
  const resp = await adminFetch(url.toString());
  const result = await resp.json();
  return result.data || [];
}

/** 获取培训课程列表（KB 认证 — 知识库前端使用） */
export async function getTrainingCourses(params?: {
  category?: string;
  year?: string;
  q?: string;
}): Promise<TrainingCourse[]> {
  const url = new URL(`${API_BASE}/admin/training/courses`, window.location.origin);
  if (params?.category) url.searchParams.set('category', params.category);
  if (params?.year) url.searchParams.set('year', params.year);
  if (params?.q) url.searchParams.set('q', params.q);
  const resp = await kbFetch(url.toString());
  const result = await resp.json();
  return result.data || [];
}

/** 获取培训课程列表（Admin 认证 — 管理后台使用） */
export async function getTrainingCoursesAdmin(params?: {
  category?: string;
  year?: string;
  q?: string;
}): Promise<TrainingCourse[]> {
  const url = new URL(`${API_BASE}/admin/training/courses`, window.location.origin);
  if (params?.category) url.searchParams.set('category', params.category);
  if (params?.year) url.searchParams.set('year', params.year);
  if (params?.q) url.searchParams.set('q', params.q);
  const resp = await adminFetch(url.toString());
  const result = await resp.json();
  return result.data || [];
}

// ---------- 文档内容预览（KB 认证）----------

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
  col_widths?: number[];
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
  t: string;
  b?: boolean;
  i?: boolean;
  u?: boolean;
  c?: string;
  s?: number;
  href?: string;
  code?: boolean;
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
  src?: string;
  scanned?: boolean;
  filename?: string;
  width?: number;
  height?: number;
  image_srcs?: string[];
  runs?: RichRun[];
  runs_items?: RichRun[][];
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
  template_source?: string;
  extracted_images?: ExtractedImage[];
  scanned_pdf?: boolean;
  preview_only?: boolean;
}

/** 获取文档内容（KB 认证） */
export async function getDocumentContent(docId: string): Promise<DocContent> {
  const resp = await kbFetch(`${API_BASE}/admin/documents/${docId}/content`);
  const result = await resp.json();
  if (result.detail) throw new Error(result.detail);
  return result.data;
}

/** 获取原始文件 URL（无需认证） */
export function getDocumentFileUrl(docId: string): string {
  return `${API_BASE}/admin/documents/${docId}/file`;
}

/** 获取图片 URL（无需认证） */
export function getImageUrl(docId: string, filename: string): string {
  return `${API_BASE}/admin/images/${docId}/${filename}`;
}

/** 获取 iframe URL 配置（KB 认证） */
export async function getIframeUrlsPublic(): Promise<{ geoanalyze: string; geotool: string }> {
  const resp = await kbFetch(`${API_BASE}/admin/config/iframe-urls`);
  const result = await resp.json();
  return result.data;
}

// ---------- 管理后台 API（Admin 认证）----------

/** 上传文件 */
export async function uploadFile(file: File, module: string): Promise<any> {
  const formData = new FormData();
  formData.append('file', file);
  formData.append('module', module);
  const resp = await adminFetch(`${API_BASE}/admin/upload`, {
    method: 'POST',
    body: formData,
  });
  // 先检查响应是否为 JSON
  const contentType = resp.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) {
    const text = await resp.text().catch(() => '');
    throw new Error(`服务器错误 (${resp.status}): ${text.slice(0, 200) || '非JSON响应'}`);
  }
  const result = await resp.json();
  if (!resp.ok) {
    throw new Error(result.detail || `上传失败 (${resp.status})`);
  }
  if (result.detail) throw new Error(result.detail);
  return result.data;
}

/** 获取文档列表 */
export async function getDocuments(): Promise<DocInfo[]> {
  const resp = await adminFetch(`${API_BASE}/admin/documents`);
  const result = await resp.json();
  return result.data || [];
}

/** 删除文档 */
export async function deleteDocument(docId: string): Promise<any> {
  const resp = await adminFetch(`${API_BASE}/admin/documents/${docId}`, { method: 'DELETE' });
  const result = await resp.json();
  return result.data;
}

/** 移动文档模块 */
export async function moveDocumentModule(docId: string, module: string): Promise<any> {
  const resp = await adminFetch(`${API_BASE}/admin/documents/${docId}/move`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ module }),
  });
  const result = await resp.json();
  return result.data;
}

/** 重建索引 */
export async function reindexAll(): Promise<any> {
  const resp = await adminFetch(`${API_BASE}/admin/reindex`, { method: 'POST' });
  const result = await resp.json();
  return result.data;
}

/** 获取系统状态 */
export async function getSystemStatus(): Promise<SystemStatus> {
  const resp = await adminFetch(`${API_BASE}/admin/status`);
  const result = await resp.json();
  return result.data;
}

/** 检索预览 */
export async function previewSearch(query: string, module?: string, topK = 5): Promise<SearchResult[]> {
  const resp = await adminFetch(`${API_BASE}/admin/preview`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ query, module, top_k: topK }),
  });
  const result = await resp.json();
  return result.data || [];
}

/** 获取模块统计 */
export async function getAllStats(): Promise<Record<string, ModuleStats>> {
  const resp = await adminFetch(`${API_BASE}/admin/stats`);
  const result = await resp.json();
  return result.data || {};
}

/** 编辑后重新向量化 */
export async function revectorizeDocument(
  docId: string,
  module: string,
  content?: string,
  sheets?: any[],
  docxParas?: any[],
  docxTables?: string[][][]
): Promise<any> {
  const body: any = { module, content: content || "" };
  if (sheets) body.sheets = sheets;
  if (docxParas) body.docx_paras = docxParas;
  if (docxTables) body.docx_tables = docxTables;
  const resp = await adminFetch(`${API_BASE}/admin/documents/${docId}/revectorize`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const result = await resp.json();
  if (result.detail) throw new Error(result.detail);
  return result.data;
}

// ---------- 向量管理（Admin 认证）----------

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

export async function getVectorsByModule(module: string): Promise<VectorList> {
  const resp = await adminFetch(`${API_BASE}/admin/vectors/${module}`);
  const result = await resp.json();
  return result.data;
}

export async function getOrphanedVectors(): Promise<{ orphaned: OrphanedVector[]; count: number }> {
  const resp = await adminFetch(`${API_BASE}/admin/vectors/orphaned`);
  const result = await resp.json();
  return result.data;
}

export async function deleteOrphanedVectors(): Promise<{ deleted: number }> {
  const resp = await adminFetch(`${API_BASE}/admin/vectors/orphaned`, { method: 'DELETE' });
  const result = await resp.json();
  return result.data;
}

// ---------- LLM 配置（Admin 认证）----------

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

export async function getLLMConfig(): Promise<LLMConfig> {
  const resp = await adminFetch(`${API_BASE}/admin/llm-config`);
  const result = await resp.json();
  return result.data;
}

export async function updateLLMConfig(config: {
  provider: string;
  api_key: string;
  base_url: string;
  model: string;
}): Promise<any> {
  const resp = await adminFetch(`${API_BASE}/admin/llm-config`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(config),
  });
  const result = await resp.json();
  if (result.detail) throw new Error(result.detail);
  return result.data;
}

export async function testLLMConnection(): Promise<{ success: boolean; response?: string; error?: string }> {
  const resp = await adminFetch(`${API_BASE}/admin/llm-config/test`, { method: 'POST' });
  const result = await resp.json();
  return result.data;
}

// ---------- 仪表盘（Admin 认证）----------

export interface DashboardData {
  storage: {
    total_size_mb: number;
    file_count: number;
  };
  vectors: {
    total: number;
    orphaned_count: number;
    modules: Record<string, {
      label: string;
      count: number;
      scope: string;
    }>;
  };
  llm: {
    configured: boolean;
    degraded: boolean;
    provider_label: string;
    model: string;
  };
  recent_uploads: {
    doc_id: string;
    filename: string;
    size: number;
    mtime_str: string;
    module: string;
  }[];
}

export async function getDashboard(): Promise<DashboardData> {
  const resp = await adminFetch(`${API_BASE}/admin/dashboard`);
  const result = await resp.json();
  return result.data;
}

// ---------- 培训课程 CRUD（Admin 认证）----------

export interface TrainingCourse {
  id: string;
  title: string;
  category: string;
  date: string;
  source: string;
  url: string;
  description: string;
}

export async function createCourse(course: Omit<TrainingCourse, 'id'>): Promise<TrainingCourse> {
  const resp = await adminFetch(`${API_BASE}/admin/training/courses`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(course),
  });
  const result = await resp.json();
  if (result.detail) throw new Error(result.detail);
  return result.data;
}

export async function updateCourse(courseId: string, updates: Partial<TrainingCourse>): Promise<TrainingCourse> {
  const resp = await adminFetch(`${API_BASE}/admin/training/courses/${courseId}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ id: courseId, ...updates }),
  });
  const result = await resp.json();
  if (result.detail) throw new Error(result.detail);
  return result.data;
}

export async function deleteCourse(courseId: string): Promise<any> {
  const resp = await adminFetch(`${API_BASE}/admin/training/courses/${courseId}`, { method: 'DELETE' });
  const result = await resp.json();
  if (result.detail) throw new Error(result.detail);
  return result.data;
}

// ---------- iframe URL 配置（Admin 认证 — 管理后台修改）----------

export async function getIframeUrls(): Promise<{ geoanalyze: string; geotool: string }> {
  const resp = await adminFetch(`${API_BASE}/admin/config/iframe-urls`);
  const result = await resp.json();
  return result.data;
}

export async function updateIframeUrls(urls: { geoanalyze?: string; geotool?: string }): Promise<any> {
  const resp = await adminFetch(`${API_BASE}/admin/config/iframe-urls`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(urls),
  });
  const result = await resp.json();
  if (result.detail) throw new Error(result.detail);
  return result.data;
}
