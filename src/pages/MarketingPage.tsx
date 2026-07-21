import { useState } from 'react';
import { ragChat, type RAGResponse } from '../api';
import ModuleBrowseView from '../components/ModuleBrowseView';

const MODULE = 'marketing';

export default function MarketingPage() {
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<RAGResponse | null>(null);

  async function search(q?: string) {
    const queryText = (q ?? query).trim();
    if (!queryText) return;
    setQuery(queryText);
    setLoading(true);
    setResult(null);
    try {
      const res = await ragChat(queryText, MODULE);
      setResult(res);
    } catch (e: any) {
      setResult({ answer: `检索失败: ${e?.message}`, sources: [], module: MODULE });
    } finally {
      setLoading(false);
    }
  }

  const suggestions = ['朋友圈推广文案', '产品宣传介绍', '客户见证素材', '推广海报文案'];

  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
      <div style={{ padding: '16px 24px 0', maxWidth: 1200, margin: '0 auto', width: '100%', flexShrink: 0 }}>
        <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
          <input
            type="text" value={query} onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') search(); }}
            placeholder="输入需求，AI从外宣素材中检索生成..."
            style={{ flex: 1, padding: '10px 16px', border: '1px solid #e2e8f0', borderRadius: 8, fontSize: 14, outline: 'none' }}
          />
          <button onClick={() => search()} disabled={loading}
            style={{ padding: '10px 24px', border: 'none', borderRadius: 8, cursor: loading ? 'wait' : 'pointer', background: loading ? '#94a3b8' : '#dc2626', color: 'white', fontSize: 14, fontWeight: 500 }}>
            {loading ? '检索中...' : '查询'}
          </button>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {suggestions.map(s => (
            <button key={s} onClick={() => search(s)}
              style={{ padding: '4px 12px', border: '1px solid #e2e8f0', borderRadius: 16, background: 'white', cursor: 'pointer', fontSize: 12, color: '#64748b' }}>{s}</button>
          ))}
        </div>
      </div>

      {result ? (
        <div style={{ padding: '16px 24px', maxWidth: 1200, margin: '0 auto' }}>
          <div style={{ background: 'white', borderRadius: 12, border: '1px solid #e2e8f0', padding: '20px 24px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <div style={{ fontSize: 14, fontWeight: 600, color: '#1e293b' }}>AI 推荐</div>
              <button onClick={() => { setResult(null); setQuery(''); }} style={{ padding: '4px 12px', border: '1px solid #e2e8f0', borderRadius: 6, background: 'white', cursor: 'pointer', fontSize: 12, color: '#64748b' }}>返回浏览</button>
            </div>
            {result.summary && <p style={{ fontSize: 14, lineHeight: 1.7, color: '#1e293b', marginBottom: 12 }}>{result.summary}</p>}
            {result.materials && result.materials.length > 0 && (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: 12, marginBottom: 12 }}>
                {result.materials.map((m, i) => (
                  <div key={i} style={{ background: '#fef2f2', borderRadius: 8, padding: 14, border: '1px solid #fecaca' }}>
                    <div style={{ fontSize: 11, color: '#dc2626', marginBottom: 4 }}>{m.type}</div>
                    <div style={{ fontSize: 14, fontWeight: 600, color: '#1e293b', marginBottom: 6 }}>{m.title}</div>
                    <div style={{ fontSize: 13, color: '#64748b', lineHeight: 1.6, whiteSpace: 'pre-wrap' }}>{m.content}</div>
                  </div>
                ))}
              </div>
            )}
            {result.answer && !result.summary && <p style={{ fontSize: 14, lineHeight: 1.7, whiteSpace: 'pre-wrap' }}>{result.answer}</p>}
            {result.sources && result.sources.length > 0 && (
              <div style={{ marginTop: 16, borderTop: '1px solid #f1f5f9', paddingTop: 12 }}>
                <div style={{ fontSize: 12, color: '#64748b', marginBottom: 8 }}>引用来源</div>
                {result.sources.map((s, i) => (
                  <div key={i} style={{ fontSize: 12, color: '#64748b', marginBottom: 2 }}>· {s.file} {s.location} (相似度 {(s.score * 100).toFixed(0)}%)</div>
                ))}
              </div>
            )}
          </div>
        </div>
      ) : (
        <div style={{ flex: 1, overflow: 'hidden' }}>
          <ModuleBrowseView module={MODULE} />
        </div>
      )}
    </div>
  );
}
