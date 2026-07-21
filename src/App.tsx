import { useState } from 'react';
import './index.css';

import IndustryPage from './pages/IndustryPage';
import PricingPage from './pages/PricingPage';
import ProductPage from './pages/ProductPage';
import ServicePage from './pages/ServicePage';
import ScriptsPage from './pages/ScriptsPage';
import CasesPage from './pages/CasesPage';
import MarketingPage from './pages/MarketingPage';
import AdminPage from './pages/AdminPage';
import { ragChat, type RAGResponse } from './api';

type Tab = 'industry' | 'pricing' | 'product' | 'service' | 'scripts' | 'cases' | 'marketing' | 'admin';

const tabs: { id: Tab; label: string; icon: string; desc: string; module: string }[] = [
  { id: 'industry',  label: '行业准入', icon: '🌐', desc: '行业能不能做 · 准入白名单',       module: 'industry_access' },
  { id: 'pricing',   label: '产品报价', icon: '💰', desc: '套餐价格 · 服务内容',             module: 'pricing' },
  { id: 'product',   label: '产品介绍', icon: '📦', desc: '产品功能 · 特点说明',             module: 'product' },
  { id: 'service',   label: '服务流程', icon: '📋', desc: 'SOP · 交付流程',                  module: 'service' },
  { id: 'scripts',   label: '销售话术', icon: '💬', desc: '话术库 · 异议处理 · 快问快答',     module: 'sales' },
  { id: 'cases',     label: '成功案例', icon: '📊', desc: '行业案例 · 效果展示',             module: 'cases' },
  { id: 'marketing', label: '外宣素材', icon: '📢', desc: '宣传文案 · 推广素材',             module: 'marketing' },
];

export default function App() {
  const [activeTab, setActiveTab] = useState<Tab>('industry');
  const [showAdmin, setShowAdmin] = useState(false);
  const [globalSearch, setGlobalSearch] = useState('');
  const [searching, setSearching] = useState(false);
  const [searchResult, setSearchResult] = useState<RAGResponse | null>(null);
  const [followUp, setFollowUp] = useState('');
  const [history, setHistory] = useState<{user: string; assistant: string}[]>([]);

  const currentModule = tabs.find(t => t.id === activeTab)?.module;

  async function handleSearch(query?: string) {
    const q = (query ?? globalSearch).trim();
    if (!q) return;
    setGlobalSearch(q);
    setSearching(true);
    setSearchResult(null);
    try {
      const result = await ragChat(q, currentModule, history);
      setSearchResult(result);
      setHistory(prev => [...prev, { user: q, assistant: result.summary || result.answer || '' }]);
    } catch (e: any) {
      setSearchResult({ answer: `检索失败: ${e?.message}`, sources: [], module: currentModule || null });
    } finally {
      setSearching(false);
    }
  }

  async function handleFollowUp() {
    const q = followUp.trim();
    if (!q) return;
    setFollowUp('');
    setSearching(true);
    try {
      const result = await ragChat(q, currentModule, history);
      setSearchResult(prev => prev ? { ...result, _followUp: true } : result);
      setHistory(prev => [...prev, { user: q, assistant: result.summary || result.answer || '' }]);
    } catch (e: any) {
      setSearchResult({ answer: `追问失败: ${e?.message}`, sources: [], module: currentModule || null });
    } finally {
      setSearching(false);
    }
  }

  function switchTab(tab: Tab) {
    setActiveTab(tab);
    setGlobalSearch('');
    setSearchResult(null);
    setHistory([]);
  }

  if (showAdmin) {
    return <AdminPage onBack={() => setShowAdmin(false)} />;
  }

  const renderPage = () => {
    switch (activeTab) {
      case 'industry':  return <IndustryPage />;
      case 'pricing':   return <PricingPage />;
      case 'product':   return <ProductPage />;
      case 'service':   return <ServicePage />;
      case 'scripts':   return <ScriptsPage />;
      case 'cases':     return <CasesPage />;
      case 'marketing': return <MarketingPage />;
      default: return <IndustryPage />;
    }
  };

  return (
    <div style={{ height: '100vh', display: 'flex', flexDirection: 'column', background: '#f8fafc', fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif' }}>
      {/* Top nav */}
      <div style={{
        background: 'white', borderBottom: '1px solid #e2e8f0',
        display: 'flex', alignItems: 'center', padding: '0 20px', height: 56, flexShrink: 0, gap: 12,
      }}>
        {/* Logo */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginRight: 16 }}>
          <div style={{
            width: 32, height: 32, background: 'linear-gradient(135deg, #2563eb, #7c3aed)',
            borderRadius: 8, display: 'flex', alignItems: 'center', justifyContent: 'center',
            color: 'white', fontSize: 14, fontWeight: 800,
          }}>G</div>
          <div>
            <div style={{ fontSize: 14, fontWeight: 700, color: '#1e293b' }}>GEO知识库</div>
            <div style={{ fontSize: 10, color: '#94a3b8', marginTop: -1 }}>内部使用 · 严禁外泄</div>
          </div>
        </div>

        {/* Tabs */}
        <div style={{ display: 'flex', gap: 2, flex: 1, overflowX: 'auto' }}>
          {tabs.map(tab => (
            <button
              key={tab.id}
              onClick={() => switchTab(tab.id)}
              style={{
                padding: '6px 14px', border: 'none', cursor: 'pointer', borderRadius: 8, fontSize: 13,
                background: activeTab === tab.id ? '#eff6ff' : 'transparent',
                color: activeTab === tab.id ? '#2563eb' : '#4b5563',
                fontWeight: activeTab === tab.id ? 600 : 400,
                display: 'flex', alignItems: 'center', gap: 6,
                whiteSpace: 'nowrap',
              }}
            >
              <span>{tab.icon}</span>
              <span>{tab.label}</span>
            </button>
          ))}
        </div>

        {/* Admin btn */}
        <button
          onClick={() => setShowAdmin(true)}
          style={{
            padding: '6px 14px', border: '1px solid #e2e8f0', borderRadius: 8,
            background: 'white', cursor: 'pointer', fontSize: 13, color: '#6b7280',
            display: 'flex', alignItems: 'center', gap: 6, whiteSpace: 'nowrap',
          }}
        >
          管理后台
        </button>
      </div>

      {/* AI Search Bar */}
      <div style={{
        background: 'white', borderBottom: '1px solid #f1f5f9',
        padding: '10px 20px', display: 'flex', alignItems: 'center', gap: 10, flexShrink: 0,
      }}>
        <span style={{ fontSize: 18 }}>{tabs.find(t => t.id === activeTab)?.icon}</span>
        <div style={{ marginRight: 8 }}>
          <div style={{ fontSize: 14, fontWeight: 600, color: '#1e293b' }}>{tabs.find(t => t.id === activeTab)?.label}</div>
          <div style={{ fontSize: 11, color: '#94a3b8' }}>{tabs.find(t => t.id === activeTab)?.desc}</div>
        </div>
        <div style={{ flex: 1, display: 'flex', gap: 8 }}>
          <input
            type="text"
            value={globalSearch}
            onChange={(e) => setGlobalSearch(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') handleSearch(); }}
            placeholder={`AI 检索 · ${tabs.find(t => t.id === activeTab)?.label}（输入问题，自动向量检索+智能体生成）`}
            style={{
              flex: 1, padding: '8px 14px', border: '1px solid #e2e8f0', borderRadius: 8,
              fontSize: 14, outline: 'none', background: '#f8fafc',
            }}
            onFocus={(e) => { e.target.style.borderColor = '#2563eb'; e.target.style.background = '#fff'; }}
            onBlur={(e) => { e.target.style.borderColor = '#e2e8f0'; e.target.style.background = '#f8fafc'; }}
          />
          <button
            onClick={() => handleSearch()}
            disabled={searching || !globalSearch.trim()}
            style={{
              padding: '8px 20px', border: 'none', borderRadius: 8, cursor: searching ? 'wait' : 'pointer',
              background: searching ? '#94a3b8' : 'linear-gradient(135deg, #2563eb, #7c3aed)',
              color: 'white', fontSize: 14, fontWeight: 500, whiteSpace: 'nowrap',
            }}
          >
            {searching ? 'AI 检索中...' : 'AI 检索'}
          </button>
        </div>
      </div>

      {/* Content */}
      <div style={{ flex: 1, overflow: 'hidden', display: 'flex' }}>
        <div style={{ flex: 1, overflow: 'auto' }}>
          {searchResult ? (
            <SearchResultPanel
              result={searchResult}
              searching={searching}
              followUp={followUp}
              setFollowUp={setFollowUp}
              onFollowUp={handleFollowUp}
              onClear={() => { setSearchResult(null); setGlobalSearch(''); }}
            />
          ) : (
            renderPage()
          )}
        </div>
      </div>
    </div>
  );
}

// ---------- AI 检索结果面板 ----------

function SearchResultPanel({ result, searching, followUp, setFollowUp, onFollowUp, onClear }: {
  result: RAGResponse;
  searching: boolean;
  followUp: string;
  setFollowUp: (v: string) => void;
  onFollowUp: () => void;
  onClear: () => void;
}) {
  return (
    <div style={{ padding: '20px 24px', maxWidth: 1200, margin: '0 auto' }}>
      {/* AI 回答区 */}
      <div style={{
        background: 'white', borderRadius: 12, border: '1px solid #e2e8f0',
        padding: '20px 24px', marginBottom: 16,
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
          <div style={{
            width: 28, height: 28, borderRadius: 8,
            background: 'linear-gradient(135deg, #2563eb, #7c3aed)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            color: 'white', fontSize: 12, fontWeight: 700,
          }}>AI</div>
          <span style={{ fontSize: 14, fontWeight: 600, color: '#1e293b' }}>智能体回答</span>
          {result.fallback && (
            <span style={{
              fontSize: 11, padding: '2px 8px', borderRadius: 4,
              background: '#fef3c7', color: '#92400e',
            }}>降级模式（原始检索）</span>
          )}
        </div>

        {/* 摘要 */}
        {result.summary && (
          <p style={{ fontSize: 14, lineHeight: 1.7, color: '#1e293b', marginBottom: 16 }}>
            {result.summary}
          </p>
        )}

        {/* 结构化内容 */}
        {result.items && result.items.length > 0 && (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: 12, marginBottom: 16 }}>
            {result.items.map((item, i) => (
              <div key={i} style={{
                background: '#f8fafc', borderRadius: 8, padding: 12,
                border: '1px solid #f1f5f9',
              }}>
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

        {result.plans && result.plans.length > 0 && (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))', gap: 12, marginBottom: 16 }}>
            {result.plans.map((plan, i) => (
              <div key={i} style={{ background: '#f8fafc', borderRadius: 8, padding: 16, border: '1px solid #f1f5f9' }}>
                <div style={{ fontSize: 14, fontWeight: 600, color: '#1e293b', marginBottom: 4 }}>{plan.name}</div>
                <div style={{ fontSize: 18, fontWeight: 700, color: '#2563eb', marginBottom: 8 }}>{plan.price}</div>
                {plan.features?.map((f: string, j: number) => (
                  <div key={j} style={{ fontSize: 12, color: '#64748b', marginBottom: 2 }}>· {f}</div>
                ))}
                {plan.suitable_for && <div style={{ fontSize: 12, color: '#2563eb', marginTop: 8 }}>适合：{plan.suitable_for}</div>}
              </div>
            ))}
          </div>
        )}

        {result.steps && result.steps.length > 0 && (
          <div style={{ marginBottom: 16 }}>
            {result.steps.map((step, i) => (
              <div key={i} style={{ display: 'flex', gap: 12, marginBottom: 8 }}>
                <div style={{
                  width: 24, height: 24, borderRadius: '50%', background: '#2563eb',
                  color: 'white', fontSize: 12, fontWeight: 600,
                  display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0,
                }}>{step.step || i + 1}</div>
                <div>
                  <div style={{ fontSize: 14, fontWeight: 500, color: '#1e293b' }}>{step.title}</div>
                  <div style={{ fontSize: 13, color: '#64748b' }}>{step.description}</div>
                </div>
              </div>
            ))}
          </div>
        )}

        {result.full_script && (
          <div style={{
            background: '#f0f9ff', borderRadius: 8, padding: 16, marginBottom: 16,
            border: '1px solid #bae6fd',
          }}>
            <div style={{ fontSize: 13, fontWeight: 600, color: '#0369a1', marginBottom: 8 }}>完整话术</div>
            <p style={{ fontSize: 14, lineHeight: 1.8, color: '#0c4a6e', whiteSpace: 'pre-wrap' }}>{result.full_script}</p>
          </div>
        )}

        {result.features && result.features.length > 0 && (
          <div style={{ marginBottom: 16 }}>
            {result.features.map((f, i) => (
              <div key={i} style={{ fontSize: 13, color: '#1e293b', marginBottom: 4 }}>· {f}</div>
            ))}
          </div>
        )}

        {result.cases && result.cases.length > 0 && (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))', gap: 12, marginBottom: 16 }}>
            {result.cases.map((c, i) => (
              <div key={i} style={{ background: '#f8fafc', borderRadius: 8, padding: 12, border: '1px solid #f1f5f9' }}>
                <div style={{ fontSize: 14, fontWeight: 600, color: '#1e293b' }}>{c.client}</div>
                <div style={{ fontSize: 12, color: '#64748b', marginBottom: 4 }}>{c.industry}</div>
                <div style={{ fontSize: 13, color: '#1e293b' }}>{c.solution}</div>
                <div style={{ fontSize: 12, color: '#16a34a', marginTop: 4 }}>{c.result}</div>
              </div>
            ))}
          </div>
        )}

        {result.answer && !result.summary && (
          <p style={{ fontSize: 14, lineHeight: 1.7, color: '#1e293b', whiteSpace: 'pre-wrap' }}>{result.answer}</p>
        )}

        {/* 引用来源 */}
        {result.sources && result.sources.length > 0 && (
          <div style={{ marginTop: 20, borderTop: '1px solid #f1f5f9', paddingTop: 12 }}>
            <div style={{ fontSize: 12, fontWeight: 600, color: '#64748b', marginBottom: 8 }}>引用来源</div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              {result.sources.map((src, i) => (
                <div key={i} style={{
                  background: '#f8fafc', borderRadius: 6, padding: '6px 10px',
                  border: '1px solid #f1f5f9', fontSize: 12,
                }}>
                  <span style={{ color: '#1e293b', fontWeight: 500 }}>{src.file}</span>
                  {src.location && <span style={{ color: '#64748b' }}> · {src.location}</span>}
                  <span style={{ color: '#2563eb', marginLeft: 6 }}>相似度 {(src.score * 100).toFixed(0)}%</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* 追问栏 */}
      <div style={{
        background: 'white', borderRadius: 12, border: '1px solid #e2e8f0',
        padding: '12px 16px', display: 'flex', gap: 8,
      }}>
        <input
          type="text"
          value={followUp}
          onChange={(e) => setFollowUp(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') onFollowUp(); }}
          placeholder="追问：例如「这个套餐有优惠吗？」「教育行业怎么报价？」"
          style={{
            flex: 1, padding: '8px 14px', border: '1px solid #e2e8f0', borderRadius: 8,
            fontSize: 14, outline: 'none', background: '#f8fafc',
          }}
          onFocus={(e) => { e.target.style.borderColor = '#2563eb'; e.target.style.background = '#fff'; }}
          onBlur={(e) => { e.target.style.borderColor = '#e2e8f0'; e.target.style.background = '#f8fafc'; }}
        />
        <button
          onClick={onFollowUp}
          disabled={searching || !followUp.trim()}
          style={{
            padding: '8px 16px', border: 'none', borderRadius: 8,
            cursor: searching ? 'wait' : 'pointer',
            background: searching ? '#94a3b8' : '#2563eb', color: 'white',
            fontSize: 14, fontWeight: 500,
          }}
        >
          追问
        </button>
        <button
          onClick={onClear}
          style={{
            padding: '8px 16px', border: '1px solid #e2e8f0', borderRadius: 8,
            background: 'white', cursor: 'pointer', fontSize: 14, color: '#64748b',
          }}
        >
          返回浏览
        </button>
      </div>
    </div>
  );
}
