import { useState, useEffect, useMemo } from 'react';
import {
  uploadFile, getDocuments, deleteDocument, reindexAll, getSystemStatus, getAllStats,
  previewSearch, getModulesAdmin, getDocumentContent, revectorizeDocument, moveDocumentModule,
  getVectorsByModule, getOrphanedVectors, deleteOrphanedVectors,
  getLLMConfig, updateLLMConfig, testLLMConnection,
  getDashboard, createCourse, updateCourse, deleteCourse, getTrainingCoursesAdmin,
  getIframeUrls, updateIframeUrls,
  adminLogout, changeAdminPassword, changeKbPassword,
  type ModuleInfo, type DocInfo, type SystemStatus, type DocContent,
  type VectorChunk, type OrphanedVector, type LLMConfig,
  type DashboardData, type TrainingCourse,
} from '../api';

const MODULE_COLORS: Record<string, string> = {
  industry_access: '#2563eb', pricing: '#16a34a', product: '#9333ea',
  service: '#ea580c', sales: '#0891b2', cases: '#ca8a04', marketing: '#dc2626',
  overseas_industry_access: '#7c3aed', overseas_pricing: '#7c3aed',
  overseas_product: '#7c3aed', overseas_service: '#7c3aed',
  overseas_diagnosis: '#7c3aed', overseas_cases: '#7c3aed', overseas_marketing: '#7c3aed',
};

type AdminTab = 'dashboard' | 'docs' | 'vectors' | 'courses' | 'settings';

export default function AdminPage({ onBack }: { onBack: () => void }) {
  const [activeTab, setActiveTab] = useState<AdminTab>('dashboard');
  const [message, setMessage] = useState<{ type: string; text: string } | null>(null);

  const [modules, setModules] = useState<ModuleInfo[]>([]);
  const [dashboard, setDashboard] = useState<DashboardData | null>(null);
  const [documents, setDocuments] = useState<DocInfo[]>([]);
  const [status, setStatus] = useState<SystemStatus | null>(null);
  const [stats, setStats] = useState<Record<string, any>>({});

  // 资料管理
  const [uploadModule, setUploadModule] = useState('industry_access');
  const [uploading, setUploading] = useState(false);
  const [filterScope, setFilterScope] = useState<string>('all'); // all | domestic | overseas | sales
  const [filterModule, setFilterModule] = useState<string>('');
  const [searchText, setSearchText] = useState('');
  const [previewDoc, setPreviewDoc] = useState<DocContent | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [editContent, setEditContent] = useState('');
  const [editModule, setEditModule] = useState('industry_access');
  const [editSheets, setEditSheets] = useState<any[]>([]);
  const [activeSheetIdx, setActiveSheetIdx] = useState(0);
  const [hasEdits, setHasEdits] = useState(false);
  // DOCX 编辑
  const [editDocxParas, setEditDocxParas] = useState<{ text: string; style: string }[]>([]);
  const [editDocxTables, setEditDocxTables] = useState<string[][][]>([]);
  // 分页
  const [currentPage, setCurrentPage] = useState(1);
  const PAGE_SIZE = 20;

  // 向量管理
  const [vectorModule, setVectorModule] = useState('industry_access');
  const [vectorChunks, setVectorChunks] = useState<VectorChunk[]>([]);
  const [vectorTotal, setVectorTotal] = useState(0);
  const [vectorLoading, setVectorLoading] = useState(false);
  const [orphaned, setOrphaned] = useState<OrphanedVector[]>([]);
  const [orphanedLoading, setOrphanedLoading] = useState(false);

  // LLM 配置
  const [llmCfg, setLLMCfg] = useState<LLMConfig | null>(null);
  const [llmProvider, setLLMProvider] = useState('qwen');
  const [llmApiKey, setLLMApiKey] = useState('');
  const [llmBaseUrl, setLLMBaseUrl] = useState('');
  const [llmModel, setLLMModel] = useState('');
  const [llmSaving, setLLMSaving] = useState(false);
  const [llmTesting, setLLMTesting] = useState(false);
  const [llmTestResult, setLLMTestResult] = useState<string | null>(null);

  // 培训课程
  const [courses, setCourses] = useState<TrainingCourse[]>([]);
  const [courseEditing, setCourseEditing] = useState<TrainingCourse | null>(null);
  const [courseForm, setCourseForm] = useState<Omit<TrainingCourse, 'id'>>({
    title: '', category: '', date: '', source: '', url: '', description: '',
  });

  // iframe URL 配置
  const [iframeUrls, setIframeUrls] = useState<{ geoanalyze: string; geotool: string }>({
    geoanalyze: 'https://geoanalyze.rocdesk.com/',
    geotool: 'https://geotool.rocdesk.com/',
  });
  const [iframeSaving, setIframeSaving] = useState(false);

  // 修改密码
  const [adminOldPwd, setAdminOldPwd] = useState('');
  const [adminNewPwd, setAdminNewPwd] = useState('');
  const [adminNewPwd2, setAdminNewPwd2] = useState('');
  const [adminPwdSaving, setAdminPwdSaving] = useState(false);
  const [adminPwdMsg, setAdminPwdMsg] = useState<{ ok: boolean; text: string } | null>(null);
  // 知识库密码
  const [kbOldPwd, setKbOldPwd] = useState('');
  const [kbNewPwd, setKbNewPwd] = useState('');
  const [kbNewPwd2, setKbNewPwd2] = useState('');
  const [kbPwdSaving, setKbPwdSaving] = useState(false);
  const [kbPwdMsg, setKbPwdMsg] = useState<{ ok: boolean; text: string } | null>(null);

  async function loadData() {
    try {
      const [mods, docs, sts, sysSts, dash] = await Promise.all([
        getModulesAdmin(), getDocuments(), getAllStats(), getSystemStatus(), getDashboard(),
      ]);
      setModules(mods);
      setDocuments(docs);
      setStats(sts);
      setStatus(sysSts);
      setDashboard(dash);
    } catch (e: any) {
      setMessage({ type: 'error', text: `加载失败: ${e?.message}` });
    }
  }

  useEffect(() => { loadData(); }, []);

  // === 资料管理 ===

  const filteredDocs = useMemo(() => {
    return documents.filter(d => {
      // 使用后端返回的 module 字段，不再靠文件名猜
      const docModule = d.module || _guessModuleFromFilename(d.filename);
      const docModInfo = modules.find(m => m.value === docModule);
      const docScope = docModInfo?.geo_scope || 'domestic';

      if (filterScope === 'domestic' && docScope !== 'domestic') return false;
      if (filterScope === 'overseas' && docScope !== 'overseas') return false;
      if (filterScope === 'sales' && docModule !== 'sales') return false;
      if (filterModule && docModule !== filterModule) return false;
      if (searchText) {
        if (!d.filename.toLowerCase().includes(searchText.toLowerCase())) return false;
      }
      return true;
    });
  }, [documents, filterScope, filterModule, searchText, modules]);

  // 重置分页
  useEffect(() => { setCurrentPage(1); }, [filterScope, filterModule, searchText]);

  const totalPages = Math.ceil(filteredDocs.length / PAGE_SIZE);
  const pagedDocs = filteredDocs.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

  async function handleMoveModule(docId: string, filename: string, newModule: string) {
    try {
      const result = await moveDocumentModule(docId, newModule);
      const oldLabel = modules.find(m => m.value === result.old_module)?.label || result.old_module;
      const newLabel = modules.find(m => m.value === newModule)?.label || newModule;
      setMessage({
        type: 'success',
        text: `已移动「${filename}」：${oldLabel} → ${newLabel}（删除旧向量${result.vectors_deleted}条，新建向量${result.vectorized}条）`,
      });
      loadData();
    } catch (e: any) {
      setMessage({ type: 'error', text: `移动失败: ${e?.message}` });
    }
  }

  async function handleUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setMessage(null);
    try {
      const result = await uploadFile(file, uploadModule);
      const skipMsg = result.skip_vectorize ? '（出海GEO，不向量化）' : '';
      const conflictMsg = result.name_conflict ? ' ⚠️ 已有同名文件，新文件已用独立ID保存' : '';
      setMessage({
        type: result.name_conflict ? 'error' : 'success',
        text: `上传成功：${file.name} → ${result.chunks}个分块，已向量化${result.vectorized}条 ${skipMsg}${conflictMsg}`,
      });
      loadData();
    } catch (e: any) {
      setMessage({ type: 'error', text: `上传失败: ${e?.message}` });
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  }

  async function handleDelete(docId: string, filename: string) {
    if (!confirm(`确认删除 ${filename}？\n\n该操作会：\n1. 删除上传的源文件\n2. 同步清除向量库中该文档的所有向量\n\n此操作不可撤销。`)) return;
    try {
      const result = await deleteDocument(docId);
      setMessage({ type: 'success', text: `已删除: ${filename}（同步清除 ${result?.vectors_deleted ?? 0} 条向量）` });
      loadData();
    } catch (e: any) {
      setMessage({ type: 'error', text: `删除失败: ${e?.message}` });
    }
  }

  async function handleReindex() {
    if (!confirm('确认重建所有索引？这会清空现有向量数据并重新解析所有上传文件。')) return;
    setUploading(true);
    try {
      const result = await reindexAll();
      setMessage({ type: 'success', text: `重建完成，共处理 ${result.total_chunks} 个分块` });
      loadData();
    } catch (e: any) {
      setMessage({ type: 'error', text: `重建失败: ${e?.message}` });
    } finally {
      setUploading(false);
    }
  }

  async function handleDocPreview(docId: string, filename: string) {
    setPreviewLoading(true);
    // 优先使用后端返回的 module，fallback 到文件名猜测
    const doc = documents.find(d => d.doc_id === docId);
    setEditModule(doc?.module || _guessModuleFromFilename(filename));
    setHasEdits(false);
    setActiveSheetIdx(0);
    try {
      const content = await getDocumentContent(docId);
      setPreviewDoc(content);
      if (content.type === 'text' || content.type === 'md' || content.type === 'csv') {
        setEditContent(content.text);
      } else {
        setEditContent('');
      }
      if (content.sheets && content.sheets.length > 0) {
        setEditSheets(content.sheets.map((s: any) => ({ ...s, rows: s.rows.map((r: any) => [...r]) })));
      } else {
        setEditSheets([]);
      }
      // DOCX: 初始化可编辑段落和表格
      if (content.type === 'docx' && content.pages[0]) {
        const page = content.pages[0];
        setEditDocxParas(page.paragraphs ? page.paragraphs.map((p: any) => ({ text: p.text, style: p.style })) : []);
        setEditDocxTables(page.tables ? page.tables.map((t: string[][]) => t.map((r: string[]) => [...r])) : []);
      } else {
        setEditDocxParas([]);
        setEditDocxTables([]);
      }
    } catch (e: any) {
      setMessage({ type: 'error', text: `预览失败: ${e?.message}` });
    } finally {
      setPreviewLoading(false);
    }
  }

  function handleCellEdit(sheetIdx: number, rowIdx: number, colIdx: number, value: string) {
    setEditSheets(prev => {
      const next = [...prev];
      const sheet = { ...next[sheetIdx] };
      const rows = sheet.rows.map(r => [...r]);
      if (rows[rowIdx]) {
        rows[rowIdx] = [...rows[rowIdx]];
        rows[rowIdx][colIdx] = value;
      }
      sheet.rows = rows;
      sheet.row_count = rows.length;
      next[sheetIdx] = sheet;
      return next;
    });
    setHasEdits(true);
  }

  function handleAddRow(sheetIdx: number, afterRowIdx: number) {
    setEditSheets(prev => {
      const next = [...prev];
      const sheet = { ...next[sheetIdx] };
      const rows = sheet.rows.map(r => [...r]);
      const colCount = rows[afterRowIdx] ? rows[afterRowIdx].length : (sheet.col_count || 1);
      rows.splice(afterRowIdx + 1, 0, new Array(colCount).fill(''));
      sheet.rows = rows;
      sheet.row_count = rows.length;
      next[sheetIdx] = sheet;
      return next;
    });
    setHasEdits(true);
  }

  function handleDeleteRow(sheetIdx: number, rowIdx: number) {
    setEditSheets(prev => {
      const next = [...prev];
      const sheet = { ...next[sheetIdx] };
      const rows = sheet.rows.map(r => [...r]);
      if (rows.length <= 1) {
        rows[0] = new Array(rows[0].length).fill('');
      } else {
        rows.splice(rowIdx, 1);
      }
      sheet.rows = rows;
      sheet.row_count = rows.length;
      next[sheetIdx] = sheet;
      return next;
    });
    setHasEdits(true);
  }

  function handleDuplicateRow(sheetIdx: number, rowIdx: number) {
    setEditSheets(prev => {
      const next = [...prev];
      const sheet = { ...next[sheetIdx] };
      const rows = sheet.rows.map(r => [...r]);
      rows.splice(rowIdx + 1, 0, [...(rows[rowIdx] || [])]);
      sheet.rows = rows;
      sheet.row_count = rows.length;
      next[sheetIdx] = sheet;
      return next;
    });
    setHasEdits(true);
  }

  function handleResetEdits() {
    if (!previewDoc) return;
    if (previewDoc.sheets && previewDoc.sheets.length > 0) {
      setEditSheets(previewDoc.sheets.map(s => ({ ...s, rows: s.rows.map(r => [...r]) })));
    }
    if (previewDoc.text) setEditContent(previewDoc.text);
    if (previewDoc.type === 'docx' && previewDoc.pages[0]) {
      const page = previewDoc.pages[0];
      setEditDocxParas(page.paragraphs ? page.paragraphs.map((p: any) => ({ text: p.text, style: p.style })) : []);
      setEditDocxTables(page.tables ? page.tables.map((t: string[][]) => t.map((r: string[]) => [...r])) : []);
    }
    setHasEdits(false);
  }

  async function handleRevectorize() {
    if (!previewDoc) return;
    try {
      let result;
      if (previewDoc.type === 'excel' && editSheets.length > 0) {
        result = await revectorizeDocument(previewDoc.doc_id, editModule, undefined, editSheets);
      } else if (previewDoc.type === 'text' || previewDoc.type === 'md' || previewDoc.type === 'csv') {
        result = await revectorizeDocument(previewDoc.doc_id, editModule, editContent);
      } else if (previewDoc.type === 'docx' && (editDocxParas.length > 0 || editDocxTables.length > 0)) {
        result = await revectorizeDocument(previewDoc.doc_id, editModule, undefined, undefined, editDocxParas, editDocxTables);
      } else {
        result = await revectorizeDocument(previewDoc.doc_id, editModule);
      }
      setMessage({ type: 'success', text: `重新向量化完成：${result.chunks}个分块，已向量化${result.vectorized}条` });
      setPreviewDoc(null);
      setHasEdits(false);
      loadData();
    } catch (e: any) {
      setMessage({ type: 'error', text: `重新向量化失败: ${e?.message}` });
    }
  }

  // === 向量管理 ===

  async function loadVectors(module: string) {
    setVectorLoading(true);
    try {
      const data = await getVectorsByModule(module);
      setVectorChunks(data.chunks);
      setVectorTotal(data.total);
    } catch (e: any) {
      setMessage({ type: 'error', text: `加载向量失败: ${e?.message}` });
    } finally {
      setVectorLoading(false);
    }
  }

  async function loadOrphaned() {
    setOrphanedLoading(true);
    try {
      const data = await getOrphanedVectors();
      setOrphaned(data.orphaned);
    } catch (e: any) {
      setMessage({ type: 'error', text: `加载孤立向量失败: ${e?.message}` });
    } finally {
      setOrphanedLoading(false);
    }
  }

  async function handleDeleteOrphaned() {
    if (!confirm(`确认清理 ${orphaned.length} 条孤立向量？`)) return;
    try {
      const result = await deleteOrphanedVectors();
      setMessage({ type: 'success', text: `已清理 ${result.deleted} 条孤立向量` });
      setOrphaned([]);
      loadOrphaned();
      loadData();
    } catch (e: any) {
      setMessage({ type: 'error', text: `清理失败: ${e?.message}` });
    }
  }

  // === LLM 配置 ===

  async function loadLLM() {
    try {
      const cfg = await getLLMConfig();
      setLLMCfg(cfg);
      setLLMProvider(cfg.provider);
      setLLMBaseUrl(cfg.base_url);
      setLLMModel(cfg.model);
    } catch (e: any) {
      setMessage({ type: 'error', text: `加载LLM配置失败: ${e?.message}` });
    }
  }

  async function handleSaveLLM() {
    setLLMSaving(true);
    setMessage(null);
    try {
      await updateLLMConfig({ provider: llmProvider, api_key: llmApiKey, base_url: llmBaseUrl, model: llmModel });
      setMessage({ type: 'success', text: 'LLM 配置已保存' });
      setLLMApiKey('');
      loadLLM();
      loadData();
    } catch (e: any) {
      setMessage({ type: 'error', text: `保存失败: ${e?.message}` });
    } finally {
      setLLMSaving(false);
    }
  }

  async function handleTestLLM() {
    setLLMTesting(true);
    setLLMTestResult(null);
    try {
      const result = await testLLMConnection();
      if (result.success) {
        setLLMTestResult(`✅ 连接成功，响应: ${result.response}`);
      } else {
        setLLMTestResult(`❌ 连接失败: ${result.error}`);
      }
    } catch (e: any) {
      setLLMTestResult(`❌ 测试异常: ${e?.message}`);
    } finally {
      setLLMTesting(false);
    }
  }

  function handleProviderChange(p: string) {
    setLLMProvider(p);
    if (llmCfg && llmCfg.providers[p]) {
      const info = llmCfg.providers[p];
      setLLMBaseUrl(info.base_url);
      if (info.models.length > 0 && !info.models.includes(llmModel)) {
        setLLMModel(info.models[0]);
      }
    }
  }

  // === 培训课程 ===

  async function loadCourses() {
    try {
      const data = await getTrainingCoursesAdmin();
      setCourses(data);
    } catch (e: any) {
      setMessage({ type: 'error', text: `加载课程失败: ${e?.message}` });
    }
  }

  async function handleSaveCourse() {
    if (!courseForm.title.trim()) {
      setMessage({ type: 'error', text: '课程标题不能为空' });
      return;
    }
    try {
      if (courseEditing) {
        await updateCourse(courseEditing.id, courseForm);
        setMessage({ type: 'success', text: '课程已更新' });
      } else {
        await createCourse(courseForm);
        setMessage({ type: 'success', text: '课程已新增' });
      }
      setCourseEditing(null);
      setCourseForm({ title: '', category: '', date: '', source: '', url: '', description: '' });
      loadCourses();
    } catch (e: any) {
      setMessage({ type: 'error', text: `保存失败: ${e?.message}` });
    }
  }

  async function handleDeleteCourse(id: string, title: string) {
    if (!confirm(`确认删除课程「${title}」？`)) return;
    try {
      await deleteCourse(id);
      setMessage({ type: 'success', text: '课程已删除' });
      loadCourses();
    } catch (e: any) {
      setMessage({ type: 'error', text: `删除失败: ${e?.message}` });
    }
  }

  function startEditCourse(c: TrainingCourse) {
    setCourseEditing(c);
    setCourseForm({
      title: c.title, category: c.category, date: c.date,
      source: c.source, url: c.url, description: c.description,
    });
  }

  function resetCourseForm() {
    setCourseEditing(null);
    setCourseForm({ title: '', category: '', date: '', source: '', url: '', description: '' });
  }

  // === iframe URL ===

  async function loadIframeUrls() {
    try {
      const data = await getIframeUrls();
      setIframeUrls(data);
    } catch (e: any) {
      // 用默认值
    }
  }

  async function handleSaveIframe() {
    setIframeSaving(true);
    try {
      await updateIframeUrls(iframeUrls);
      setMessage({ type: 'success', text: 'iframe URL 配置已保存' });
    } catch (e: any) {
      setMessage({ type: 'error', text: `保存失败: ${e?.message}` });
    } finally {
      setIframeSaving(false);
    }
  }

  async function handleChangeAdminPwd() {
    setAdminPwdMsg(null);
    if (!adminOldPwd || !adminNewPwd || !adminNewPwd2) {
      setAdminPwdMsg({ ok: false, text: '请填写所有字段' });
      return;
    }
    if (adminNewPwd.length < 6) {
      setAdminPwdMsg({ ok: false, text: '新密码至少6位' });
      return;
    }
    if (adminNewPwd !== adminNewPwd2) {
      setAdminPwdMsg({ ok: false, text: '两次输入的新密码不一致' });
      return;
    }
    setAdminPwdSaving(true);
    try {
      await changeAdminPassword(adminOldPwd, adminNewPwd);
      setAdminPwdMsg({ ok: true, text: '密码修改成功，即将跳转登录页...' });
      setAdminOldPwd(''); setAdminNewPwd(''); setAdminNewPwd2('');
      // 清除 token，触发重新登录
      setTimeout(() => { window.dispatchEvent(new CustomEvent('admin-unauthorized')); }, 1500);
    } catch (e: any) {
      setAdminPwdMsg({ ok: false, text: e?.message || '修改失败' });
    } finally {
      setAdminPwdSaving(false);
    }
  }

  async function handleChangeKbPwd() {
    setKbPwdMsg(null);
    if (!kbOldPwd || !kbNewPwd || !kbNewPwd2) {
      setKbPwdMsg({ ok: false, text: '请填写所有字段' });
      return;
    }
    if (kbNewPwd.length < 4) {
      setKbPwdMsg({ ok: false, text: '新密码至少4位' });
      return;
    }
    if (kbNewPwd !== kbNewPwd2) {
      setKbPwdMsg({ ok: false, text: '两次输入的新密码不一致' });
      return;
    }
    setKbPwdSaving(true);
    try {
      await changeKbPassword(kbOldPwd, kbNewPwd);
      setKbPwdMsg({ ok: true, text: '知识库密码修改成功，知识库用户需重新登录' });
      setKbOldPwd(''); setKbNewPwd(''); setKbNewPwd2('');
    } catch (e: any) {
      setKbPwdMsg({ ok: false, text: e?.message || '修改失败' });
    } finally {
      setKbPwdSaving(false);
    }
  }

  function _guessModuleFromFilename(filename: string): string {
    const name = filename.toLowerCase();
    const isOverseas = ['出海', 'overseas', '海外'].some(k => name.includes(k));
    const mapping: Record<string, string> = {
      '行业': 'industry_access', '准入': 'industry_access',
      '报价': 'pricing', '价格': 'pricing',
      '产品': 'product', '介绍': 'product',
      '服务': 'service', '流程': 'service',
      '话术': 'sales', '销售': 'sales',
      '案例': 'cases', '成功': 'cases',
      '外宣': 'marketing', '素材': 'marketing',
    };
    for (const key in mapping) {
      if (name.includes(key)) {
        return isOverseas ? `overseas_${mapping[key]}` : mapping[key];
      }
    }
    return 'industry_access';
  }

  // 分组统计
  const domesticModules = modules.filter(m => m.geo_scope !== 'overseas');
  const overseasModules = modules.filter(m => m.geo_scope === 'overseas');

  function getDocCountForModule(modValue: string): number {
    return documents.filter(d => {
      const docMod = d.module || _guessModuleFromFilename(d.filename);
      return docMod === modValue;
    }).length;
  }

  const tabs: { id: AdminTab; label: string; icon: string }[] = [
    { id: 'dashboard', label: '总览仪表盘', icon: '📊' },
    { id: 'docs', label: '资料管理', icon: '📁' },
    { id: 'vectors', label: '向量管理', icon: '🔢' },
    { id: 'courses', label: '培训课程', icon: '🎬' },
    { id: 'settings', label: '系统设置', icon: '⚙️' },
  ];

  return (
    <div style={{ height: '100vh', overflow: 'auto', background: '#f8fafc', fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif' }}>
      {/* Header */}
      <div style={{ background: 'white', borderBottom: '1px solid #e2e8f0', padding: '12px 24px', display: 'flex', alignItems: 'center', gap: 12, position: 'sticky', top: 0, zIndex: 10 }}>
        <button onClick={onBack} style={{ border: '1px solid #e2e8f0', borderRadius: 8, padding: '6px 14px', background: 'white', cursor: 'pointer', fontSize: 13, color: '#4b5563' }}>← 返回</button>
        <span style={{ fontSize: 16, fontWeight: 700, color: '#1e293b' }}>管理后台</span>
        <button
          onClick={async () => { await adminLogout(); onBack(); }}
          style={{ marginLeft: 'auto', border: '1px solid #e2e8f0', borderRadius: 8, padding: '6px 14px', background: 'white', cursor: 'pointer', fontSize: 13, color: '#6b7280' }}
        >退出登录</button>
        <div style={{ display: 'flex', gap: 4, marginLeft: 16, flexWrap: 'wrap' }}>
          {tabs.map(t => (
            <button
              key={t.id}
              onClick={() => {
                setActiveTab(t.id);
                if (t.id === 'vectors') { loadVectors(vectorModule); loadOrphaned(); }
                if (t.id === 'courses') loadCourses();
                if (t.id === 'settings') { loadLLM(); loadIframeUrls(); }
              }}
              style={{
                padding: '4px 12px',
                border: activeTab === t.id ? '1px solid #2563eb' : '1px solid #e2e8f0',
                borderRadius: 6,
                background: activeTab === t.id ? '#eff6ff' : 'white',
                cursor: 'pointer',
                fontSize: 12,
                color: activeTab === t.id ? '#2563eb' : '#64748b',
                whiteSpace: 'nowrap',
              }}
            >
              {t.icon} {t.label}
            </button>
          ))}
        </div>
      </div>

      <div style={{ maxWidth: 1200, margin: '0 auto', padding: '20px 24px' }}>
        {message && (
          <div style={{ padding: '10px 16px', borderRadius: 8, marginBottom: 16, fontSize: 14, background: message.type === 'success' ? '#f0fdf4' : '#fef2f2', color: message.type === 'success' ? '#16a34a' : '#dc2626', border: `1px solid ${message.type === 'success' ? '#bbf7d0' : '#fecaca'}` }}>{message.text}</div>
        )}

        {/* ===== Tab 1: 总览仪表盘 ===== */}
        {activeTab === 'dashboard' && dashboard && (
          <>
            {/* 4个指标卡片 */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: 12, marginBottom: 16 }}>
              <div style={{ background: 'white', borderRadius: 12, border: '1px solid #e2e8f0', padding: '16px 20px' }}>
                <div style={{ fontSize: 12, color: '#64748b' }}>存储用量</div>
                <div style={{ fontSize: 28, fontWeight: 700, color: '#2563eb' }}>{dashboard.storage.total_size_mb} <span style={{ fontSize: 14, fontWeight: 400 }}>MB</span></div>
                <div style={{ fontSize: 11, color: '#94a3b8' }}>{dashboard.storage.file_count} 个文件</div>
              </div>
              <div style={{ background: 'white', borderRadius: 12, border: '1px solid #e2e8f0', padding: '16px 20px' }}>
                <div style={{ fontSize: 12, color: '#64748b' }}>向量总数</div>
                <div style={{ fontSize: 28, fontWeight: 700, color: '#16a34a' }}>{dashboard.vectors.total}</div>
                <div style={{ fontSize: 11, color: dashboard.vectors.orphaned_count > 0 ? '#dc2626' : '#94a3b8' }}>
                  {dashboard.vectors.orphaned_count > 0 ? `${dashboard.vectors.orphaned_count} 条孤立向量` : '无孤立向量'}
                </div>
              </div>
              <div style={{ background: 'white', borderRadius: 12, border: '1px solid #e2e8f0', padding: '16px 20px' }}>
                <div style={{ fontSize: 12, color: '#64748b' }}>LLM 模型</div>
                <div style={{ fontSize: 18, fontWeight: 700, color: dashboard.llm.configured ? (dashboard.llm.degraded ? '#dc2626' : '#16a34a') : '#ca8a04' }}>
                  {dashboard.llm.configured ? (dashboard.llm.degraded ? '降级中' : '已配置') : '未配置'}
                </div>
                <div style={{ fontSize: 11, color: '#94a3b8' }}>{dashboard.llm.provider_label} · {dashboard.llm.model}</div>
              </div>
              <div style={{ background: 'white', borderRadius: 12, border: '1px solid #e2e8f0', padding: '16px 20px' }}>
                <div style={{ fontSize: 12, color: '#64748b' }}>模块数</div>
                <div style={{ fontSize: 28, fontWeight: 700, color: '#9333ea' }}>{modules.length}</div>
                <div style={{ fontSize: 11, color: '#94a3b8' }}>{domesticModules.length} 国内 + {overseasModules.length} 出海</div>
              </div>
            </div>

            {/* 最近上传 */}
            <div style={{ background: 'white', borderRadius: 12, border: '1px solid #e2e8f0', padding: '16px 20px', marginBottom: 16 }}>
              <div style={{ fontSize: 14, fontWeight: 600, color: '#1e293b', marginBottom: 12 }}>最近上传</div>
              {dashboard.recent_uploads.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '20px', color: '#94a3b8', fontSize: 13 }}>暂无上传文件</div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {dashboard.recent_uploads.map((f, i) => (
                    <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 10px', background: '#f8fafc', borderRadius: 6 }}>
                      <span style={{ fontSize: 16 }}>📄</span>
                      <span style={{ fontSize: 13, fontWeight: 500, color: '#1e293b', flex: 1 }}>{f.filename}</span>
                      <span style={{ fontSize: 11, color: '#94a3b8' }}>{(f.size / 1024).toFixed(1)} KB</span>
                      <span style={{ fontSize: 11, color: '#94a3b8' }}>{f.mtime_str}</span>
                      {f.module && (
                        <span style={{ fontSize: 10, padding: '1px 6px', borderRadius: 4, background: '#eff6ff', color: '#2563eb' }}>
                          {modules.find(m => m.value === f.module)?.label || f.module}
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* 模块向量统计 */}
            <div style={{ background: 'white', borderRadius: 12, border: '1px solid #e2e8f0', padding: '16px 20px' }}>
              <div style={{ fontSize: 14, fontWeight: 600, color: '#1e293b', marginBottom: 12 }}>模块向量统计</div>
              <div style={{ fontSize: 12, fontWeight: 500, color: '#2563eb', marginBottom: 6 }}>国内GEO</div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(130px, 1fr))', gap: 8, marginBottom: 12 }}>
                {Object.entries(dashboard.vectors.modules).filter(([, v]) => v.scope === 'domestic').map(([key, m]) => (
                  <div key={key} style={{ background: '#f8fafc', borderRadius: 8, padding: 8, border: `2px solid ${MODULE_COLORS[key] || '#94a3b8'}22` }}>
                    <div style={{ fontSize: 10, color: '#64748b' }}>{m.label}</div>
                    <div style={{ fontSize: 18, fontWeight: 700, color: MODULE_COLORS[key] || '#1e293b' }}>{m.count}</div>
                  </div>
                ))}
              </div>
              <div style={{ fontSize: 12, fontWeight: 500, color: '#7c3aed', marginBottom: 6 }}>出海GEO（不向量化）</div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(130px, 1fr))', gap: 8 }}>
                {Object.entries(dashboard.vectors.modules).filter(([, v]) => v.scope === 'overseas').map(([key, m]) => (
                  <div key={key} style={{ background: '#faf5ff', borderRadius: 8, padding: 8, border: '2px solid #7c3aed22' }}>
                    <div style={{ fontSize: 10, color: '#64748b' }}>{m.label}</div>
                    <div style={{ fontSize: 18, fontWeight: 700, color: '#7c3aed' }}>{m.count}</div>
                  </div>
                ))}
              </div>
            </div>
          </>
        )}

        {/* ===== Tab 2: 资料管理 ===== */}
        {activeTab === 'docs' && (
          <div style={{ display: 'flex', gap: 16, minHeight: 'calc(100vh - 120px)' }}>
            {/* 左侧分组导航 */}
            <div style={{ width: 200, minWidth: 200, background: 'white', borderRadius: 12, border: '1px solid #e2e8f0', padding: '14px 12px', overflow: 'auto' }}>
              <div style={{ fontSize: 13, fontWeight: 600, color: '#1e293b', marginBottom: 10, padding: '0 4px' }}>分组导航</div>

              {/* 全部 */}
              <div onClick={() => { setFilterScope('all'); setFilterModule(''); }}
                style={{
                  padding: '7px 10px', borderRadius: 6, cursor: 'pointer',
                  background: filterScope === 'all' && !filterModule ? '#eff6ff' : 'transparent',
                  display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                }}
              >
                <span style={{ fontSize: 13, fontWeight: filterScope === 'all' && !filterModule ? 600 : 400, color: filterScope === 'all' && !filterModule ? '#2563eb' : '#475569' }}>全部文档</span>
                <span style={{ fontSize: 11, color: '#94a3b8' }}>{documents.length}</span>
              </div>

              {/* 国内GEO */}
              <div style={{ fontSize: 12, fontWeight: 600, color: '#2563eb', marginTop: 10, marginBottom: 4, padding: '0 4px' }}>国内GEO</div>
              {domesticModules.map(m => {
                const count = getDocCountForModule(m.value);
                const isActive = filterModule === m.value;
                return (
                  <div key={m.value} onClick={() => { setFilterScope('domestic'); setFilterModule(isActive ? '' : m.value); }}
                    style={{
                      padding: '6px 10px', borderRadius: 6, cursor: 'pointer',
                      background: isActive ? '#eff6ff' : 'transparent',
                      display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                    }}
                  >
                    <span style={{ fontSize: 12, fontWeight: isActive ? 600 : 400, color: isActive ? '#2563eb' : '#475569' }}>{m.label}</span>
                    <span style={{ fontSize: 11, color: '#94a3b8' }}>{count}</span>
                  </div>
                );
              })}

              {/* 出海GEO */}
              <div style={{ fontSize: 12, fontWeight: 600, color: '#7c3aed', marginTop: 10, marginBottom: 4, padding: '0 4px' }}>出海GEO</div>
              {overseasModules.map(m => {
                const count = getDocCountForModule(m.value);
                const isActive = filterModule === m.value;
                return (
                  <div key={m.value} onClick={() => { setFilterScope('overseas'); setFilterModule(isActive ? '' : m.value); }}
                    style={{
                      padding: '6px 10px', borderRadius: 6, cursor: 'pointer',
                      background: isActive ? '#faf5ff' : 'transparent',
                      display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                    }}
                  >
                    <span style={{ fontSize: 12, fontWeight: isActive ? 600 : 400, color: isActive ? '#7c3aed' : '#475569' }}>{m.label}</span>
                    <span style={{ fontSize: 11, color: '#94a3b8' }}>{count}</span>
                  </div>
                );
              })}

              {/* 销售培训 */}
              <div style={{ fontSize: 12, fontWeight: 600, color: '#ea580c', marginTop: 10, marginBottom: 4, padding: '0 4px' }}>销售培训</div>
              <div onClick={() => { setFilterScope('sales'); setFilterModule(filterModule === 'sales' ? '' : 'sales'); }}
                style={{
                  padding: '6px 10px', borderRadius: 6, cursor: 'pointer',
                  background: filterModule === 'sales' ? '#fff7ed' : 'transparent',
                  display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                }}
              >
                <span style={{ fontSize: 12, fontWeight: filterModule === 'sales' ? 600 : 400, color: filterModule === 'sales' ? '#ea580c' : '#475569' }}>话术库</span>
                <span style={{ fontSize: 11, color: '#94a3b8' }}>{getDocCountForModule('sales')}</span>
              </div>
            </div>

            {/* 右侧内容 */}
            <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 12 }}>
              {/* 上传区 */}
              <div style={{ background: 'white', borderRadius: 12, border: '1px solid #e2e8f0', padding: '14px 20px' }}>
                <div style={{ fontSize: 14, fontWeight: 600, color: '#1e293b', marginBottom: 10 }}>上传文件</div>
                <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
                  <select value={uploadModule} onChange={e => setUploadModule(e.target.value)}
                    style={{ padding: '7px 10px', border: '1px solid #e2e8f0', borderRadius: 6, fontSize: 13, outline: 'none' }}
                  >
                    <optgroup label="国内GEO">
                      {domesticModules.map(m => <option key={m.value} value={m.value}>{m.label}</option>)}
                    </optgroup>
                    <optgroup label="出海GEO">
                      {overseasModules.map(m => <option key={m.value} value={m.value}>{m.label}</option>)}
                    </optgroup>
                    <optgroup label="销售培训">
                      <option value="sales">销售话术</option>
                    </optgroup>
                  </select>
                  <label style={{
                    padding: '7px 18px', border: 'none', borderRadius: 6,
                    cursor: uploading ? 'wait' : 'pointer',
                    background: uploading ? '#94a3b8' : '#2563eb',
                    color: 'white', fontSize: 13, fontWeight: 500,
                  }}>
                    {uploading ? '上传中...' : '选择文件'}
                    <input type="file" onChange={handleUpload} style={{ display: 'none' }} accept=".pdf,.xlsx,.xls,.docx,.pptx,.txt,.md,.csv,.png,.jpg,.jpeg" />
                  </label>
                  <span style={{ fontSize: 12, color: '#94a3b8' }}>
                    {modules.find(m => m.value === uploadModule)?.geo_scope === 'overseas'
                      ? '⚠️ 出海GEO文件仅存储展示，不执行向量化'
                      : '支持 PDF / Excel / Word / PPT / 图片 / TXT'}
                  </span>
                </div>
              </div>

              {/* 文档列表 */}
              <div style={{ background: 'white', borderRadius: 12, border: '1px solid #e2e8f0', padding: '14px 20px', flex: 1 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                  <div style={{ fontSize: 14, fontWeight: 600, color: '#1e293b' }}>
                    文档列表 ({filteredDocs.length})
                  </div>
                  <button onClick={handleReindex} disabled={uploading}
                    style={{ padding: '5px 12px', border: '1px solid #e2e8f0', borderRadius: 6, background: 'white', cursor: 'pointer', fontSize: 12, color: '#dc2626' }}
                  >重建全部索引</button>
                </div>

                {/* 筛选栏 */}
                <div style={{ display: 'flex', gap: 8, marginBottom: 10 }}>
                  <input type="text" value={searchText} onChange={e => setSearchText(e.target.value)}
                    placeholder="搜索文件名..."
                    style={{ flex: 1, maxWidth: 300, padding: '6px 12px', border: '1px solid #e2e8f0', borderRadius: 6, fontSize: 13, outline: 'none' }}
                  />
                  <span style={{ fontSize: 12, color: '#94a3b8', alignSelf: 'center' }}>
                    {filterModule ? `模块: ${modules.find(m => m.value === filterModule)?.label || filterModule}` : filterScope === 'all' ? '全部 scope' : `scope: ${filterScope}`}
                  </span>
                </div>

                {filteredDocs.length === 0 ? (
                  <div style={{ textAlign: 'center', padding: '24px', color: '#94a3b8', fontSize: 14 }}>暂无文档</div>
                ) : (
                  <>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                    {pagedDocs.map(doc => {
                      const docModule = doc.module || _guessModuleFromFilename(doc.filename);
                      const modInfo = modules.find(m => m.value === docModule);
                      const isOverseas = modInfo?.geo_scope === 'overseas';
                      return (
                        <div key={doc.doc_id} style={{
                          display: 'flex', alignItems: 'center', gap: 8, padding: '8px 12px',
                          background: isOverseas ? '#faf5ff' : '#f8fafc',
                          borderRadius: 6, border: `1px solid ${isOverseas ? '#e9d5ff' : '#f1f5f9'}`,
                        }}>
                          <span style={{ fontSize: 18 }}>📄</span>
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div style={{ fontSize: 13, fontWeight: 500, color: '#1e293b', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{doc.filename}</div>
                            <div style={{ fontSize: 11, color: '#94a3b8' }}>
                              {(doc.size / 1024).toFixed(1)} KB · {doc.doc_id}
                            </div>
                          </div>
                          {/* 移动模块下拉 */}
                          <select
                            value={docModule}
                            onChange={e => { if (e.target.value !== docModule) handleMoveModule(doc.doc_id, doc.filename, e.target.value); }}
                            title="切换归属模块"
                            style={{ padding: '3px 6px', border: '1px solid #e2e8f0', borderRadius: 4, fontSize: 11, outline: 'none', color: isOverseas ? '#7c3aed' : '#2563eb', background: isOverseas ? '#faf5ff' : '#eff6ff', cursor: 'pointer' }}
                          >
                            <optgroup label="国内GEO">
                              {domesticModules.map(m => <option key={m.value} value={m.value}>{m.label}</option>)}
                            </optgroup>
                            <optgroup label="出海GEO">
                              {overseasModules.map(m => <option key={m.value} value={m.value}>{m.label}</option>)}
                            </optgroup>
                          </select>
                          {isOverseas && (
                            <span style={{ fontSize: 10, padding: '2px 6px', borderRadius: 3, background: '#fef3c7', color: '#92400e' }}>不向量化</span>
                          )}
                          <button onClick={() => handleDocPreview(doc.doc_id, doc.filename)}
                            style={{ padding: '4px 10px', border: '1px solid #bfdbfe', borderRadius: 6, background: 'white', cursor: 'pointer', fontSize: 12, color: '#2563eb' }}
                          >预览/编辑</button>
                          <button onClick={() => handleDelete(doc.doc_id, doc.filename)}
                            style={{ padding: '4px 10px', border: '1px solid #fecaca', borderRadius: 6, background: 'white', cursor: 'pointer', fontSize: 12, color: '#dc2626' }}
                          >删除</button>
                        </div>
                      );
                    })}
                  </div>
                  {/* 分页控件 */}
                  {totalPages > 1 && (
                    <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 6, marginTop: 12, padding: '8px 0' }}>
                      <button onClick={() => setCurrentPage(p => Math.max(1, p - 1))} disabled={currentPage === 1}
                        style={{ padding: '4px 10px', border: '1px solid #e2e8f0', borderRadius: 4, background: currentPage === 1 ? '#f1f5f9' : 'white', cursor: currentPage === 1 ? 'default' : 'pointer', fontSize: 12, color: currentPage === 1 ? '#cbd5e1' : '#475569' }}
                      >上一页</button>
                      {Array.from({ length: totalPages }, (_, i) => i + 1).filter(p => Math.abs(p - currentPage) <= 3 || p === 1 || p === totalPages).map((p, i, arr) => (
                        <span key={p} style={{ display: 'flex', alignItems: 'center' }}>
                          {i > 0 && arr[i - 1] !== p - 1 && <span style={{ color: '#94a3b8', fontSize: 12, padding: '0 4px' }}>…</span>}
                          <button onClick={() => setCurrentPage(p)}
                            style={{
                              padding: '4px 10px', border: currentPage === p ? '1px solid #2563eb' : '1px solid #e2e8f0', borderRadius: 4,
                              background: currentPage === p ? '#eff6ff' : 'white', cursor: 'pointer', fontSize: 12,
                              color: currentPage === p ? '#2563eb' : '#475569', fontWeight: currentPage === p ? 600 : 400,
                            }}
                          >{p}</button>
                        </span>
                      ))}
                      <span style={{ fontSize: 11, color: '#94a3b8' }}>共 {filteredDocs.length} 条</span>
                      <button onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))} disabled={currentPage === totalPages}
                        style={{ padding: '4px 10px', border: '1px solid #e2e8f0', borderRadius: 4, background: currentPage === totalPages ? '#f1f5f9' : 'white', cursor: currentPage === totalPages ? 'default' : 'pointer', fontSize: 12, color: currentPage === totalPages ? '#cbd5e1' : '#475569' }}
                      >下一页</button>
                    </div>
                  )}
                  </>
                )}
              </div>
            </div>
          </div>
        )}

        {/* ===== Tab 3: 向量管理（仅国内GEO）===== */}
        {activeTab === 'vectors' && (
          <>
            <div style={{ background: '#eff6ff', borderRadius: 8, padding: '10px 14px', marginBottom: 12, fontSize: 12, color: '#1e40af' }}>
              ℹ️ 向量管理仅适用于国内GEO模块。出海GEO文件不做向量化，不在此管理。
            </div>
            <div style={{ background: 'white', borderRadius: 12, border: '1px solid #e2e8f0', padding: '16px 20px', marginBottom: 16 }}>
              <div style={{ fontSize: 14, fontWeight: 600, color: '#1e293b', marginBottom: 12 }}>向量分块列表</div>
              <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
                <select value={vectorModule} onChange={e => { setVectorModule(e.target.value); loadVectors(e.target.value); }}
                  style={{ padding: '7px 10px', border: '1px solid #e2e8f0', borderRadius: 6, fontSize: 13, outline: 'none' }}
                >
                  {domesticModules.map(m => <option key={m.value} value={m.value}>{m.label}</option>)}
                </select>
                <button onClick={() => loadVectors(vectorModule)} disabled={vectorLoading}
                  style={{ padding: '6px 14px', border: '1px solid #e2e8f0', borderRadius: 6, background: 'white', cursor: 'pointer', fontSize: 12, color: '#4b5563' }}
                >{vectorLoading ? '加载中...' : '刷新'}</button>
                <span style={{ fontSize: 12, color: '#94a3b8', alignSelf: 'center' }}>共 {vectorTotal} 条向量</span>
              </div>
              {vectorChunks.length > 0 ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 400, overflow: 'auto' }}>
                  {vectorChunks.map((chunk, i) => (
                    <div key={i} style={{ background: '#f8fafc', borderRadius: 6, padding: 10, border: '1px solid #f1f5f9' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
                        <span style={{ fontSize: 12, fontWeight: 500, color: '#1e293b' }}>{chunk.source_file} · {chunk.source_location}</span>
                        <span style={{ fontSize: 10, color: '#94a3b8' }}>#{chunk.chunk_index}</span>
                      </div>
                      <div style={{ fontSize: 12, color: '#64748b', lineHeight: 1.6 }}>{chunk.text}</div>
                    </div>
                  ))}
                </div>
              ) : (
                <div style={{ textAlign: 'center', padding: '24px', color: '#94a3b8', fontSize: 14 }}>{vectorLoading ? '加载中...' : '暂无向量数据'}</div>
              )}
            </div>

            <div style={{ background: 'white', borderRadius: 12, border: '1px solid #e2e8f0', padding: '16px 20px', marginBottom: 16 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                <div style={{ fontSize: 14, fontWeight: 600, color: '#1e293b' }}>孤立向量 <span style={{ fontSize: 12, color: '#94a3b8', fontWeight: 400 }}>（文件已删除但向量残留）</span></div>
                <button onClick={() => loadOrphaned()} disabled={orphanedLoading}
                  style={{ padding: '4px 10px', border: '1px solid #e2e8f0', borderRadius: 6, background: 'white', cursor: 'pointer', fontSize: 12, color: '#4b5563' }}
                >{orphanedLoading ? '...' : '检测'}</button>
              </div>
              {orphaned.length > 0 ? (
                <>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 12, maxHeight: 300, overflow: 'auto' }}>
                    {orphaned.map((v, i) => (
                      <div key={i} style={{ background: '#fffbeb', borderRadius: 6, padding: 8, border: '1px solid #fde68a' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                          <span style={{ fontSize: 12, fontWeight: 500, color: '#92400e' }}>{v.source_file}</span>
                          <span style={{ fontSize: 10, color: '#94a3b8' }}>{v.module_label}</span>
                        </div>
                        <div style={{ fontSize: 11, color: '#64748b', marginTop: 2 }}>{v.text_preview}</div>
                      </div>
                    ))}
                  </div>
                  <button onClick={handleDeleteOrphaned}
                    style={{ padding: '7px 14px', border: 'none', borderRadius: 8, cursor: 'pointer', background: '#dc2626', color: 'white', fontSize: 13, fontWeight: 500 }}
                  >清理全部孤立向量 ({orphaned.length})</button>
                </>
              ) : (
                <div style={{ textAlign: 'center', padding: '24px', color: '#94a3b8', fontSize: 14 }}>{orphanedLoading ? '检测中...' : '无孤立向量'}</div>
              )}
            </div>
          </>
        )}

        {/* ===== Tab 4: 培训课程 ===== */}
        {activeTab === 'courses' && (
          <>
            {/* 新增/编辑表单 */}
            <div style={{ background: 'white', borderRadius: 12, border: '1px solid #e2e8f0', padding: '16px 20px', marginBottom: 16 }}>
              <div style={{ fontSize: 14, fontWeight: 600, color: '#1e293b', marginBottom: 12 }}>
                {courseEditing ? '编辑课程' : '新增课程'}
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <input type="text" value={courseForm.title} onChange={e => setCourseForm({ ...courseForm, title: e.target.value })}
                  placeholder="课程标题"
                  style={{ padding: '8px 12px', border: '1px solid #e2e8f0', borderRadius: 6, fontSize: 13, outline: 'none', gridColumn: '1 / -1' }}
                />
                <input type="text" value={courseForm.category} onChange={e => setCourseForm({ ...courseForm, category: e.target.value })}
                  placeholder="分类（如：销售技巧、产品功能、运营服务）"
                  style={{ padding: '8px 12px', border: '1px solid #e2e8f0', borderRadius: 6, fontSize: 13, outline: 'none' }}
                />
                <input type="text" value={courseForm.date} onChange={e => setCourseForm({ ...courseForm, date: e.target.value })}
                  placeholder="日期 (YYYY-MM-DD)"
                  style={{ padding: '8px 12px', border: '1px solid #e2e8f0', borderRadius: 6, fontSize: 13, outline: 'none' }}
                />
                <input type="text" value={courseForm.source} onChange={e => setCourseForm({ ...courseForm, source: e.target.value })}
                  placeholder="来源"
                  style={{ padding: '8px 12px', border: '1px solid #e2e8f0', borderRadius: 6, fontSize: 13, outline: 'none' }}
                />
                <input type="text" value={courseForm.url} onChange={e => setCourseForm({ ...courseForm, url: e.target.value })}
                  placeholder="iframe 播放 URL"
                  style={{ padding: '8px 12px', border: '1px solid #e2e8f0', borderRadius: 6, fontSize: 13, outline: 'none' }}
                />
                <textarea value={courseForm.description} onChange={e => setCourseForm({ ...courseForm, description: e.target.value })}
                  placeholder="课程描述"
                  style={{ padding: '8px 12px', border: '1px solid #e2e8f0', borderRadius: 6, fontSize: 13, outline: 'none', gridColumn: '1 / -1', minHeight: 60, resize: 'vertical' }}
                />
              </div>
              <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
                <button onClick={handleSaveCourse}
                  style={{ padding: '7px 18px', border: 'none', borderRadius: 6, cursor: 'pointer', background: '#ea580c', color: 'white', fontSize: 13, fontWeight: 500 }}
                >{courseEditing ? '更新' : '新增'}课程</button>
                {courseEditing && (
                  <button onClick={resetCourseForm}
                    style={{ padding: '7px 14px', border: '1px solid #e2e8f0', borderRadius: 6, background: 'white', cursor: 'pointer', fontSize: 13, color: '#64748b' }}
                  >取消编辑</button>
                )}
              </div>
            </div>

            {/* 课程列表 */}
            <div style={{ background: 'white', borderRadius: 12, border: '1px solid #e2e8f0', padding: '16px 20px' }}>
              <div style={{ fontSize: 14, fontWeight: 600, color: '#1e293b', marginBottom: 12 }}>课程列表 ({courses.length})</div>
              {courses.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '32px', color: '#94a3b8', fontSize: 14 }}>
                  暂无课程，请在上方表单中添加
                </div>
              ) : (
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
                  <thead>
                    <tr style={{ borderBottom: '2px solid #e2e8f0' }}>
                      <th style={{ textAlign: 'left', padding: '8px 10px', color: '#64748b', fontWeight: 500 }}>标题</th>
                      <th style={{ textAlign: 'left', padding: '8px 10px', color: '#64748b', fontWeight: 500 }}>分类</th>
                      <th style={{ textAlign: 'left', padding: '8px 10px', color: '#64748b', fontWeight: 500 }}>日期</th>
                      <th style={{ textAlign: 'left', padding: '8px 10px', color: '#64748b', fontWeight: 500 }}>来源</th>
                      <th style={{ textAlign: 'right', padding: '8px 10px', color: '#64748b', fontWeight: 500 }}>操作</th>
                    </tr>
                  </thead>
                  <tbody>
                    {courses.map(c => (
                      <tr key={c.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                        <td style={{ padding: '8px 10px', color: '#1e293b', fontWeight: 500 }}>{c.title}</td>
                        <td style={{ padding: '8px 10px', color: '#475569' }}>{c.category}</td>
                        <td style={{ padding: '8px 10px', color: '#475569' }}>{c.date}</td>
                        <td style={{ padding: '8px 10px', color: '#475569' }}>{c.source}</td>
                        <td style={{ padding: '8px 10px', textAlign: 'right' }}>
                          <button onClick={() => startEditCourse(c)}
                            style={{ padding: '3px 8px', border: '1px solid #e2e8f0', borderRadius: 4, background: 'white', cursor: 'pointer', fontSize: 11, color: '#2563eb', marginRight: 4 }}
                          >编辑</button>
                          <button onClick={() => handleDeleteCourse(c.id, c.title)}
                            style={{ padding: '3px 8px', border: '1px solid #fecaca', borderRadius: 4, background: 'white', cursor: 'pointer', fontSize: 11, color: '#dc2626' }}
                          >删除</button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </>
        )}

        {/* ===== Tab 5: 系统设置 ===== */}
        {activeTab === 'settings' && (
          <>
            {/* LLM 配置 */}
            <div style={{ background: 'white', borderRadius: 12, border: '1px solid #e2e8f0', padding: '20px 24px', maxWidth: 640, marginBottom: 16 }}>
              <div style={{ fontSize: 15, fontWeight: 600, color: '#1e293b', marginBottom: 16 }}>大模型 API 配置</div>
              {llmCfg && (
                <div style={{ padding: '8px 12px', borderRadius: 8, marginBottom: 16, fontSize: 12, background: llmCfg.configured ? '#f0fdf4' : '#fef3c7', color: llmCfg.configured ? '#16a34a' : '#d97706', border: `1px solid ${llmCfg.configured ? '#bbf7d0' : '#fde68a'}` }}>
                  {llmCfg.configured ? `✅ 已配置 ${llmCfg.provider_label} · ${llmCfg.model}` : '⚠️ 未配置 API Key，系统处于降级模式（仅返回原始检索结果）'}
                </div>
              )}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <div>
                  <label style={{ fontSize: 13, fontWeight: 500, color: '#475569', display: 'block', marginBottom: 6 }}>服务商</label>
                  <select value={llmProvider} onChange={e => handleProviderChange(e.target.value)}
                    style={{ width: '100%', padding: '9px 12px', border: '1px solid #e2e8f0', borderRadius: 8, fontSize: 14, outline: 'none' }}
                  >
                    {llmCfg && Object.entries(llmCfg.providers).map(([key, info]) => (
                      <option key={key} value={key}>{info.label}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label style={{ fontSize: 13, fontWeight: 500, color: '#475569', display: 'block', marginBottom: 6 }}>API Key</label>
                  <input type="password" value={llmApiKey} onChange={e => setLLMApiKey(e.target.value)}
                    placeholder={llmCfg?.api_key_masked || '请输入 API Key'}
                    style={{ width: '100%', padding: '9px 12px', border: '1px solid #e2e8f0', borderRadius: 8, fontSize: 14, outline: 'none' }}
                  />
                </div>
                <div>
                  <label style={{ fontSize: 13, fontWeight: 500, color: '#475569', display: 'block', marginBottom: 6 }}>Base URL</label>
                  <input value={llmBaseUrl} onChange={e => setLLMBaseUrl(e.target.value)}
                    style={{ width: '100%', padding: '9px 12px', border: '1px solid #e2e8f0', borderRadius: 8, fontSize: 14, outline: 'none' }}
                  />
                </div>
                <div>
                  <label style={{ fontSize: 13, fontWeight: 500, color: '#475569', display: 'block', marginBottom: 6 }}>模型</label>
                  {llmCfg && llmCfg.providers[llmProvider]?.models.length > 0 ? (
                    <select value={llmModel} onChange={e => setLLMModel(e.target.value)}
                      style={{ width: '100%', padding: '9px 12px', border: '1px solid #e2e8f0', borderRadius: 8, fontSize: 14, outline: 'none' }}
                    >
                      {llmCfg.providers[llmProvider].models.map(m => <option key={m} value={m}>{m}</option>)}
                    </select>
                  ) : (
                    <input value={llmModel} onChange={e => setLLMModel(e.target.value)} placeholder="模型名称"
                      style={{ width: '100%', padding: '9px 12px', border: '1px solid #e2e8f0', borderRadius: 8, fontSize: 14, outline: 'none' }}
                    />
                  )}
                </div>
                <div style={{ display: 'flex', gap: 10, marginTop: 4 }}>
                  <button onClick={handleSaveLLM} disabled={llmSaving}
                    style={{ padding: '9px 22px', border: 'none', borderRadius: 8, cursor: llmSaving ? 'wait' : 'pointer', background: llmSaving ? '#94a3b8' : '#2563eb', color: 'white', fontSize: 14, fontWeight: 500 }}
                  >{llmSaving ? '保存中...' : '保存配置'}</button>
                  <button onClick={handleTestLLM} disabled={llmTesting}
                    style={{ padding: '9px 22px', border: '1px solid #e2e8f0', borderRadius: 8, cursor: llmTesting ? 'wait' : 'pointer', background: 'white', color: '#475569', fontSize: 14, fontWeight: 500 }}
                  >{llmTesting ? '测试中...' : '测试连接'}</button>
                </div>
                {llmTestResult && (
                  <div style={{ padding: '9px 12px', borderRadius: 8, fontSize: 13, background: llmTestResult.startsWith('✅') ? '#f0fdf4' : '#fef2f2', color: llmTestResult.startsWith('✅') ? '#16a34a' : '#dc2626', border: `1px solid ${llmTestResult.startsWith('✅') ? '#bbf7d0' : '#fecaca'}` }}>
                    {llmTestResult}
                  </div>
                )}
              </div>
            </div>

            {/* iframe URL 配置 */}
            <div style={{ background: 'white', borderRadius: 12, border: '1px solid #e2e8f0', padding: '20px 24px', maxWidth: 640, marginBottom: 16 }}>
              <div style={{ fontSize: 15, fontWeight: 600, color: '#1e293b', marginBottom: 16 }}>出海GEO 售前诊断 iframe URL 配置</div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <div>
                  <label style={{ fontSize: 13, fontWeight: 500, color: '#475569', display: 'block', marginBottom: 6 }}>AI可见度分析报告 (geoanalyze)</label>
                  <input value={iframeUrls.geoanalyze} onChange={e => setIframeUrls({ ...iframeUrls, geoanalyze: e.target.value })}
                    style={{ width: '100%', padding: '9px 12px', border: '1px solid #e2e8f0', borderRadius: 8, fontSize: 14, outline: 'none' }}
                  />
                </div>
                <div>
                  <label style={{ fontSize: 13, fontWeight: 500, color: '#475569', display: 'block', marginBottom: 6 }}>AI可见度免费诊断 (geotool)</label>
                  <input value={iframeUrls.geotool} onChange={e => setIframeUrls({ ...iframeUrls, geotool: e.target.value })}
                    style={{ width: '100%', padding: '9px 12px', border: '1px solid #e2e8f0', borderRadius: 8, fontSize: 14, outline: 'none' }}
                  />
                </div>
                <button onClick={handleSaveIframe} disabled={iframeSaving}
                  style={{ padding: '9px 22px', border: 'none', borderRadius: 8, cursor: iframeSaving ? 'wait' : 'pointer', background: iframeSaving ? '#94a3b8' : '#7c3aed', color: 'white', fontSize: 14, fontWeight: 500, alignSelf: 'flex-start' }}
                >{iframeSaving ? '保存中...' : '保存配置'}</button>
              </div>
            </div>

            {/* 系统状态 */}
            {status && (
              <div style={{ background: 'white', borderRadius: 12, border: '1px solid #e2e8f0', padding: '16px 20px', maxWidth: 640 }}>
                <div style={{ fontSize: 14, fontWeight: 600, color: '#1e293b', marginBottom: 12 }}>系统状态</div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))', gap: 10 }}>
                  <div style={{ background: '#f8fafc', borderRadius: 8, padding: 10 }}>
                    <div style={{ fontSize: 11, color: '#64748b' }}>向量数据库</div>
                    <div style={{ fontSize: 13, fontWeight: 600, color: status.vector_store.chroma_ready ? '#16a34a' : '#dc2626' }}>{status.vector_store.chroma_ready ? '已就绪' : '未连接'}</div>
                  </div>
                  <div style={{ background: '#f8fafc', borderRadius: 8, padding: 10 }}>
                    <div style={{ fontSize: 11, color: '#64748b' }}>Embedding 模型</div>
                    <div style={{ fontSize: 13, fontWeight: 600, color: status.vector_store.embedding_loaded ? '#16a34a' : '#ca8a04' }}>{status.vector_store.embedding_loaded ? '已加载' : '未加载'}</div>
                    <div style={{ fontSize: 11, color: '#94a3b8' }}>{status.vector_store.embedding_model?.split('\\').pop()}</div>
                  </div>
                  <div style={{ background: '#f8fafc', borderRadius: 8, padding: 10 }}>
                    <div style={{ fontSize: 11, color: '#64748b' }}>运行模式</div>
                    <div style={{ fontSize: 13, fontWeight: 600, color: '#1e293b' }}>{status.vector_store.model_type}</div>
                  </div>
                </div>
              </div>
            )}

            {/* 修改密码 */}
            <div style={{ background: 'white', borderRadius: 12, border: '1px solid #e2e8f0', padding: '20px 24px', maxWidth: 640, marginBottom: 16 }}>
              <div style={{ fontSize: 15, fontWeight: 600, color: '#1e293b', marginBottom: 16 }}>修改管理后台密码</div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <div>
                  <label style={{ fontSize: 13, fontWeight: 500, color: '#475569', display: 'block', marginBottom: 6 }}>原密码</label>
                  <input type="password" value={adminOldPwd} onChange={e => setAdminOldPwd(e.target.value)}
                    style={{ width: '100%', padding: '9px 12px', border: '1px solid #e2e8f0', borderRadius: 8, fontSize: 14, outline: 'none' }} />
                </div>
                <div>
                  <label style={{ fontSize: 13, fontWeight: 500, color: '#475569', display: 'block', marginBottom: 6 }}>新密码（至少6位）</label>
                  <input type="password" value={adminNewPwd} onChange={e => setAdminNewPwd(e.target.value)}
                    style={{ width: '100%', padding: '9px 12px', border: '1px solid #e2e8f0', borderRadius: 8, fontSize: 14, outline: 'none' }} />
                </div>
                <div>
                  <label style={{ fontSize: 13, fontWeight: 500, color: '#475569', display: 'block', marginBottom: 6 }}>确认新密码</label>
                  <input type="password" value={adminNewPwd2} onChange={e => setAdminNewPwd2(e.target.value)}
                    style={{ width: '100%', padding: '9px 12px', border: '1px solid #e2e8f0', borderRadius: 8, fontSize: 14, outline: 'none' }} />
                </div>
                <button onClick={handleChangeAdminPwd} disabled={adminPwdSaving}
                  style={{ padding: '9px 22px', border: 'none', borderRadius: 8, cursor: adminPwdSaving ? 'wait' : 'pointer', background: adminPwdSaving ? '#94a3b8' : '#2563eb', color: 'white', fontSize: 14, fontWeight: 500, alignSelf: 'flex-start' }}
                >{adminPwdSaving ? '修改中...' : '修改管理后台密码'}</button>
                {adminPwdMsg && (
                  <div style={{ padding: '9px 12px', borderRadius: 8, fontSize: 13, background: adminPwdMsg.ok ? '#f0fdf4' : '#fef2f2', color: adminPwdMsg.ok ? '#16a34a' : '#dc2626', border: `1px solid ${adminPwdMsg.ok ? '#bbf7d0' : '#fecaca'}` }}>
                    {adminPwdMsg.text}
                  </div>
                )}
              </div>
            </div>

            <div style={{ background: 'white', borderRadius: 12, border: '1px solid #e2e8f0', padding: '20px 24px', maxWidth: 640, marginBottom: 16 }}>
              <div style={{ fontSize: 15, fontWeight: 600, color: '#1e293b', marginBottom: 16 }}>修改知识库访问密码</div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <div>
                  <label style={{ fontSize: 13, fontWeight: 500, color: '#475569', display: 'block', marginBottom: 6 }}>原知识库密码</label>
                  <input type="password" value={kbOldPwd} onChange={e => setKbOldPwd(e.target.value)}
                    style={{ width: '100%', padding: '9px 12px', border: '1px solid #e2e8f0', borderRadius: 8, fontSize: 14, outline: 'none' }} />
                </div>
                <div>
                  <label style={{ fontSize: 13, fontWeight: 500, color: '#475569', display: 'block', marginBottom: 6 }}>新知识库密码（至少4位）</label>
                  <input type="password" value={kbNewPwd} onChange={e => setKbNewPwd(e.target.value)}
                    style={{ width: '100%', padding: '9px 12px', border: '1px solid #e2e8f0', borderRadius: 8, fontSize: 14, outline: 'none' }} />
                </div>
                <div>
                  <label style={{ fontSize: 13, fontWeight: 500, color: '#475569', display: 'block', marginBottom: 6 }}>确认新密码</label>
                  <input type="password" value={kbNewPwd2} onChange={e => setKbNewPwd2(e.target.value)}
                    style={{ width: '100%', padding: '9px 12px', border: '1px solid #e2e8f0', borderRadius: 8, fontSize: 14, outline: 'none' }} />
                </div>
                <button onClick={handleChangeKbPwd} disabled={kbPwdSaving}
                  style={{ padding: '9px 22px', border: 'none', borderRadius: 8, cursor: kbPwdSaving ? 'wait' : 'pointer', background: kbPwdSaving ? '#94a3b8' : '#7c3aed', color: 'white', fontSize: 14, fontWeight: 500, alignSelf: 'flex-start' }}
                >{kbPwdSaving ? '修改中...' : '修改知识库密码'}</button>
                {kbPwdMsg && (
                  <div style={{ padding: '9px 12px', borderRadius: 8, fontSize: 13, background: kbPwdMsg.ok ? '#f0fdf4' : '#fef2f2', color: kbPwdMsg.ok ? '#16a34a' : '#dc2626', border: `1px solid ${kbPwdMsg.ok ? '#bbf7d0' : '#fecaca'}` }}>
                    {kbPwdMsg.text}
                  </div>
                )}
              </div>
            </div>
          </>
        )}
      </div>

      {/* 文档预览/编辑弹窗 */}
      {previewDoc && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.4)', zIndex: 100, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24 }}
          onClick={e => { if (e.target === e.currentTarget) setPreviewDoc(null); }}
        >
          <div style={{ background: 'white', borderRadius: 16, maxWidth: '90vw', width: 1000, maxHeight: '85vh', display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
            <div style={{ padding: '16px 20px', borderBottom: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <div style={{ fontSize: 15, fontWeight: 700, color: '#1e293b' }}>{previewDoc.filename}</div>
                <div style={{ fontSize: 11, color: '#94a3b8' }}>{previewDoc.ext} · {previewDoc.type}</div>
              </div>
              <button onClick={() => setPreviewDoc(null)} style={{ border: 'none', background: 'transparent', cursor: 'pointer', fontSize: 20, color: '#94a3b8' }}>✕</button>
            </div>
            <div style={{ flex: 1, overflow: 'auto', padding: '16px 20px' }}>
              {previewLoading ? (
                <div style={{ textAlign: 'center', padding: '40px', color: '#94a3b8' }}>加载中...</div>
              ) : previewDoc.type === 'excel' && editSheets.length > 0 ? (
                <div>
                  {editSheets.length > 1 && (
                    <div style={{ display: 'flex', gap: 4, marginBottom: 12, borderBottom: '1px solid #e2e8f0' }}>
                      {editSheets.map((s, si) => (
                        <button key={si} onClick={() => setActiveSheetIdx(si)}
                          style={{ padding: '6px 14px', border: 'none', borderBottom: activeSheetIdx === si ? '2px solid #2563eb' : '2px solid transparent', background: 'transparent', cursor: 'pointer', fontSize: 13, color: activeSheetIdx === si ? '#2563eb' : '#64748b', fontWeight: activeSheetIdx === si ? 600 : 400 }}
                        >{s.name} ({s.row_count})</button>
                      ))}
                    </div>
                  )}
                  {(() => {
                    const sheet = editSheets[activeSheetIdx];
                    if (!sheet) return <div>无数据</div>;
                    const merged = sheet.merged_cells || [];
                    const mergeMap: Record<string, { rowspan: number; colspan: number }> = {};
                    const skipCells = new Set<string>();
                    if (Array.isArray(merged)) {
                      merged.forEach((mr: any) => {
                        if (typeof mr === 'string') return;
                        const rs = mr.min_row, re = mr.max_row, cs = mr.min_col, ce = mr.max_col;
                        mergeMap[`${rs}_${cs}`] = { rowspan: re - rs + 1, colspan: ce - cs + 1 };
                        for (let r = rs; r <= re; r++) {
                          for (let c = cs; c <= ce; c++) {
                            if (r !== rs || c !== cs) skipCells.add(`${r}_${c}`);
                          }
                        }
                      });
                    }
                    const cellInfo = sheet.cell_info || {};
                    const rows = sheet.rows || [];
                    const colWidths = sheet.col_widths || [];
                    return (
                      <div style={{ overflowX: 'auto' }}>
                        <table style={{ borderCollapse: 'collapse', fontSize: 12, border: '1px solid #e2e8f0', tableLayout: 'fixed' }}>
                          {colWidths.length > 0 && (
                            <colgroup>
                              {colWidths.map((w, i) => <col key={i} style={{ width: Math.max(w * 7 + 5, 40) }} />)}
                            </colgroup>
                          )}
                          <tbody>
                            {rows.map((row: string[], ri: number) => {
                              const excelRow = ri + 1;
                              return (
                                <tr key={ri} style={{ borderBottom: '1px solid #f1f5f9', background: ri === 0 ? '#f8fafc' : 'transparent' }}>
                                  <td style={{ padding: '4px 8px', border: '1px solid #f1f5f9', background: '#f1f5f9', fontSize: 10, color: '#94a3b8', textAlign: 'center', width: 32, minWidth: 32, position: 'sticky', left: 0, zIndex: 1 }}>{excelRow}</td>
                                  {row.map((cell: string, ci: number) => {
                                    const excelCol = ci + 1;
                                    const key = `${excelRow}_${excelCol}`;
                                    if (skipCells.has(key)) return null;
                                    const span = mergeMap[key];
                                    const info = cellInfo[key] || {};
                                    const cellStyle: React.CSSProperties = { padding: '6px 10px', border: '1px solid #f1f5f9' };
                                    if (info.bg_color && info.bg_color !== '00000000') cellStyle.background = `#${info.bg_color.slice(2)}`;
                                    if (info.font_color && info.font_color !== '00000000') cellStyle.color = `#${info.font_color.slice(2)}`;
                                    if (info.bold) cellStyle.fontWeight = 700;
                                    if (info.font_size) cellStyle.fontSize = info.font_size;
                                    const isHeader = ri === 0;
                                    if (isHeader) { cellStyle.background = cellStyle.background || '#f8fafc'; cellStyle.fontWeight = 700; }
                                    return (
                                      <td key={ci} style={cellStyle} rowSpan={span?.rowspan} colSpan={span?.colspan}>
                                        {previewDoc.editable ? (
                                          <input type="text" value={cell || ''} onChange={e => handleCellEdit(activeSheetIdx, ri, ci, e.target.value)}
                                            style={{ width: '100%', border: 'none', background: 'transparent', fontSize: 'inherit', color: 'inherit', fontWeight: 'inherit', outline: 'none', padding: 0 }}
                                          />
                                        ) : info.hyperlink ? (
                                          <a href={info.hyperlink} target="_blank" rel="noopener noreferrer" style={{ color: '#2563eb', textDecoration: 'underline' }}>{cell || '链接'}</a>
                                        ) : (cell || '—')}
                                      </td>
                                    );
                                  })}
                                  {previewDoc.editable && (
                                    <td style={{ padding: '4px 6px', border: '1px solid #f1f5f9', background: '#fafbfc', whiteSpace: 'nowrap', textAlign: 'center', position: 'sticky', right: 0, zIndex: 1 }}>
                                      <button title="在下方新增行" onClick={() => handleAddRow(activeSheetIdx, ri)} style={{ border: 'none', background: 'transparent', cursor: 'pointer', fontSize: 14, color: '#16a34a', padding: '0 3px' }}>＋</button>
                                      <button title="复制此行" onClick={() => handleDuplicateRow(activeSheetIdx, ri)} style={{ border: 'none', background: 'transparent', cursor: 'pointer', fontSize: 12, color: '#2563eb', padding: '0 3px' }}>⎘</button>
                                      <button title="删除此行" onClick={() => handleDeleteRow(activeSheetIdx, ri)} style={{ border: 'none', background: 'transparent', cursor: 'pointer', fontSize: 14, color: '#dc2626', padding: '0 3px' }}>✕</button>
                                    </td>
                                  )}
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                        {previewDoc.editable && (
                          <div style={{ marginTop: 8, display: 'flex', gap: 8 }}>
                            <button onClick={() => handleAddRow(activeSheetIdx, rows.length - 1)} style={{ padding: '6px 14px', border: '1px solid #bbf7d0', borderRadius: 6, background: '#f0fdf4', cursor: 'pointer', fontSize: 12, color: '#16a34a' }}>＋ 在末尾新增行</button>
                          </div>
                        )}
                      </div>
                    );
                  })()}
                </div>
              ) : previewDoc.type === 'pdf' ? (
                <div>
                  {previewDoc.pages.map((page, pi) => (
                    <div key={pi} style={{ background: '#f8fafc', borderRadius: 8, padding: 12, marginBottom: 12, border: '1px solid #f1f5f9' }}>
                      <div style={{ fontSize: 12, fontWeight: 600, color: '#475569', marginBottom: 6 }}>第 {page.page} 页</div>
                      {page.text && <pre style={{ fontSize: 12, color: '#64748b', whiteSpace: 'pre-wrap', lineHeight: 1.6, margin: 0 }}>{page.text}</pre>}
                      {page.tables && page.tables.map((table, ti) => (
                        <table key={ti} style={{ borderCollapse: 'collapse', fontSize: 11, marginTop: 8 }}>
                          <tbody>
                            {table.map((row, ri) => (
                              <tr key={ri}>{row.map((cell, ci) => <td key={ci} style={{ border: '1px solid #e2e8f0', padding: '4px 8px' }}>{cell}</td>)}</tr>
                            ))}
                          </tbody>
                        </table>
                      ))}
                    </div>
                  ))}
                </div>
              ) : previewDoc.type === 'docx' ? (
                <div>
                  {/* 可编辑段落 */}
                  {editDocxParas.map((p, pi) => {
                    const isHeading = p.style.includes('Heading');
                    return (
                      <div key={pi} style={{ marginBottom: 8 }}>
                        {previewDoc.editable ? (
                          <input
                            type="text"
                            value={p.text}
                            onChange={e => {
                              setEditDocxParas(prev => {
                                const next = [...prev];
                                next[pi] = { ...next[pi], text: e.target.value };
                                return next;
                              });
                              setHasEdits(true);
                            }}
                            style={{
                              width: '100%',
                              padding: '6px 10px',
                              border: '1px solid #e2e8f0',
                              borderRadius: 4,
                              fontSize: 13,
                              fontWeight: isHeading ? 700 : 400,
                              color: '#1e293b',
                              outline: 'none',
                            }}
                          />
                        ) : (
                          <div style={{ fontSize: 13, color: '#1e293b', fontWeight: isHeading ? 700 : 400 }}>{p.text}</div>
                        )}
                      </div>
                    );
                  })}
                  {/* 可编辑表格 */}
                  {editDocxTables.map((table, ti) => (
                    <table key={`t${ti}`} style={{ borderCollapse: 'collapse', fontSize: 12, marginTop: 12, width: '100%' }}>
                      <tbody>
                        {table.map((row, ri) => (
                          <tr key={ri}>
                            {row.map((cell, ci) => (
                              <td key={ci} style={{ border: '1px solid #e2e8f0', padding: 0 }}>
                                {previewDoc.editable ? (
                                  <input
                                    type="text"
                                    value={cell}
                                    onChange={e => {
                                      setEditDocxTables(prev => {
                                        const next = prev.map(t => t.map(r => [...r]));
                                        next[ti][ri][ci] = e.target.value;
                                        return next;
                                      });
                                      setHasEdits(true);
                                    }}
                                    style={{
                                      width: '100%',
                                      padding: '6px 10px',
                                      border: 'none',
                                      fontSize: 12,
                                      outline: 'none',
                                    }}
                                  />
                                ) : cell}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  ))}
                </div>
              ) : previewDoc.type === 'pptx' ? (
                <div>
                  {previewDoc.pages.map((page, pi) => (
                    <div key={pi} style={{ background: '#f8fafc', borderRadius: 8, padding: 12, marginBottom: 12, border: '1px solid #f1f5f9' }}>
                      <div style={{ fontSize: 12, fontWeight: 600, color: '#475569', marginBottom: 6 }}>幻灯片 {page.page}</div>
                      {page.texts && page.texts.map((t, ti) => {
                        if (typeof t === 'string') return <div key={ti} style={{ fontSize: 13, color: '#64748b', marginBottom: 4 }}>{t}</div>;
                        else if (Array.isArray(t)) return (
                          <table key={ti} style={{ borderCollapse: 'collapse', fontSize: 11, margin: '4px 0' }}>
                            <tbody>{t.map((r, ri) => <tr key={ri}>{r.map((c, ci) => <td key={ci} style={{ border: '1px solid #e2e8f0', padding: '4px 8px' }}>{c}</td>)}</tr>)}</tbody>
                          </table>
                        );
                        return null;
                      })}
                      {page.notes && <div style={{ fontSize: 11, color: '#f59e0b', marginTop: 4 }}>备注: {page.notes}</div>}
                    </div>
                  ))}
                </div>
              ) : (
                <textarea value={editContent} onChange={e => { setEditContent(e.target.value); setHasEdits(true); }}
                  style={{ width: '100%', minHeight: 400, padding: '12px', border: '1px solid #e2e8f0', borderRadius: 8, fontSize: 13, fontFamily: 'monospace', outline: 'none', resize: 'vertical' }}
                />
              )}
            </div>
            <div style={{ padding: '12px 20px', borderTop: '1px solid #e2e8f0', display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
              <span style={{ fontSize: 12, color: '#64748b' }}>归属模块：</span>
              <select value={editModule} onChange={e => setEditModule(e.target.value)}
                style={{ padding: '6px 12px', border: '1px solid #e2e8f0', borderRadius: 6, fontSize: 13, outline: 'none' }}
              >
                <optgroup label="国内GEO">{domesticModules.map(m => <option key={m.value} value={m.value}>{m.label}</option>)}</optgroup>
                <optgroup label="出海GEO">{overseasModules.map(m => <option key={m.value} value={m.value}>{m.label}</option>)}</optgroup>
                <optgroup label="销售培训"><option value="sales">销售话术</option></optgroup>
              </select>
              {modules.find(m => m.value === editModule)?.geo_scope === 'overseas' && (
                <span style={{ fontSize: 11, color: '#92400e', background: '#fef3c7', padding: '2px 6px', borderRadius: 3 }}>出海GEO不向量化</span>
              )}
              {!previewDoc.editable && <span style={{ fontSize: 11, color: '#94a3b8' }}>（此格式仅预览，不可编辑。可重新选择模块后重新向量化）</span>}
              <div style={{ flex: 1 }} />
              {hasEdits && (
                <>
                  <span style={{ fontSize: 11, color: '#16a34a' }}>✓ 内容已修改，保存后将自动重新向量化</span>
                  <button onClick={handleResetEdits} style={{ padding: '6px 14px', border: '1px solid #e2e8f0', borderRadius: 6, background: 'white', cursor: 'pointer', fontSize: 12, color: '#64748b' }}>撤销修改</button>
                </>
              )}
              <button onClick={handleRevectorize}
                title="删除旧向量 → 重新解析文件 → 添加新向量"
                style={{ padding: '8px 20px', border: 'none', borderRadius: 8, cursor: 'pointer', background: hasEdits ? '#dc2626' : '#2563eb', color: 'white', fontSize: 13, fontWeight: 500 }}
              >{hasEdits ? '💾 保存并重新向量化' : '🔄 重新向量化'}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
