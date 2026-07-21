import { useState, useEffect } from 'react';
import {
  uploadFile, getDocuments, deleteDocument, reindexAll, getSystemStatus, getAllStats,
  previewSearch, getModules, getDocumentContent, revectorizeDocument,
  getVectorsByModule, getOrphanedVectors, deleteOrphanedVectors,
  getLLMConfig, updateLLMConfig, testLLMConnection,
  type ModuleInfo, type DocInfo, type SystemStatus, type DocContent, type VectorChunk, type OrphanedVector, type LLMConfig
} from '../api';

const MODULE_COLORS: Record<string, string> = {
  industry_access: '#2563eb', pricing: '#16a34a', product: '#9333ea',
  service: '#ea580c', sales: '#0891b2', cases: '#ca8a04', marketing: '#dc2626',
};

export default function AdminPage({ onBack }: { onBack: () => void }) {
  const [modules, setModules] = useState<ModuleInfo[]>([]);
  const [documents, setDocuments] = useState<DocInfo[]>([]);
  const [stats, setStats] = useState<Record<string, any>>({});
  const [status, setStatus] = useState<SystemStatus | null>(null);
  const [uploadModule, setUploadModule] = useState('industry_access');
  const [uploading, setUploading] = useState(false);
  const [previewQuery, setPreviewQuery] = useState('');
  const [previewModule, setPreviewModule] = useState('industry_access');
  const [previewResults, setPreviewResults] = useState<any[]>([]);
  const [message, setMessage] = useState<{ type: string; text: string } | null>(null);
  const [activeTab, setActiveTab] = useState<'docs' | 'vectors' | 'llm'>('docs');

  // 文档预览/编辑
  const [previewDoc, setPreviewDoc] = useState<DocContent | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [editContent, setEditContent] = useState('');
  const [editModule, setEditModule] = useState('industry_access');
  const [editSheets, setEditSheets] = useState<any[]>([]);
  const [activeSheetIdx, setActiveSheetIdx] = useState(0);
  const [hasEdits, setHasEdits] = useState(false);

  // 向量管理
  const [vectorModule, setVectorModule] = useState('industry_access');
  const [vectorChunks, setVectorChunks] = useState<VectorChunk[]>([]);
  const [vectorTotal, setVectorTotal] = useState(0);
  const [vectorLoading, setVectorLoading] = useState(false);
  const [orphaned, setOrphaned] = useState<OrphanedVector[]>([]);
  const [orphanedLoading, setOrphanedLoading] = useState(false);

  async function loadData() {
    try {
      const [mods, docs, sts, sysSts] = await Promise.all([getModules(), getDocuments(), getAllStats(), getSystemStatus()]);
      setModules(mods);
      setDocuments(docs);
      setStats(sts);
      setStatus(sysSts);
    } catch (e: any) {
      setMessage({ type: 'error', text: `加载失败: ${e?.message}` });
    }
  }

  useEffect(() => { loadData(); }, []);

  async function handleUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setMessage(null);
    try {
      const result = await uploadFile(file, uploadModule);
      setMessage({ type: 'success', text: `上传成功：${file.name} → ${result.chunks}个分块，已向量化${result.vectorized}条` });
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
      const vecDel = result?.vectors_deleted ?? 0;
      setMessage({ type: 'success', text: `已删除: ${filename}（同步清除 ${vecDel} 条向量）` });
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

  async function handlePreview() {
    if (!previewQuery.trim()) return;
    try {
      const results = await previewSearch(previewQuery, previewModule);
      setPreviewResults(results);
    } catch (e: any) {
      setMessage({ type: 'error', text: `检索失败: ${e?.message}` });
    }
  }

  // 文档预览
  async function handleDocPreview(docId: string, filename: string) {
    setPreviewLoading(true);
    setEditModule(_guessModuleFromFilename(filename));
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
      // Excel: 深拷贝 sheets 用于编辑
      if (content.sheets && content.sheets.length > 0) {
        setEditSheets(content.sheets.map((s: any) => ({ ...s, rows: s.rows.map((r: any) => [...r]) })));
      } else {
        setEditSheets([]);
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

  // 在指定行后新增一行（空白行，列数与当前行一致）
  function handleAddRow(sheetIdx: number, afterRowIdx: number) {
    setEditSheets(prev => {
      const next = [...prev];
      const sheet = { ...next[sheetIdx] };
      const rows = sheet.rows.map(r => [...r]);
      const colCount = rows[afterRowIdx] ? rows[afterRowIdx].length : (sheet.col_count || 1);
      const newRow = new Array(colCount).fill('');
      rows.splice(afterRowIdx + 1, 0, newRow);
      sheet.rows = rows;
      sheet.row_count = rows.length;
      next[sheetIdx] = sheet;
      return next;
    });
    setHasEdits(true);
  }

  // 删除指定行
  function handleDeleteRow(sheetIdx: number, rowIdx: number) {
    setEditSheets(prev => {
      const next = [...prev];
      const sheet = { ...next[sheetIdx] };
      const rows = sheet.rows.map(r => [...r]);
      if (rows.length <= 1) {
        // 至少保留一行（避免空表）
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

  // 复制指定行到下方
  function handleDuplicateRow(sheetIdx: number, rowIdx: number) {
    setEditSheets(prev => {
      const next = [...prev];
      const sheet = { ...next[sheetIdx] };
      const rows = sheet.rows.map(r => [...r]);
      const dup = [...(rows[rowIdx] || [])];
      rows.splice(rowIdx + 1, 0, dup);
      sheet.rows = rows;
      sheet.row_count = rows.length;
      next[sheetIdx] = sheet;
      return next;
    });
    setHasEdits(true);
  }

  // 恢复原始数据（撤销所有编辑）
  function handleResetEdits() {
    if (!previewDoc) return;
    if (previewDoc.sheets && previewDoc.sheets.length > 0) {
      setEditSheets(previewDoc.sheets.map((s: any) => ({ ...s, rows: s.rows.map((r: any) => [...r]) })));
    }
    if (previewDoc.text) setEditContent(previewDoc.text);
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
      } else {
        // 非可编辑文件，只重新向量化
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

  // 向量管理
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

  // LLM 配置
  const [llmCfg, setLLMCfg] = useState<LLMConfig | null>(null);
  const [llmProvider, setLLMProvider] = useState('qwen');
  const [llmApiKey, setLLMApiKey] = useState('');
  const [llmBaseUrl, setLLMBaseUrl] = useState('');
  const [llmModel, setLLMModel] = useState('');
  const [llmSaving, setLLMSaving] = useState(false);
  const [llmTesting, setLLMTesting] = useState(false);
  const [llmTestResult, setLLMTestResult] = useState<string | null>(null);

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

  function _guessModuleFromFilename(filename: string): string {
    const name = filename.toLowerCase();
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
      if (name.includes(key)) return mapping[key];
    }
    return 'industry_access';
  }

  return (
    <div style={{ height: '100vh', overflow: 'auto', background: '#f8fafc', fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif' }}>
      {/* Header */}
      <div style={{ background: 'white', borderBottom: '1px solid #e2e8f0', padding: '12px 24px', display: 'flex', alignItems: 'center', gap: 12, position: 'sticky', top: 0, zIndex: 10 }}>
        <button onClick={onBack} style={{ border: '1px solid #e2e8f0', borderRadius: 8, padding: '6px 14px', background: 'white', cursor: 'pointer', fontSize: 13, color: '#4b5563' }}>← 返回</button>
        <span style={{ fontSize: 16, fontWeight: 700, color: '#1e293b' }}>管理后台</span>
        <div style={{ display: 'flex', gap: 4, marginLeft: 16 }}>
          <button onClick={() => setActiveTab('docs')} style={{ padding: '4px 12px', border: activeTab === 'docs' ? '1px solid #2563eb' : '1px solid #e2e8f0', borderRadius: 6, background: activeTab === 'docs' ? '#eff6ff' : 'white', cursor: 'pointer', fontSize: 12, color: activeTab === 'docs' ? '#2563eb' : '#64748b' }}>文档管理</button>
          <button onClick={() => { setActiveTab('vectors'); loadVectors(vectorModule); loadOrphaned(); }} style={{ padding: '4px 12px', border: activeTab === 'vectors' ? '1px solid #2563eb' : '1px solid #e2e8f0', borderRadius: 6, background: activeTab === 'vectors' ? '#eff6ff' : 'white', cursor: 'pointer', fontSize: 12, color: activeTab === 'vectors' ? '#2563eb' : '#64748b' }}>向量管理</button>
          <button onClick={() => { setActiveTab('llm'); loadLLM(); }} style={{ padding: '4px 12px', border: activeTab === 'llm' ? '1px solid #2563eb' : '1px solid #e2e8f0', borderRadius: 6, background: activeTab === 'llm' ? '#eff6ff' : 'white', cursor: 'pointer', fontSize: 12, color: activeTab === 'llm' ? '#2563eb' : '#64748b' }}>LLM配置</button>
        </div>
      </div>

      <div style={{ maxWidth: 1200, margin: '0 auto', padding: '20px 24px' }}>
        {/* Message */}
        {message && (
          <div style={{ padding: '10px 16px', borderRadius: 8, marginBottom: 16, fontSize: 14, background: message.type === 'success' ? '#f0fdf4' : '#fef2f2', color: message.type === 'success' ? '#16a34a' : '#dc2626', border: `1px solid ${message.type === 'success' ? '#bbf7d0' : '#fecaca'}` }}>{message.text}</div>
        )}

        {/* System Status */}
        {status && (
          <div style={{ background: 'white', borderRadius: 12, border: '1px solid #e2e8f0', padding: '16px 20px', marginBottom: 16 }}>
            <div style={{ fontSize: 14, fontWeight: 600, color: '#1e293b', marginBottom: 12 }}>系统状态</div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))', gap: 12 }}>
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
                <div style={{ fontSize: 11, color: '#64748b' }}>LLM 模型</div>
                <div style={{ fontSize: 13, fontWeight: 600, color: status.rag_engine.configured ? (status.rag_engine.degraded ? '#dc2626' : '#16a34a') : '#ca8a04' }}>
                  {status.rag_engine.configured
                    ? (status.rag_engine.degraded ? '降级中（规则引擎）' : '已配置')
                    : '未配置（降级模式）'}
                </div>
                <div style={{ fontSize: 11, color: '#94a3b8' }}>
                  {status.rag_engine.configured
                    ? `${status.rag_engine.provider_label} · ${status.rag_engine.model}`
                    : '请在下方配置 API Key'}
                </div>
                {status.rag_engine.degraded && (
                  <div style={{ marginTop: 4, fontSize: 11, color: '#dc2626' }}>
                    连续失败 {status.rag_engine.consecutive_failures} 次，{Math.ceil((status.rag_engine.cooldown_remaining || 0) / 60)} 分钟后自动重试
                  </div>
                )}
              </div>
              <div style={{ background: '#f8fafc', borderRadius: 8, padding: 10 }}>
                <div style={{ fontSize: 11, color: '#64748b' }}>运行模式</div>
                <div style={{ fontSize: 13, fontWeight: 600, color: '#1e293b' }}>{status.vector_store.mode}</div>
              </div>
            </div>
          </div>
        )}

        {/* Module Stats */}
        <div style={{ background: 'white', borderRadius: 12, border: '1px solid #e2e8f0', padding: '16px 20px', marginBottom: 16 }}>
          <div style={{ fontSize: 14, fontWeight: 600, color: '#1e293b', marginBottom: 12 }}>模块统计</div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(140px, 1fr))', gap: 8 }}>
            {modules.map(m => {
              const st = stats[m.value] || { count: 0 };
              return (
                <div key={m.value} style={{ background: '#f8fafc', borderRadius: 8, padding: 10, border: `2px solid ${MODULE_COLORS[m.value] || '#94a3b8'}22` }}>
                  <div style={{ fontSize: 11, color: '#64748b' }}>{m.label}</div>
                  <div style={{ fontSize: 20, fontWeight: 700, color: MODULE_COLORS[m.value] || '#1e293b' }}>{st.count}</div>
                  <div style={{ fontSize: 10, color: '#94a3b8' }}>个分块</div>
                </div>
              );
            })}
          </div>
        </div>

        {activeTab === 'docs' ? (
          <>
            {/* Upload */}
            <div style={{ background: 'white', borderRadius: 12, border: '1px solid #e2e8f0', padding: '16px 20px', marginBottom: 16 }}>
              <div style={{ fontSize: 14, fontWeight: 600, color: '#1e293b', marginBottom: 12 }}>上传文件</div>
              <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
                <select value={uploadModule} onChange={(e) => setUploadModule(e.target.value)} style={{ padding: '8px 12px', border: '1px solid #e2e8f0', borderRadius: 8, fontSize: 14, outline: 'none' }}>
                  {modules.map(m => <option key={m.value} value={m.value}>{m.label}</option>)}
                </select>
                <label style={{ padding: '8px 20px', border: 'none', borderRadius: 8, cursor: uploading ? 'wait' : 'pointer', background: uploading ? '#94a3b8' : '#2563eb', color: 'white', fontSize: 14, fontWeight: 500 }}>
                  {uploading ? '上传中...' : '选择文件'}
                  <input type="file" onChange={handleUpload} style={{ display: 'none' }} accept=".pdf,.xlsx,.xls,.docx,.pptx,.txt,.md,.csv,.png,.jpg,.jpeg" />
                </label>
                <span style={{ fontSize: 12, color: '#94a3b8' }}>支持 PDF / Excel / Word / PPT / 图片 / TXT</span>
              </div>
            </div>

            {/* Documents List */}
            <div style={{ background: 'white', borderRadius: 12, border: '1px solid #e2e8f0', padding: '16px 20px', marginBottom: 16 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                <div style={{ fontSize: 14, fontWeight: 600, color: '#1e293b' }}>已上传文档 ({documents.length})</div>
                <button onClick={handleReindex} disabled={uploading} style={{ padding: '6px 14px', border: '1px solid #e2e8f0', borderRadius: 8, background: 'white', cursor: 'pointer', fontSize: 12, color: '#dc2626' }}>重建全部索引</button>
              </div>
              {documents.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '24px', color: '#94a3b8', fontSize: 14 }}>暂无上传文件</div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  {documents.map((doc) => (
                    <div key={doc.doc_id} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '8px 12px', background: '#f8fafc', borderRadius: 6, border: '1px solid #f1f5f9' }}>
                      <span style={{ fontSize: 20 }}>📄</span>
                      <div style={{ flex: 1 }}>
                        <div style={{ fontSize: 13, fontWeight: 500, color: '#1e293b' }}>{doc.filename}</div>
                        <div style={{ fontSize: 11, color: '#94a3b8' }}>{(doc.size / 1024).toFixed(1)} KB · ID: {doc.doc_id}</div>
                      </div>
                      <button onClick={() => handleDocPreview(doc.doc_id, doc.filename)} style={{ padding: '4px 10px', border: '1px solid #bfdbfe', borderRadius: 6, background: 'white', cursor: 'pointer', fontSize: 12, color: '#2563eb' }}>预览/编辑</button>
                      <button onClick={() => handleDelete(doc.doc_id, doc.filename)} style={{ padding: '4px 10px', border: '1px solid #fecaca', borderRadius: 6, background: 'white', cursor: 'pointer', fontSize: 12, color: '#dc2626' }}>删除</button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Preview Search */}
            <div style={{ background: 'white', borderRadius: 12, border: '1px solid #e2e8f0', padding: '16px 20px', marginBottom: 16 }}>
              <div style={{ fontSize: 14, fontWeight: 600, color: '#1e293b', marginBottom: 12 }}>检索预览测试</div>
              <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
                <select value={previewModule} onChange={(e) => setPreviewModule(e.target.value)} style={{ padding: '8px 12px', border: '1px solid #e2e8f0', borderRadius: 8, fontSize: 14, outline: 'none' }}>
                  {modules.map(m => <option key={m.value} value={m.value}>{m.label}</option>)}
                </select>
                <input type="text" value={previewQuery} onChange={(e) => setPreviewQuery(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') handlePreview(); }} placeholder="输入测试查询..." style={{ flex: 1, padding: '8px 14px', border: '1px solid #e2e8f0', borderRadius: 8, fontSize: 14, outline: 'none' }} />
                <button onClick={handlePreview} style={{ padding: '8px 20px', border: 'none', borderRadius: 8, cursor: 'pointer', background: '#2563eb', color: 'white', fontSize: 14, fontWeight: 500 }}>检索</button>
              </div>
              {previewResults.length > 0 && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {previewResults.map((r, i) => (
                    <div key={i} style={{ background: '#f8fafc', borderRadius: 6, padding: 10, border: '1px solid #f1f5f9' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
                        <span style={{ fontSize: 12, fontWeight: 500, color: '#1e293b' }}>{r.source_file} {r.source_location}</span>
                        <span style={{ fontSize: 11, color: '#2563eb' }}>相似度 {(r.score * 100).toFixed(0)}%</span>
                      </div>
                      <div style={{ fontSize: 12, color: '#64748b', lineHeight: 1.6 }}>{r.text}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </>
        ) : activeTab === 'vectors' ? (
          <>
            {/* Vector Management */}
            <div style={{ background: 'white', borderRadius: 12, border: '1px solid #e2e8f0', padding: '16px 20px', marginBottom: 16 }}>
              <div style={{ fontSize: 14, fontWeight: 600, color: '#1e293b', marginBottom: 12 }}>向量分块列表</div>
              <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
                <select value={vectorModule} onChange={(e) => { setVectorModule(e.target.value); loadVectors(e.target.value); }} style={{ padding: '8px 12px', border: '1px solid #e2e8f0', borderRadius: 8, fontSize: 14, outline: 'none' }}>
                  {modules.map(m => <option key={m.value} value={m.value}>{m.label}</option>)}
                </select>
                <button onClick={() => loadVectors(vectorModule)} disabled={vectorLoading} style={{ padding: '8px 16px', border: '1px solid #e2e8f0', borderRadius: 8, background: 'white', cursor: 'pointer', fontSize: 13, color: '#4b5563' }}>
                  {vectorLoading ? '加载中...' : '刷新'}
                </button>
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

            {/* Orphaned Vectors */}
            <div style={{ background: 'white', borderRadius: 12, border: '1px solid #e2e8f0', padding: '16px 20px', marginBottom: 16 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                <div style={{ fontSize: 14, fontWeight: 600, color: '#1e293b' }}>孤立向量 <span style={{ fontSize: 12, color: '#94a3b8', fontWeight: 400 }}>（文件已删除但向量残留）</span></div>
                <button onClick={() => loadOrphaned()} disabled={orphanedLoading} style={{ padding: '4px 10px', border: '1px solid #e2e8f0', borderRadius: 6, background: 'white', cursor: 'pointer', fontSize: 12, color: '#4b5563' }}>{orphanedLoading ? '...' : '检测'}</button>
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
                  <button onClick={handleDeleteOrphaned} style={{ padding: '8px 16px', border: 'none', borderRadius: 8, cursor: 'pointer', background: '#dc2626', color: 'white', fontSize: 13, fontWeight: 500 }}>
                    清理全部孤立向量 ({orphaned.length})
                  </button>
                </>
              ) : (
                <div style={{ textAlign: 'center', padding: '24px', color: '#94a3b8', fontSize: 14 }}>{orphanedLoading ? '检测中...' : '无孤立向量'}</div>
              )}
            </div>
          </>
        ) : activeTab === 'llm' ? (
          <>
            {/* LLM 配置 */}
            <div style={{ background: 'white', borderRadius: 12, border: '1px solid #e2e8f0', padding: '24px', maxWidth: 640 }}>
              <div style={{ fontSize: 16, fontWeight: 700, color: '#1e293b', marginBottom: 16 }}>大模型 API 配置</div>
              {llmCfg && (
                <div style={{ padding: '8px 12px', borderRadius: 8, marginBottom: 16, fontSize: 12, background: llmCfg.configured ? '#f0fdf4' : '#fef3c7', color: llmCfg.configured ? '#16a34a' : '#d97706', border: `1px solid ${llmCfg.configured ? '#bbf7d0' : '#fde68a'}` }}>
                  {llmCfg.configured ? `✅ 已配置 ${llmCfg.provider_label} · ${llmCfg.model}` : '⚠️ 未配置 API Key，系统处于降级模式（仅返回原始检索结果）'}
                </div>
              )}
              <div style={{ padding: '8px 12px', borderRadius: 8, marginBottom: 16, fontSize: 11, background: '#eff6ff', color: '#1e40af', border: '1px solid #bfdbfe' }}>
                🛡️ <b>降级保障</b>：LLM 连续失败 3 次或检测到配额耗尽（429/余额不足）时，自动切换纯代码规则引擎，向量检索与排版不受影响，5 分钟后自动重试。
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                <div>
                  <label style={{ fontSize: 13, fontWeight: 500, color: '#475569', display: 'block', marginBottom: 6 }}>服务商</label>
                  <select value={llmProvider} onChange={(e) => handleProviderChange(e.target.value)} style={{ width: '100%', padding: '10px 12px', border: '1px solid #e2e8f0', borderRadius: 8, fontSize: 14, outline: 'none' }}>
                    {llmCfg && Object.entries(llmCfg.providers).map(([key, info]) => (
                      <option key={key} value={key}>{info.label}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label style={{ fontSize: 13, fontWeight: 500, color: '#475569', display: 'block', marginBottom: 6 }}>API Key</label>
                  <input type="password" value={llmApiKey} onChange={(e) => setLLMApiKey(e.target.value)} placeholder={llmCfg?.api_key_masked || '请输入 API Key'} style={{ width: '100%', padding: '10px 12px', border: '1px solid #e2e8f0', borderRadius: 8, fontSize: 14, outline: 'none' }} />
                </div>
                <div>
                  <label style={{ fontSize: 13, fontWeight: 500, color: '#475569', display: 'block', marginBottom: 6 }}>Base URL</label>
                  <input value={llmBaseUrl} onChange={(e) => setLLMBaseUrl(e.target.value)} style={{ width: '100%', padding: '10px 12px', border: '1px solid #e2e8f0', borderRadius: 8, fontSize: 14, outline: 'none' }} />
                </div>
                <div>
                  <label style={{ fontSize: 13, fontWeight: 500, color: '#475569', display: 'block', marginBottom: 6 }}>模型</label>
                  {llmCfg && llmCfg.providers[llmProvider]?.models.length > 0 ? (
                    <select value={llmModel} onChange={(e) => setLLMModel(e.target.value)} style={{ width: '100%', padding: '10px 12px', border: '1px solid #e2e8f0', borderRadius: 8, fontSize: 14, outline: 'none' }}>
                      {llmCfg.providers[llmProvider].models.map(m => <option key={m} value={m}>{m}</option>)}
                    </select>
                  ) : (
                    <input value={llmModel} onChange={(e) => setLLMModel(e.target.value)} placeholder="模型名称" style={{ width: '100%', padding: '10px 12px', border: '1px solid #e2e8f0', borderRadius: 8, fontSize: 14, outline: 'none' }} />
                  )}
                </div>
                <div style={{ display: 'flex', gap: 12, marginTop: 8 }}>
                  <button onClick={handleSaveLLM} disabled={llmSaving} style={{ padding: '10px 24px', border: 'none', borderRadius: 8, cursor: llmSaving ? 'wait' : 'pointer', background: llmSaving ? '#94a3b8' : '#2563eb', color: 'white', fontSize: 14, fontWeight: 500 }}>
                    {llmSaving ? '保存中...' : '保存配置'}
                  </button>
                  <button onClick={handleTestLLM} disabled={llmTesting} style={{ padding: '10px 24px', border: '1px solid #e2e8f0', borderRadius: 8, cursor: llmTesting ? 'wait' : 'pointer', background: 'white', color: '#475569', fontSize: 14, fontWeight: 500 }}>
                    {llmTesting ? '测试中...' : '测试连接'}
                  </button>
                </div>
                {llmTestResult && (
                  <div style={{ padding: '10px 12px', borderRadius: 8, fontSize: 13, background: llmTestResult.startsWith('✅') ? '#f0fdf4' : '#fef2f2', color: llmTestResult.startsWith('✅') ? '#16a34a' : '#dc2626', border: `1px solid ${llmTestResult.startsWith('✅') ? '#bbf7d0' : '#fecaca'}` }}>
                    {llmTestResult}
                  </div>
                )}
              </div>
            </div>
          </>
        ) : null}

        {/* Config hint */}
        <div style={{ background: '#eff6ff', borderRadius: 12, border: '1px solid #bfdbfe', padding: '16px 20px', marginBottom: 16 }}>
          <div style={{ fontSize: 14, fontWeight: 600, color: '#1e40af', marginBottom: 8 }}>LLM 配置说明</div>
          <div style={{ fontSize: 12, color: '#1e40af', lineHeight: 1.8 }}>
            <div>向量模型（本地）：BAAI/bge-large-zh-v1.5 ✅ 已加载</div>
            <div>大模型：通过 API 调用，无需下载本地模型。在「LLM配置」页面选择服务商并填入 API Key 即可。</div>
            <div style={{ marginTop: 8, color: '#64748b' }}>未配置 API Key 时系统自动降级为原始检索模式，向量检索功能正常，仅缺少 AI 生成回答。</div>
          </div>
        </div>
      </div>

      {/* 文档预览/编辑 弹窗 */}
      {previewDoc && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.4)', zIndex: 100, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24 }}
          onClick={(e) => { if (e.target === e.currentTarget) setPreviewDoc(null); }}>
          <div style={{ background: 'white', borderRadius: 16, maxWidth: '90vw', width: 1000, maxHeight: '85vh', display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
            {/* Header */}
            <div style={{ padding: '16px 20px', borderBottom: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <div style={{ fontSize: 15, fontWeight: 700, color: '#1e293b' }}>{previewDoc.filename}</div>
                <div style={{ fontSize: 11, color: '#94a3b8' }}>{previewDoc.ext} · {previewDoc.type}</div>
              </div>
              <button onClick={() => setPreviewDoc(null)} style={{ border: 'none', background: 'transparent', cursor: 'pointer', fontSize: 20, color: '#94a3b8' }}>✕</button>
            </div>

            {/* Content */}
            <div style={{ flex: 1, overflow: 'auto', padding: '16px 20px' }}>
              {previewLoading ? (
                <div style={{ textAlign: 'center', padding: '40px', color: '#94a3b8' }}>加载中...</div>
              ) : previewDoc.type === 'excel' && editSheets.length > 0 ? (
                <div>
                  {/* Sheet 切换 */}
                  {editSheets.length > 1 && (
                    <div style={{ display: 'flex', gap: 4, marginBottom: 12, borderBottom: '1px solid #e2e8f0' }}>
                      {editSheets.map((s, si) => (
                        <button key={si} onClick={() => setActiveSheetIdx(si)}
                          style={{ padding: '6px 14px', border: 'none', borderBottom: activeSheetIdx === si ? '2px solid #2563eb' : '2px solid transparent', background: 'transparent', cursor: 'pointer', fontSize: 13, color: activeSheetIdx === si ? '#2563eb' : '#64748b', fontWeight: activeSheetIdx === si ? 600 : 400 }}>
                          {s.name} ({s.row_count})
                        </button>
                      ))}
                    </div>
                  )}
                  {(() => {
                    const sheet = editSheets[activeSheetIdx];
                    if (!sheet) return <div>无数据</div>;
                    const merged = sheet.merged_cells || [];
                    // 构建合并单元格查找表: "row_col" -> span info
                    const mergeMap: Record<string, { rowspan: number; colspan: number }> = {};
                    const skipCells = new Set<string>();
                    if (Array.isArray(merged)) {
                      merged.forEach((mr: any) => {
                        if (typeof mr === 'string') return; // 旧格式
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
                    const colCount = sheet.col_count || (rows[0] ? rows[0].length : 0);
                    // 行号从1开始（与Excel一致），但 rows 数组从0开始
                    return (
                      <div style={{ overflowX: 'auto' }}>
                        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12, border: '1px solid #e2e8f0' }}>
                          <tbody>
                            {rows.map((row: string[], ri: number) => {
                              const excelRow = ri + 1;
                              return (
                                <tr key={ri} style={{ borderBottom: '1px solid #f1f5f9', background: ri === 0 ? '#f8fafc' : 'transparent' }}>
                                  {/* 行号列 */}
                                  <td style={{ padding: '4px 8px', border: '1px solid #f1f5f9', background: '#f1f5f9', fontSize: 10, color: '#94a3b8', textAlign: 'center', width: 32, minWidth: 32, position: 'sticky', left: 0, zIndex: 1 }}>{excelRow}</td>
                                  {row.map((cell: string, ci: number) => {
                                    const excelCol = ci + 1;
                                    const key = `${excelRow}_${excelCol}`;
                                    if (skipCells.has(key)) return null;
                                    const span = mergeMap[key];
                                    const info = cellInfo[key] || {};
                                    const cellStyle: React.CSSProperties = { padding: '6px 10px', border: '1px solid #f1f5f9' };
                                    if (info.bg_color && info.bg_color !== '00000000') {
                                      cellStyle.background = `#${info.bg_color.slice(2)}`;
                                    }
                                    if (info.font_color && info.font_color !== '00000000') {
                                      cellStyle.color = `#${info.font_color.slice(2)}`;
                                    }
                                    if (info.bold) cellStyle.fontWeight = 700;
                                    if (info.font_size) cellStyle.fontSize = info.font_size;
                                    const isHeader = ri === 0;
                                    if (isHeader) { cellStyle.background = cellStyle.background || '#f8fafc'; cellStyle.fontWeight = 700; }
                                    return (
                                      <td key={ci} style={cellStyle} rowSpan={span?.rowspan} colSpan={span?.colspan}>
                                        {previewDoc.editable ? (
                                          <input
                                            type="text"
                                            value={cell || ''}
                                            onChange={(e) => handleCellEdit(activeSheetIdx, ri, ci, e.target.value)}
                                            style={{ width: '100%', border: 'none', background: 'transparent', fontSize: 'inherit', color: 'inherit', fontWeight: 'inherit', outline: 'none', padding: 0 }}
                                          />
                                        ) : info.hyperlink ? (
                                          <a href={info.hyperlink} target="_blank" rel="noopener noreferrer" style={{ color: '#2563eb', textDecoration: 'underline' }}>{cell || '链接'}</a>
                                        ) : (
                                          cell || '—'
                                        )}
                                      </td>
                                    );
                                  })}
                                  {/* 行操作列 */}
                                  {previewDoc.editable && (
                                    <td style={{ padding: '4px 6px', border: '1px solid #f1f5f9', background: '#fafbfc', whiteSpace: 'nowrap', textAlign: 'center', position: 'sticky', right: 0, zIndex: 1 }}>
                                      <button title="在下方新增行" onClick={() => handleAddRow(activeSheetIdx, ri)} style={{ border: 'none', background: 'transparent', cursor: 'pointer', fontSize: 14, color: '#16a34a', padding: '0 3px' }}>＋</button>
                                      <button title="复制此行到下方" onClick={() => handleDuplicateRow(activeSheetIdx, ri)} style={{ border: 'none', background: 'transparent', cursor: 'pointer', fontSize: 12, color: '#2563eb', padding: '0 3px' }}>⎘</button>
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
                            <span style={{ fontSize: 11, color: '#94a3b8', alignSelf: 'center' }}>提示：每行右侧有 ＋新增 / ⎘复制 / ✕删除 按钮</span>
                          </div>
                        )}
                        {sheet.has_images && (
                          <div style={{ marginTop: 8, padding: 8, background: '#fffbeb', borderRadius: 6, fontSize: 12, color: '#92400e' }}>
                            此工作表包含 {sheet.images?.length || 0} 张内嵌图片，图片数据需单独接口获取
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
                      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
                        <span style={{ fontSize: 12, fontWeight: 600, color: '#475569' }}>第 {page.page} 页</span>
                        {page.image_count && page.image_count > 0 && <span style={{ fontSize: 11, color: '#ca8a04' }}>含 {page.image_count} 张图片</span>}
                      </div>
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
                  {previewDoc.pages[0]?.paragraphs?.map((p, pi) => (
                    <div key={pi} style={{ fontSize: 13, color: '#1e293b', marginBottom: 8, fontWeight: p.style.includes('Heading') ? 700 : 400 }}>{p.text}</div>
                  ))}
                  {previewDoc.pages[0]?.tables?.map((table, ti) => (
                    <table key={ti} style={{ borderCollapse: 'collapse', fontSize: 12, marginTop: 12 }}>
                      <tbody>
                        {table.map((row, ri) => (
                          <tr key={ri}>{row.map((cell, ci) => <td key={ci} style={{ border: '1px solid #e2e8f0', padding: '6px 10px' }}>{cell}</td>)}</tr>
                        ))}
                      </tbody>
                    </table>
                  ))}
                  {previewDoc.pages[0]?.images && previewDoc.pages[0].images.length > 0 && (
                    <div style={{ marginTop: 12, padding: 8, background: '#fffbeb', borderRadius: 6, fontSize: 12, color: '#92400e' }}>文档包含 {previewDoc.pages[0].images.length} 张内嵌图片</div>
                  )}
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
                        else if (t && typeof t === 'object' && t.type === 'image') return <div key={ti} style={{ fontSize: 12, color: '#ca8a04' }}>[图片: {t.name}]</div>;
                        return null;
                      })}
                      {page.notes && <div style={{ fontSize: 11, color: '#f59e0b', marginTop: 4 }}>备注: {page.notes}</div>}
                    </div>
                  ))}
                </div>
              ) : (
                <textarea value={editContent} onChange={(e) => { setEditContent(e.target.value); setHasEdits(true); }} style={{ width: '100%', minHeight: 400, padding: '12px', border: '1px solid #e2e8f0', borderRadius: 8, fontSize: 13, fontFamily: 'monospace', outline: 'none', resize: 'vertical' }} />
              )}
            </div>

            {/* Footer - 重新向量化 */}
            <div style={{ padding: '12px 20px', borderTop: '1px solid #e2e8f0', display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
              <span style={{ fontSize: 12, color: '#64748b' }}>归属模块：</span>
              <select value={editModule} onChange={(e) => setEditModule(e.target.value)} style={{ padding: '6px 12px', border: '1px solid #e2e8f0', borderRadius: 6, fontSize: 13, outline: 'none' }}>
                {modules.map(m => <option key={m.value} value={m.value}>{m.label}</option>)}
              </select>
              {!previewDoc.editable && <span style={{ fontSize: 11, color: '#94a3b8' }}>（此格式不可编辑，仅可重新选择模块后重新向量化）</span>}
              <div style={{ flex: 1 }} />
              {hasEdits && (
                <>
                  <span style={{ fontSize: 11, color: '#16a34a' }}>✓ 内容已修改，点击「保存并重新向量化」生效</span>
                  <button onClick={handleResetEdits} style={{ padding: '6px 14px', border: '1px solid #e2e8f0', borderRadius: 6, background: 'white', cursor: 'pointer', fontSize: 12, color: '#64748b' }}>撤销修改</button>
                </>
              )}
              <button onClick={handleRevectorize} style={{ padding: '8px 20px', border: 'none', borderRadius: 8, cursor: 'pointer', background: hasEdits ? '#dc2626' : '#2563eb', color: 'white', fontSize: 13, fontWeight: 500 }}>
                {hasEdits ? '💾 保存并重新向量化' : '重新向量化'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
