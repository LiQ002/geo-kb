import { useState } from 'react';
import { ragChat, type RAGResponse, type SourceRef } from '../api';
import ModuleBrowseView from '../components/ModuleBrowseView';

const MODULE = 'sales';

interface HistoryItem { user: string; assistant: string; }

export default function ScriptsPage() {
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<RAGResponse | null>(null);
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [followUp, setFollowUp] = useState('');
  const [expandedSrc, setExpandedSrc] = useState<number | null>(null);

  async function search(q?: string) {
    const queryText = (q ?? query).trim();
    if (!queryText) return;
    setQuery(queryText);
    setLoading(true);
    setResult(null);
    try {
      const res = await ragChat(queryText, MODULE, history.map(h => ({ user: h.user, assistant: h.assistant })));
      setResult(res);
      setHistory(prev => [...prev, { user: queryText, assistant: res.summary || res.answer || '' }]);
    } catch (e: any) {
      setResult({ answer: `检索失败: ${e?.message}`, sources: [], module: MODULE });
    } finally {
      setLoading(false);
    }
  }

  async function handleFollowUp() {
    const q = followUp.trim();
    if (!q) return;
    setFollowUp('');
    setLoading(true);
    try {
      const res = await ragChat(q, MODULE, history.map(h => ({ user: h.user, assistant: h.assistant })));
      setResult(res);
      setHistory(prev => [...prev, { user: q, assistant: res.summary || res.answer || '' }]);
    } catch (e: any) {
      setResult({ answer: `追问失败: ${e?.message}`, sources: [], module: MODULE });
    } finally {
      setLoading(false);
    }
  }

  const scenarios = ['客户嫌贵怎么办？', '效果不好怎么回应？', '教育行业开场白', '医疗行业异议处理'];

  return (
    <div>
      {/* 搜索区 */}
      <div style={{ padding: '16px 24px 0', maxWidth: 1000, margin: '0 auto' }}>
        <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') search(); }}
            placeholder="描述销售场景，AI从话术库中检索并生成话术..."
            style={{ flex: 1, padding: '10px 16px', border: '1px solid #e2e8f0', borderRadius: 8, fontSize: 14, outline: 'none' }}
          />
          <button onClick={() => search()} disabled={loading}
            style={{ padding: '10px 24px', border: 'none', borderRadius: 8, cursor: loading ? 'wait' : 'pointer', background: loading ? '#94a3b8' : '#0891b2', color: 'white', fontSize: 14, fontWeight: 500 }}>
            {loading ? '生成中...' : '生成话术'}
          </button>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {scenarios.map(s => (
            <button key={s} onClick={() => search(s)}
              style={{ padding: '4px 12px', border: '1px solid #e2e8f0', borderRadius: 16, background: 'white', cursor: 'pointer', fontSize: 12, color: '#64748b' }}>
              {s}
            </button>
          ))}
        </div>
      </div>

      {/* 历史对话流 */}
      {history.length > 0 && !loading && (
        <div style={{ padding: '0 24px', maxWidth: 1000, margin: '0 auto', marginBottom: 16, display: 'flex', flexDirection: 'column', gap: 8 }}>
          {history.slice(0, -1).map((h, i) => (
            <div key={i} style={{ display: 'flex', gap: 8, opacity: 0.6 }}>
              <div style={{ fontSize: 12, color: '#2563eb', fontWeight: 600, minWidth: 32 }}>问:</div>
              <div style={{ fontSize: 13, color: '#64748b', flex: 1 }}>{h.user}</div>
            </div>
          ))}
        </div>
      )}

      {/* AI 话术卡片 */}
      {result && (
        <div style={{
          padding: '0 24px', maxWidth: 1000, margin: '0 auto',
        }}>
        <div style={{
          background: 'white', borderRadius: 12, border: '1px solid #e2e8f0',
          padding: '20px 24px', marginBottom: 16,
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 16 }}>
            <div style={{
              width: 28, height: 28, borderRadius: 8,
              background: 'linear-gradient(135deg, #2563eb, #7c3aed)',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              color: 'white', fontSize: 12, fontWeight: 700,
            }}>AI</div>
            <span style={{ fontSize: 14, fontWeight: 600, color: '#1e293b' }}>话术推荐</span>
            {result.scenario && (
              <span style={{ fontSize: 11, padding: '2px 8px', borderRadius: 4, background: '#eff6ff', color: '#2563eb' }}>
                {result.scenario}
              </span>
            )}
          </div>

          {result.opener && (
            <div style={{
              background: '#f0f9ff', borderRadius: 8, padding: 12, marginBottom: 12,
              borderLeft: '3px solid #2563eb',
            }}>
              <div style={{ fontSize: 12, fontWeight: 600, color: '#0369a1', marginBottom: 4 }}>开场白</div>
              <p style={{ fontSize: 14, lineHeight: 1.7, color: '#0c4a6e', margin: 0 }}>{result.opener}</p>
            </div>
          )}

          {result.key_points && result.key_points.length > 0 && (
            <div style={{ marginBottom: 12 }}>
              <div style={{ fontSize: 12, fontWeight: 600, color: '#64748b', marginBottom: 6 }}>核心要点</div>
              {result.key_points.map((p, i) => (
                <div key={i} style={{ fontSize: 13, color: '#1e293b', marginBottom: 4 }}>· {p}</div>
              ))}
            </div>
          )}

          {result.full_script && (
            <div style={{
              background: '#f8fafc', borderRadius: 8, padding: 16, marginBottom: 12,
              border: '1px solid #f1f5f9',
            }}>
              <div style={{ fontSize: 12, fontWeight: 600, color: '#64748b', marginBottom: 8 }}>完整话术</div>
              <p style={{ fontSize: 14, lineHeight: 1.8, color: '#1e293b', whiteSpace: 'pre-wrap', margin: 0 }}>
                {result.full_script}
              </p>
            </div>
          )}

          {result.summary && !result.full_script && (
            <p style={{ fontSize: 14, lineHeight: 1.7, color: '#1e293b' }}>{result.summary}</p>
          )}

          {result.answer && !result.summary && !result.full_script && (
            <p style={{ fontSize: 14, lineHeight: 1.7, whiteSpace: 'pre-wrap' }}>{result.answer}</p>
          )}
        </div>
        </div>
      )}

      {/* 原文引用卡片流 */}
      {result?.sources && result.sources.length > 0 && (
        <div style={{ padding: '0 24px', maxWidth: 1000, margin: '0 auto', marginBottom: 16 }}>
          <div style={{ fontSize: 13, fontWeight: 600, color: '#64748b', marginBottom: 10 }}>原文引用（点击展开原文）</div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {result.sources.map((src: SourceRef, i: number) => (
              <div key={i} style={{
                background: 'white', borderRadius: 8, border: '1px solid #e2e8f0',
                overflow: 'hidden',
              }}>
                <button
                  onClick={() => setExpandedSrc(expandedSrc === i ? null : i)}
                  style={{
                    width: '100%', padding: '10px 14px', border: 'none', background: 'transparent',
                    cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 8,
                    textAlign: 'left',
                  }}
                >
                  <span style={{ fontSize: 13, fontWeight: 500, color: '#1e293b', flex: 1 }}>
                    {src.file} {src.location && `· ${src.location}`}
                  </span>
                  <span style={{ fontSize: 11, color: '#2563eb' }}>相似度 {(src.score * 100).toFixed(0)}%</span>
                  <span style={{ fontSize: 12, color: '#94a3b8' }}>{expandedSrc === i ? '收起' : '展开'}</span>
                </button>
                {expandedSrc === i && (
                  <div style={{
                    padding: '12px 14px', background: '#f8fafc', borderTop: '1px solid #f1f5f9',
                    fontSize: 13, lineHeight: 1.7, color: '#1e293b', whiteSpace: 'pre-wrap',
                  }}>
                    {src.preview}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 追问栏 */}
      {result && (
        <div style={{ padding: '0 24px', maxWidth: 1000, margin: '0 auto' }}>
        <div style={{
          background: 'white', borderRadius: 12, border: '1px solid #e2e8f0',
          padding: '12px 16px', display: 'flex', gap: 8,
        }}>
          <input
            type="text"
            value={followUp}
            onChange={(e) => setFollowUp(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') handleFollowUp(); }}
            placeholder="追问：例如「换个更委婉的说法」「客户说考虑一下怎么接？」"
            style={{ flex: 1, padding: '8px 14px', border: '1px solid #e2e8f0', borderRadius: 8, fontSize: 14, outline: 'none' }}
          />
          <button onClick={handleFollowUp} disabled={loading || !followUp.trim()}
            style={{ padding: '8px 16px', border: 'none', borderRadius: 8, cursor: loading ? 'wait' : 'pointer', background: loading ? '#94a3b8' : '#0891b2', color: 'white', fontSize: 14, fontWeight: 500 }}>
            追问
          </button>
        </div>
        </div>
      )}
      {!result && <ModuleBrowseView module={MODULE} />}
    </div>
  );
}
