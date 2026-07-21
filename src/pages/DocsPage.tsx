import { useState, useEffect, useCallback } from 'react';

interface DocItem {
  id: string;
  name: string;
  description: string;
  file_type: string;
  file_size_human: string;
  updated_at: string;
  document_id: string;
}

export default function DocsPage() {
  const [docs, setDocs] = useState<DocItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [refreshing, setRefreshing] = useState(false);

  // 加载数据
  const loadDocs = useCallback(async (forceRefresh = false) => {
    try {
      const url = forceRefresh ? '/api/docs?refresh=1' : '/api/docs';
      const resp = await fetch(url);
      const d = await resp.json();
      if (d.error) throw new Error(d.message);

      // 如果首次加载返回空数据，自动强制刷新一次（绕过缓存）
      if (!forceRefresh && d.data.length === 0) {
        loadDocs(true);
        return;
      }

      setDocs(d.data);
      setLoading(false);
      setError(null);
    } catch (e: any) {
      setError(e.message);
      setLoading(false);
    }
  }, []);

  useEffect(() => { loadDocs(); }, [loadDocs]);

  // 手动刷新
  const handleRefresh = async () => {
    setRefreshing(true);
    await loadDocs(true);
    setRefreshing(false);
  };

  const filtered = docs.filter(d => {
    if (!search) return true;
    const q = search.toLowerCase();
    return d.name.toLowerCase().includes(q) || d.description.toLowerCase().includes(q);
  });

  const handleDownload = (doc: DocItem) => {
    // 跳转到 Dify 控制台的文档页面（Dify API 不支持直接文件下载）
    window.open(`/api/docs/download/${doc.document_id}`, '_blank');
  };

  if (loading) return <div style={{ display:'flex',alignItems:'center',justifyContent:'center',height:'100%',color:'#94a3b8',fontSize:15 }}>正在从 Dify 业务资料知识库加载...</div>;
  if (error) return <div style={{ display:'flex',flexDirection:'column',alignItems:'center',justifyContent:'center',height:'100%',gap:12 }}>
    <div style={{ fontSize:48 }}>🔗</div>
    <div style={{ fontSize:16,fontWeight:600,color:'#991b1b' }}>Dify 连接失败</div>
    <div style={{ fontSize:13,color:'#6b7280',maxWidth:400,textAlign:'center',lineHeight:1.6 }}>{error}</div>
    <div style={{ fontSize:12,color:'#9ca3af' }}>请确认内网可访问 Dify，且 API Key 已配置</div>
  </div>;

  return (
    <div style={{ display:'flex',flexDirection:'column',height:'100%' }}>
      {/* 顶部标题、搜索和刷新按钮 */}
      <div style={{ padding:'20px 24px 16px',borderBottom:'1px solid #e2e8f0',background:'white' }}>
        <div style={{ display:'flex',justifyContent:'space-between',alignItems:'center',marginBottom:12 }}>
          <h2 style={{ margin:0,fontSize:18,fontWeight:700,color:'#1e293b' }}>业务资料</h2>
          <div style={{ display:'flex',alignItems:'center',gap:10 }}>
            <span style={{ fontSize:13,color:'#94a3b8' }}>{docs.length} 个文档</span>
            <button
              onClick={handleRefresh}
              disabled={refreshing}
              style={{
                background: refreshing ? '#e5e7eb' : '#f0fdf4',
                color: refreshing ? '#9ca3af' : '#16a34a',
                border: refreshing ? '1px solid #d1d5db' : '1px solid #bbf7d0',
                padding:'6px 14px',
                borderRadius:6,
                cursor: refreshing ? 'not-allowed' : 'pointer',
                fontSize:13,
                fontWeight:600,
              }}
            >
              {refreshing ? '⏳ 刷新中...' : '🔄 刷新'}
            </button>
          </div>
        </div>
        <input
          type="text"
          placeholder="搜索文档名称或描述..."
          value={search}
          onChange={e=>setSearch(e.target.value)}
          style={{ width:'100%',maxWidth:400,padding:'8px 14px',border:'1px solid #d1d5db',borderRadius:8,fontSize:14,outline:'none',boxSizing:'border-box',background:'#f9fafb' }}
        />
      </div>

      {/* 表格 */}
      <div style={{ flex:1,overflow:'auto',padding:0 }}>
        <table style={{ width:'100%',borderCollapse:'collapse',fontSize:14 }}>
          <thead>
            <tr style={{ background:'#f8fafc',position:'sticky',top:0,zIndex:1 }}>
              <th style={{ padding:'10px 16px',textAlign:'left',fontWeight:600,color:'#475569',borderBottom:'2px solid #e2e8f0',fontSize:13 }}>文档名称</th>
              <th style={{ padding:'10px 16px',textAlign:'left',fontWeight:600,color:'#475569',borderBottom:'2px solid #e2e8f0',fontSize:13 }}>文件大小</th>
              <th style={{ padding:'10px 16px',textAlign:'left',fontWeight:600,color:'#475569',borderBottom:'2px solid #e2e8f0',fontSize:13 }}>类型</th>
              <th style={{ padding:'10px 16px',textAlign:'left',fontWeight:600,color:'#475569',borderBottom:'2px solid #e2e8f0',fontSize:13 }}>附件</th>
              <th style={{ padding:'10px 16px',textAlign:'left',fontWeight:600,color:'#475569',borderBottom:'2px solid #e2e8f0',fontSize:13 }}>更新时间</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((d,idx) => (
              <tr key={d.id} style={{ background: idx%2===0?'white':'#f8fafc',borderBottom:'1px solid #f1f5f9',cursor:'pointer' }} onMouseEnter={e=>e.currentTarget.style.background='#eff6ff'} onMouseLeave={e=>e.currentTarget.style.background=idx%2===0?'white':'#f8fafc'}>
                <td style={{ padding:'12px 16px' }}>
                  <div style={{ display:'flex',alignItems:'center',gap:10 }}>
                    <div style={{ width:36,height:36,borderRadius:8,background:fileTypeBg(d.file_type),display:'flex',alignItems:'center',justifyContent:'center',flexShrink:0 }}>
                      <span style={{ fontSize:11,fontWeight:700,color:fileTypeColor(d.file_type) }}>{d.file_type}</span>
                    </div>
                    <div>
                      <div style={{ fontSize:14,fontWeight:500,color:'#1e293b' }}>{d.name}</div>
                    </div>
                  </div>
                </td>
                <td style={{ padding:'12px 16px',color:'#64748b',fontSize:13 }}>{d.file_size_human || '-'}</td>
                <td style={{ padding:'12px 16px' }}>
                  <span style={{ background:fileTypeBg(d.file_type),color:fileTypeColor(d.file_type),padding:'3px 10px',borderRadius:6,fontSize:12,fontWeight:600 }}>{d.file_type}</span>
                </td>
                <td style={{ padding:'12px 16px' }}>
                  <button onClick={()=>handleDownload(d)} style={{ background:'#2563eb',color:'white',border:'none',padding:'6px 20px',borderRadius:6,cursor:'pointer',fontSize:13,fontWeight:500 }}>
                    查看
                  </button>
                </td>
                <td style={{ padding:'12px 16px',color:'#64748b',fontSize:13 }}>{d.updated_at || '-'}</td>
              </tr>
            ))}
            {filtered.length===0 && !loading && <tr><td colSpan={5} style={{ padding:40,textAlign:'center',color:'#9ca3af' }}>暂无资料 — 请在 Dify 知识库中上传文件，然后点击「刷新」按钮</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}

const FILE_TYPE_COLORS: Record<string,{bg:string,color:string}> = {
  PDF:  {bg:'#fef2f2',color:'#ef4444'},
  DOCX: {bg:'#eff6ff',color:'#3b82f6'},
  XLSX: {bg:'#ecfdf5',color:'#10b981'},
  PPTX: {bg:'#fffbeb',color:'#f59e0b'},
  MD:   {bg:'#f0fdf4',color:'#16a34a'},
};
function fileTypeBg(ft:string) { return (FILE_TYPE_COLORS[ft]||FILE_TYPE_COLORS['PDF']).bg; }
function fileTypeColor(ft:string) { return (FILE_TYPE_COLORS[ft]||FILE_TYPE_COLORS['PDF']).color; }
