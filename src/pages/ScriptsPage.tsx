import { useState, useEffect } from 'react';
import { ragChat, getModuleDocuments, type RAGResponse, type SourceRef } from '../api';
import ScriptsDocView from '../components/ScriptsDocView';
import TrainingVideoPage from './TrainingVideoPage';

const MODULE = 'sales';

interface HistoryItem { user: string; assistant: string; }

export default function ScriptsPage() {
  const [activeTab, setActiveTab] = useState<'videos' | 'chat' | 'docs'>('videos');
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<RAGResponse | null>(null);
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [followUp, setFollowUp] = useState('');
  const [expandedSrc, setExpandedSrc] = useState<number | null>(null);
  const [docCount, setDocCount] = useState(0);

  useEffect(() => {
    getModuleDocuments(MODULE).then(docs => setDocCount(docs.length)).catch(() => {});
  }, []);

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

  const scenarios = [
    '客户嫌贵怎么办？',
    '效果不好怎么回应？',
    '客户说考虑一下怎么接？',
    '教育行业开场白',
    '医疗行业异议处理',
    '金融行业合规话术',
    '对比竞品如何应对？',
    '客户索要免费试用怎么说？',
  ];

  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
      {/* Header */}
      <div style={{
        padding: '12px 24px', borderBottom: '1px solid #e2e8f0',
        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        background: 'white', flexShrink: 0,
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <span style={{
            width: 32, height: 32, borderRadius: 8, background: '#ea580c',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            color: 'white', fontSize: 14, fontWeight: 700,
          }}>T</span>
          <div>
            <div style={{ fontSize: 15, fontWeight: 600, color: '#1e293b' }}>销售培训资料</div>
            <div style={{ fontSize: 12, color: '#94a3b8' }}>
              视频课程 · 话术库 · 培训文档
            </div>
          </div>
        </div>
        {/* Tab switcher */}
        <div style={{ display: 'flex', background: '#f1f5f9', borderRadius: 8, padding: 3 }}>
          <button
            onClick={() => setActiveTab('videos')}
            style={{
              padding: '6px 16px', borderRadius: 6, border: 'none', cursor: 'pointer',
              fontSize: 13, fontWeight: 500,
              background: activeTab === 'videos' ? 'white' : 'transparent',
              color: activeTab === 'videos' ? '#ea580c' : '#64748b',
              boxShadow: activeTab === 'videos' ? '0 1px 3px rgba(0,0,0,0.1)' : 'none',
            }}
          >
            🎬 视频课程
          </button>
          <button
            onClick={() => setActiveTab('chat')}
            style={{
              padding: '6px 16px', borderRadius: 6, border: 'none', cursor: 'pointer',
              fontSize: 13, fontWeight: 500,
              background: activeTab === 'chat' ? 'white' : 'transparent',
              color: activeTab === 'chat' ? '#ea580c' : '#64748b',
              boxShadow: activeTab === 'chat' ? '0 1px 3px rgba(0,0,0,0.1)' : 'none',
            }}
          >
            💡 场景对话
          </button>
          <button
            onClick={() => setActiveTab('docs')}
            style={{
              padding: '6px 16px', borderRadius: 6, border: 'none', cursor: 'pointer',
              fontSize: 13, fontWeight: 500,
              background: activeTab === 'docs' ? 'white' : 'transparent',
              color: activeTab === 'docs' ? '#ea580c' : '#64748b',
              boxShadow: activeTab === 'docs' ? '0 1px 3px rgba(0,0,0,0.1)' : 'none',
            }}
          >
            📁 培训文档 {docCount > 0 && `(${docCount})`}
          </button>
        </div>
      </div>

      {/* Content */}
      <div style={{ flex: 1, overflow: 'hidden' }}>
        {activeTab === 'videos' ? (
          <TrainingVideoPage />
        ) : activeTab === 'chat' ? (
          <div style={{ height: '100%', overflow: 'auto' }}>
            <div style={{ maxWidth: 1000, margin: '0 auto', padding: '16px 24px' }}>
              {/* Search bar */}
              <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Enter') search(); }}
                  placeholder="描述销售场景，AI 从话术库中检索并生成话术..."
                  style={{
                    flex: 1, padding: '12px 16px', border: '1px solid #cbd5e1', borderRadius: 10,
                    fontSize: 14, outline: 'none', background: 'white',
                  }}
                />
                <button
                  onClick={() => search()}
                  disabled={loading}
                  style={{
                    padding: '12px 28px', border: 'none', borderRadius: 10,
                    cursor: loading ? 'wait' : 'pointer',
                    background: loading ? '#94a3b8' : '#ea580c',
                    color: 'white', fontSize: 14, fontWeight: 600,
                    whiteSpace: 'nowrap',
                  }}
                >
                  {loading ? '生成中...' : '生成话术'}
                </button>
              </div>

              {/* Scenario quick buttons */}
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 20 }}>
                {scenarios.map(s => (
                  <button
                    key={s}
                    onClick={() => search(s)}
                    style={{
                      padding: '5px 14px', border: '1px solid #cbd5e1', borderRadius: 20,
                      background: 'white', cursor: 'pointer', fontSize: 12, color: '#475569',
                    }}
                  >
                    {s}
                  </button>
                ))}
              </div>

              {/* History — condensed */}
              {history.length > 0 && !loading && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 16 }}>
                  {history.slice(0, -1).map((h, i) => (
                    <details key={i} style={{ opacity: 0.55 }}>
                      <summary style={{ fontSize: 12, color: '#64748b', cursor: 'pointer' }}>
                        Q: {h.user.length > 60 ? h.user.slice(0, 60) + '...' : h.user}
                      </summary>
                      <div style={{ fontSize: 13, color: '#94a3b8', padding: '4px 0 0 20px', whiteSpace: 'pre-wrap' }}>
                        {h.assistant.length > 200 ? h.assistant.slice(0, 200) + '...' : h.assistant}
                      </div>
                    </details>
                  ))}
                </div>
              )}

              {/* AI Response card */}
              {result && (
                <div style={{
                  background: 'white', borderRadius: 12, border: '1px solid #e2e8f0',
                  padding: '20px 24px', marginBottom: 16,
                }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 16 }}>
                    <div style={{
                      width: 30, height: 30, borderRadius: 8,
                      background: '#ea580c',
                      display: 'flex', alignItems: 'center', justifyContent: 'center',
                      color: 'white', fontSize: 12, fontWeight: 700,
                    }}>AI</div>
                    <span style={{ fontSize: 14, fontWeight: 600, color: '#1e293b' }}>话术推荐</span>
                    {result.scenario && (
                      <span style={{
                        fontSize: 11, padding: '2px 8px', borderRadius: 4,
                        background: '#fff7ed', color: '#ea580c',
                      }}>
                        {result.scenario}
                      </span>
                    )}
                  </div>

                  {result.opener && (
                    <div style={{
                      background: '#fff7ed', borderRadius: 8, padding: 12, marginBottom: 12,
                      borderLeft: '3px solid #ea580c',
                    }}>
                      <div style={{ fontSize: 12, fontWeight: 600, color: '#9a3412', marginBottom: 4 }}>🎯 开场白</div>
                      <p style={{ fontSize: 14, lineHeight: 1.7, color: '#7c2d12', margin: 0 }}>{result.opener}</p>
                    </div>
                  )}

                  {result.key_points && result.key_points.length > 0 && (
                    <div style={{ marginBottom: 12 }}>
                      <div style={{ fontSize: 12, fontWeight: 600, color: '#64748b', marginBottom: 8 }}>📌 核心要点</div>
                      {result.key_points.map((p, i) => (
                        <div key={i} style={{ fontSize: 13, color: '#334155', marginBottom: 4, lineHeight: 1.6 }}>
                          {i + 1}. {p}
                        </div>
                      ))}
                    </div>
                  )}

                  {result.full_script && (
                    <div style={{
                      background: '#f8fafc', borderRadius: 8, padding: 16, marginBottom: 12,
                      border: '1px solid #f1f5f9',
                    }}>
                      <div style={{ fontSize: 12, fontWeight: 600, color: '#64748b', marginBottom: 8 }}>📝 完整话术</div>
                      <p style={{ fontSize: 14, lineHeight: 1.8, color: '#1e293b', whiteSpace: 'pre-wrap', margin: 0 }}>
                        {result.full_script}
                      </p>
                    </div>
                  )}

                  {result.summary && !result.full_script && (
                    <p style={{ fontSize: 14, lineHeight: 1.7, color: '#1e293b', whiteSpace: 'pre-wrap' }}>
                      {result.summary}
                    </p>
                  )}

                  {result.answer && !result.summary && !result.full_script && (
                    <p style={{ fontSize: 14, lineHeight: 1.7, color: '#1e293b', whiteSpace: 'pre-wrap' }}>
                      {result.answer}
                    </p>
                  )}
                </div>
              )}

              {/* Sources */}
              {result?.sources && result.sources.length > 0 && (
                <div style={{ marginBottom: 16 }}>
                  <div style={{ fontSize: 13, fontWeight: 600, color: '#64748b', marginBottom: 10 }}>
                    📄 原文引用（{result.sources.length} 条）
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {result.sources.map((src: SourceRef, i: number) => (
                      <div key={i} style={{
                        background: 'white', borderRadius: 8, border: '1px solid #e2e8f0', overflow: 'hidden',
                      }}>
                        <button
                          onClick={() => setExpandedSrc(expandedSrc === i ? null : i)}
                          style={{
                            width: '100%', padding: '10px 14px', border: 'none', background: 'transparent',
                            cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 8, textAlign: 'left',
                          }}
                        >
                          <span style={{ fontSize: 13, fontWeight: 500, color: '#1e293b', flex: 1 }}>
                            {src.file} {src.location && `· ${src.location}`}
                          </span>
                          <span style={{ fontSize: 11, color: '#ea580c' }}>{(src.score * 100).toFixed(0)}%</span>
                          <span style={{ fontSize: 12, color: '#94a3b8' }}>{expandedSrc === i ? '▲' : '▼'}</span>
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

              {/* Follow-up bar */}
              {result && (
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
                    style={{
                      flex: 1, padding: '8px 14px', border: '1px solid #e2e8f0',
                      borderRadius: 8, fontSize: 14, outline: 'none',
                    }}
                  />
                  <button
                    onClick={handleFollowUp}
                    disabled={loading || !followUp.trim()}
                    style={{
                      padding: '8px 20px', border: 'none', borderRadius: 8,
                      cursor: loading ? 'wait' : 'pointer',
                      background: loading ? '#94a3b8' : '#ea580c',
                      color: 'white', fontSize: 14, fontWeight: 500,
                    }}
                  >
                    追问
                  </button>
                </div>
              )}

              {/* Empty state */}
              {!result && !loading && (
                <div style={{
                  textAlign: 'center', padding: '60px 20px', color: '#94a3b8',
                }}>
                  <div style={{ fontSize: 48, marginBottom: 12 }}>💬</div>
                  <div style={{ fontSize: 14, fontWeight: 500, marginBottom: 4 }}>输入场景，获取话术建议</div>
                  <div style={{ fontSize: 12 }}>AI 会从话术库中检索并生成专业销售话术</div>
                </div>
              )}

              {loading && (
                <div style={{ textAlign: 'center', padding: '40px', color: '#94a3b8', fontSize: 14 }}>
                  AI 正在检索话术库并生成话术...
                </div>
              )}
            </div>
          </div>
        ) : (
          /* Docs tab — 培训文档 */
          <div style={{ height: '100%', overflow: 'hidden' }}>
            <ScriptsDocView module={MODULE} />
          </div>
        )}
      </div>
    </div>
  );
}
