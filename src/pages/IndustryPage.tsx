import { useState, useMemo, useEffect } from 'react';
import { ragChat, type RAGResponse, getModuleDocuments, getDocumentContent, type DocContent } from '../api';

interface IndustryItem {
  difficulty: string;
  category: string;
  subIndustry: string;
  qualification: string;
  allowed: string;
  note: string;
  updateTime: string;
}

const DIFFICULTY_COLORS: Record<string, string> = {
  '一级难度': '#dbeafe',
  '二级难度': '#bfdbfe',
  '三级难度': '#fde68a',
  '四级难度': '#fdba74',
  '五级难度': '#fca5a5',
  '/': '#f1f5f9',
};

export default function IndustryPage() {
  const [selectedCategory, setSelectedCategory] = useState<string>('全部');
  const [searchQuery, setSearchQuery] = useState('');
  const [filterStatus, setFilterStatus] = useState<'all' | 'yes' | 'no' | 'maybe'>('all');
  const [selectedSheet, setSelectedSheet] = useState(0);

  const [docContent, setDocContent] = useState<DocContent | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [ragResult, setRagResult] = useState<RAGResponse | null>(null);
  const [ragLoading, setRagLoading] = useState(false);

  useEffect(() => {
    async function load() {
      setLoading(true);
      setError(null);
      try {
        // 通过模块接口获取行业准入文档，避免误匹配其他模块文件
        const docs = await getModuleDocuments('industry_access');
        if (docs.length === 0) {
          setError('未找到行业准入Excel文件，请在管理后台上传');
          setLoading(false);
          return;
        }
        // 优先选含"行业准入"字样的，否则取第一个
        const target = docs.find(d => d.filename.includes('行业准入')) || docs[0];
        const content = await getDocumentContent(target.doc_id);
        setDocContent(content);
        // 默认选最后一个 sheet（通常是最新版本）
        if (content.sheets.length > 1) {
          setSelectedSheet(content.sheets.length - 1);
        }
      } catch (e: any) {
        setError(e?.message || '加载失败');
      } finally {
        setLoading(false);
      }
    }
    load();
  }, []);

  // 从 Excel sheets 解析结构化数据
  const industries: IndustryItem[] = useMemo(() => {
    if (!docContent || !docContent.sheets[selectedSheet]) return [];
    const sheet = docContent.sheets[selectedSheet];
    if (sheet.rows.length < 3) return [];

    // V1.1 格式：第2行是表头，第3行开始是数据
    const header = sheet.rows[1];
    // 找到各列的索引
    const colMap: Record<string, number> = {};
    header.forEach((h, i) => {
      const key = h.replace(/\s/g, '');
      colMap[key] = i;
    });

    const items: IndustryItem[] = [];
    for (let i = 2; i < sheet.rows.length; i++) {
      const row = sheet.rows[i];
      if (!row || row.every(c => !c)) continue;

      items.push({
        difficulty: row[colMap['优化难度等级']] || '/',
        category: row[colMap['一级行业']] || '',
        subIndustry: row[colMap['二级行业']] || '',
        qualification: row[colMap['所需资质']] || '',
        allowed: row[colMap['是否准入']] || '',
        note: row[colMap['准入说明']] || '',
        updateTime: row[colMap['更新时间']] || '',
      });
    }
    return items;
  }, [docContent, selectedSheet]);

  const industryCategories = useMemo(() => {
    const map = new Map<string, { total: number; yes: number; no: number; maybe: number }>();
    for (const item of industries) {
      if (!map.has(item.category)) map.set(item.category, { total: 0, yes: 0, no: 0, maybe: 0 });
      const e = map.get(item.category)!;
      e.total++;
      if (item.allowed === '是') e.yes++;
      else if (item.allowed === '否') e.no++;
      else e.maybe++;
    }
    return Array.from(map.entries()).map(([name, counts]) => ({ name, ...counts }));
  }, [industries]);

  const filtered = useMemo(() => {
    return industries.filter(item => {
      const matchCat = selectedCategory === '全部' || item.category === selectedCategory;
      const matchSearch = !searchQuery ||
        item.subIndustry.includes(searchQuery) ||
        item.category.includes(searchQuery) ||
        item.qualification.includes(searchQuery);
      const matchStatus = filterStatus === 'all' ||
        (filterStatus === 'yes' && item.allowed === '是') ||
        (filterStatus === 'no' && item.allowed === '否') ||
        (filterStatus === 'maybe' && item.allowed !== '是' && item.allowed !== '否');
      return matchCat && matchSearch && matchStatus;
    });
  }, [selectedCategory, searchQuery, filterStatus, industries]);

  const totalYes = industries.filter(i => i.allowed === '是').length;
  const totalNo = industries.filter(i => i.allowed === '否').length;
  const totalMaybe = industries.filter(i => i.allowed !== '是' && i.allowed !== '否').length;

  async function handleAIQuery(q?: string) {
    const query = (q ?? searchQuery).trim();
    if (!query) return;
    setSearchQuery(query);
    setRagLoading(true);
    setRagResult(null);
    try {
      const res = await ragChat(query, 'industry_access');
      setRagResult(res);
    } catch (e: any) {
      setRagResult({ answer: `检索失败: ${e?.message}`, sources: [], module: 'industry_access' });
    } finally {
      setRagLoading(false);
    }
  }

  if (loading) return <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100%', color: '#94a3b8', fontSize: 14 }}>加载行业数据...</div>;

  // 如果有AI回答，优先展示
  if (ragResult) {
    return (
      <div style={{ padding: '20px 24px', maxWidth: 1200, margin: '0 auto', overflow: 'auto', height: '100%' }}>
        <div style={{ background: 'white', borderRadius: 12, border: '1px solid #e2e8f0', padding: '20px 24px', marginBottom: 16 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
            <div style={{ width: 28, height: 28, borderRadius: 8, background: 'linear-gradient(135deg, #2563eb, #7c3aed)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'white', fontSize: 12, fontWeight: 700 }}>AI</div>
            <span style={{ fontSize: 14, fontWeight: 600, color: '#1e293b' }}>智能回答</span>
            {ragResult.fallback && <span style={{ fontSize: 11, padding: '2px 8px', borderRadius: 4, background: '#fef3c7', color: '#92400e' }}>降级模式</span>}
          </div>
          {ragResult.summary && <p style={{ fontSize: 14, lineHeight: 1.7, color: '#1e293b', marginBottom: 12 }}>{ragResult.summary}</p>}
          {ragResult.items && ragResult.items.length > 0 && (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: 8, marginBottom: 12 }}>
              {ragResult.items.map((item, i) => (
                <div key={i} style={{ background: '#f8fafc', borderRadius: 6, padding: 8, border: '1px solid #f1f5f9' }}>
                  {Object.entries(item).map(([k, v]) => (
                    <div key={k} style={{ fontSize: 13, marginBottom: 4 }}>
                      <span style={{ color: '#64748b', marginRight: 6 }}>{k}:</span>
                      <span style={{ color: '#1e293b' }}>{String(v)}</span>
                    </div>
                  ))}
                </div>
              ))}
            </div>
          )}
          {ragResult.answer && !ragResult.summary && <p style={{ fontSize: 14, lineHeight: 1.7, whiteSpace: 'pre-wrap' }}>{ragResult.answer}</p>}
          {ragResult.sources && ragResult.sources.length > 0 && (
            <div style={{ borderTop: '1px solid #f1f5f9', paddingTop: 8, marginTop: 12 }}>
              <div style={{ fontSize: 12, fontWeight: 600, color: '#64748b', marginBottom: 8 }}>引用来源</div>
              {ragResult.sources.map((s, i) => (
                <div key={i} style={{ fontSize: 11, color: '#64748b', marginBottom: 2 }}>· {s.file} {s.location} <span style={{ color: '#2563eb' }}>相似度 {(s.score * 100).toFixed(0)}%</span></div>
              ))}
            </div>
          )}
        </div>
        <button onClick={() => { setRagResult(null); setSearchQuery(''); }}
          style={{ padding: '8px 16px', border: '1px solid #e2e8f0', borderRadius: 8, background: 'white', cursor: 'pointer', fontSize: 14, color: '#6b7280' }}>
          返回浏览
        </button>
      </div>
    );
  }

  if (error && !docContent) {
    return (
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100%', color: '#94a3b8', fontSize: 14, flexDirection: 'column', gap: 12 }}>
        <div>{error}</div>
        <div style={{ fontSize: 12 }}>请先在管理后台上传行业准入 Excel 文件</div>
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', height: '100%', background: '#f7f8fa' }}>
      {/* 左侧分类导航 */}
      <div style={{ width: 240, minWidth: 240, background: '#fff', borderRight: '1px solid #e8eaed', display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
        {/* 汇总统计 */}
        <div style={{ padding: '12px 16px', borderBottom: '1px solid #f1f5f9' }}>
          <div style={{ fontSize: 12, color: '#94a3b8', marginBottom: 8 }}>汇总统计</div>
          <div style={{ display: 'flex', gap: 6 }}>
            <div style={{ flex: 1, background: '#f0fdf4', borderRadius: 6, padding: '8px', textAlign: 'center' }}>
              <div style={{ fontSize: 20, fontWeight: 700, color: '#16a34a' }}>{totalYes}</div>
              <div style={{ fontSize: 11, color: '#64748b' }}>准入</div>
            </div>
            <div style={{ flex: 1, background: '#fef2f2', borderRadius: 6, padding: '8px', textAlign: 'center' }}>
              <div style={{ fontSize: 20, fontWeight: 700, color: '#dc2626' }}>{totalNo}</div>
              <div style={{ fontSize: 11, color: '#64748b' }}>不准入</div>
            </div>
            <div style={{ flex: 1, background: '#fffbeb', borderRadius: 6, padding: '8px', textAlign: 'center' }}>
              <div style={{ fontSize: 20, fontWeight: 700, color: '#d97706' }}>{totalMaybe}</div>
              <div style={{ fontSize: 11, color: '#64748b' }}>需判定</div>
            </div>
          </div>
        </div>

        {/* Sheet 切换 */}
        {docContent && docContent.sheets.length > 1 && (
          <div style={{ padding: '8px 16px', borderBottom: '1px solid #f1f5f9' }}>
            <div style={{ fontSize: 11, color: '#94a3b8', marginBottom: 6 }}>数据版本</div>
            <select value={selectedSheet} onChange={(e) => setSelectedSheet(Number(e.target.value))}
              style={{ width: '100%', padding: '4px 8px', border: '1px solid #e2e8f0', borderRadius: 6, fontSize: 12, outline: 'none' }}>
              {docContent.sheets.map((s, i) => (
                <option key={i} value={i}>{s.name} ({s.row_count}行)</option>
              ))}
            </select>
          </div>
        )}

        {/* 分类列表 */}
        <div style={{ flex: 1, overflow: 'auto', padding: '8px 0' }}>
          <button onClick={() => setSelectedCategory('全部')}
            style={{ width: '100%', padding: '8px 16px', border: 'none', background: selectedCategory === '全部' ? '#eff6ff' : 'transparent', cursor: 'pointer', textAlign: 'left', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontSize: 13, color: selectedCategory === '全部' ? '#2563eb' : '#1e293b', fontWeight: selectedCategory === '全部' ? 600 : 400 }}>全部</span>
            <span style={{ fontSize: 11, color: '#94a3b8' }}>{industries.length}</span>
          </button>
          {industryCategories.map(cat => (
            <button key={cat.name} onClick={() => setSelectedCategory(cat.name)}
              style={{ width: '100%', padding: '8px 16px', border: 'none', background: selectedCategory === cat.name ? '#eff6ff' : 'transparent', cursor: 'pointer', textAlign: 'left', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: 13, color: selectedCategory === cat.name ? '#2563eb' : '#1e293b', fontWeight: selectedCategory === cat.name ? 600 : 400 }}>{cat.name}</span>
              <div style={{ display: 'flex', gap: 4 }}>
                {cat.yes > 0 && <span style={{ fontSize: 10, color: '#16a34a' }}>{cat.yes}</span>}
                {cat.no > 0 && <span style={{ fontSize: 10, color: '#dc2626' }}>{cat.no}</span>}
                {cat.maybe > 0 && <span style={{ fontSize: 10, color: '#d97706' }}>{cat.maybe}</span>}
              </div>
            </button>
          ))}
        </div>
      </div>

      {/* 右侧内容 */}
      <div style={{ flex: 1, overflow: 'auto', padding: '16px 20px' }}>
        {/* 搜索栏 */}
        <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
          <input type="text" value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') handleAIQuery(); }}
            placeholder="搜索行业/资质，或输入问题让AI回答..."
            style={{ flex: 1, padding: '8px 14px', border: '1px solid #e2e8f0', borderRadius: 8, fontSize: 14, outline: 'none' }} />
          <button onClick={() => handleAIQuery()} disabled={ragLoading}
            style={{ padding: '8px 16px', border: 'none', borderRadius: 8, cursor: 'pointer', background: ragLoading ? '#94a3b8' : '#2563eb', color: 'white', fontSize: 14, fontWeight: 500 }}>
            {ragLoading ? 'AI 查询中...' : 'AI 查询'}
          </button>
        </div>

        {/* 筛选按钮 */}
        <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
          {([['all', '全部'], ['yes', '可准入'], ['no', '不准入'], ['maybe', '需判定']] as const).map(([status, label]) => (
            <button key={status} onClick={() => setFilterStatus(status)}
              style={{
                padding: '4px 12px', border: filterStatus === status ? '1px solid #2563eb' : '1px solid #e2e8f0',
                borderRadius: 16, background: filterStatus === status ? '#eff6ff' : 'white',
                cursor: 'pointer', fontSize: 12, color: filterStatus === status ? '#2563eb' : '#64748b',
              }}>
              {label}
            </button>
          ))}
          {selectedCategory !== '全部' && <span style={{ fontSize: 12, color: '#94a3b8', alignSelf: 'center' }}>当前分类：{selectedCategory}</span>}
          <span style={{ fontSize: 12, color: '#94a3b8', alignSelf: 'center', marginLeft: 'auto' }}>共 {filtered.length} 条</span>
        </div>

        {/* 数据表格 */}
        <div style={{ background: 'white', borderRadius: 12, border: '1px solid #e2e8f0', overflow: 'hidden' }}>
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
              <thead>
                <tr style={{ background: '#f8fafc', borderBottom: '2px solid #e2e8f0' }}>
                  <th style={{ padding: '8px 12px', textAlign: 'left', fontWeight: 600, color: '#475569', whiteSpace: 'nowrap' }}>难度</th>
                  <th style={{ padding: '8px 12px', textAlign: 'left', fontWeight: 600, color: '#475569', whiteSpace: 'nowrap' }}>一级行业</th>
                  <th style={{ padding: '8px 12px', textAlign: 'left', fontWeight: 600, color: '#475569', whiteSpace: 'nowrap' }}>二级行业</th>
                  <th style={{ padding: '8px 12px', textAlign: 'left', fontWeight: 600, color: '#475569', whiteSpace: 'nowrap' }}>是否准入</th>
                  <th style={{ padding: '8px 12px', textAlign: 'left', fontWeight: 600, color: '#475569', whiteSpace: 'nowrap' }}>所需资质</th>
                  <th style={{ padding: '8px 12px', textAlign: 'left', fontWeight: 600, color: '#475569', whiteSpace: 'nowrap' }}>准入说明</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((item, i) => {
                  const allowedColor = item.allowed === '是' ? '#16a34a' : item.allowed === '否' ? '#dc2626' : '#d97706';
                  const allowedBg = item.allowed === '是' ? '#f0fdf4' : item.allowed === '否' ? '#fef2f2' : '#fffbeb';
                  const diffBg = DIFFICULTY_COLORS[item.difficulty] || '#f1f5f9';
                  return (
                    <tr key={i} style={{ borderBottom: '1px solid #f1f5f9', transition: 'background 0.15s' }}
                      onMouseEnter={(e) => { e.currentTarget.style.background = '#f8fafc'; }}
                      onMouseLeave={(e) => { e.currentTarget.style.background = 'transparent'; }}>
                      <td style={{ padding: '8px 12px' }}>
                        <span style={{ display: 'inline-block', padding: '2px 8px', borderRadius: 4, fontSize: 11, fontWeight: 500, background: diffBg, color: '#1e293b', whiteSpace: 'nowrap' }}>
                          {item.difficulty}
                        </span>
                      </td>
                      <td style={{ padding: '8px 12px', color: '#475569', whiteSpace: 'nowrap' }}>{item.category}</td>
                      <td style={{ padding: '8px 12px', fontWeight: 500, color: '#1e293b', whiteSpace: 'nowrap' }}>{item.subIndustry}</td>
                      <td style={{ padding: '8px 12px' }}>
                        <span style={{ display: 'inline-block', padding: '2px 10px', borderRadius: 12, fontSize: 12, fontWeight: 600, background: allowedBg, color: allowedColor, whiteSpace: 'nowrap' }}>
                          {item.allowed || '—'}
                        </span>
                      </td>
                      <td style={{ padding: '8px 12px', color: '#64748b', maxWidth: 300, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={item.qualification}>
                        {item.qualification || '—'}
                      </td>
                      <td style={{ padding: '8px 12px', color: '#64748b', maxWidth: 200, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={item.note}>
                        {item.note || '—'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {filtered.length === 0 && (
            <div style={{ textAlign: 'center', padding: '40px', color: '#94a3b8', fontSize: 14 }}>
              没有匹配的行业数据，试试 AI 查询。
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
