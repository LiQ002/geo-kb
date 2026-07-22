import { useState, useEffect, useMemo } from 'react';
import { ragChat, type RAGResponse, getMarketingMaterials, type MarketingMaterial } from '../api';
import ModuleBrowseView from '../components/ModuleBrowseView';

const MODULE = 'marketing';

export default function MarketingPage() {
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<RAGResponse | null>(null);
  const [viewMode, setViewMode] = useState<'cards' | 'browse'>('cards');
  const [materials, setMaterials] = useState<MarketingMaterial[]>([]);
  const [materialsLoading, setMaterialsLoading] = useState(true);
  const [selectedMaterial, setSelectedMaterial] = useState<MarketingMaterial | null>(null);
  const [filterProduct, setFilterProduct] = useState('');
  const [filterType, setFilterType] = useState('');
  const [searchText, setSearchText] = useState('');
  const [copied, setCopied] = useState(false);

  // 加载素材卡片数据
  useEffect(() => {
    setMaterialsLoading(true);
    getMarketingMaterials('domestic')
      .then(data => { setMaterials(data); setMaterialsLoading(false); })
      .catch(() => { setMaterials([]); setMaterialsLoading(false); });
  }, []);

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

  // 筛选
  const filteredMaterials = useMemo(() => {
    return materials.filter(m => {
      if (filterProduct && m.product && !m.product.includes(filterProduct)) return false;
      if (filterType && m.type && !m.type.includes(filterType)) return false;
      if (searchText) {
        const text = `${m.intro} ${m.copy_text} ${m.type} ${m.product}`.toLowerCase();
        if (!text.includes(searchText.toLowerCase())) return false;
      }
      return true;
    });
  }, [materials, filterProduct, filterType, searchText]);

  // 产品和类型选项
  const productOptions = useMemo(() => {
    const set = new Set(materials.map(m => m.product).filter(Boolean));
    return Array.from(set);
  }, [materials]);

  const typeOptions = useMemo(() => {
    const set = new Set(materials.map(m => m.type).filter(Boolean));
    return Array.from(set);
  }, [materials]);

  // 复制文案
  function copyText(text: string) {
    navigator.clipboard.writeText(text).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  }

  // 如果有 AI 搜索结果，显示结果
  if (result) {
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
      </div>
    );
  }

  // 素材详情弹窗
  if (selectedMaterial) {
    const link = selectedMaterial.link;
    const isImage = selectedMaterial.type && (selectedMaterial.type.includes('图片') || selectedMaterial.type.includes('海报') || selectedMaterial.type.includes('图'));
    const isVideo = selectedMaterial.type && selectedMaterial.type.includes('视频');

    return (
      <div style={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
        <div style={{
          padding: '10px 24px', background: 'white', borderBottom: '1px solid #e2e8f0',
          display: 'flex', alignItems: 'center', gap: 12, flexShrink: 0,
        }}>
          <button onClick={() => setSelectedMaterial(null)}
            style={{ padding: '6px 14px', border: '1px solid #e2e8f0', borderRadius: 6, background: 'white', cursor: 'pointer', fontSize: 13, color: '#6b7280' }}>
            ← 返回列表
          </button>
          <span style={{ fontSize: 14, fontWeight: 600, color: '#1e293b' }}>{selectedMaterial.intro || '素材详情'}</span>
        </div>

        <div style={{ flex: 1, overflow: 'auto', padding: '24px', display: 'flex', gap: 24 }}>
          {/* 左侧预览 */}
          <div style={{ flex: '1 1 60%', display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{
              background: 'white', borderRadius: 12, border: '1px solid #e2e8f0',
              padding: 20, display: 'flex', flexDirection: 'column', gap: 16,
            }}>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                {selectedMaterial.type && (
                  <span style={{ fontSize: 11, padding: '3px 10px', borderRadius: 4, background: '#fef2f2', color: '#dc2626', fontWeight: 500 }}>
                    {selectedMaterial.type}
                  </span>
                )}
                {selectedMaterial.product && (
                  <span style={{ fontSize: 11, padding: '3px 10px', borderRadius: 4, background: '#eff6ff', color: '#2563eb' }}>
                    {selectedMaterial.product}
                  </span>
                )}
                {selectedMaterial.version && (
                  <span style={{ fontSize: 11, padding: '3px 10px', borderRadius: 4, background: '#f1f5f9', color: '#64748b' }}>
                    {selectedMaterial.version}
                  </span>
                )}
              </div>

              <h3 style={{ fontSize: 16, fontWeight: 600, color: '#1e293b', margin: 0 }}>
                {selectedMaterial.intro || '(无标题)'}
              </h3>

              {selectedMaterial.upload_date && (
                <div style={{ fontSize: 12, color: '#94a3b8' }}>上传日期: {selectedMaterial.upload_date}</div>
              )}

              {/* 素材链接预览 */}
              {link && (
                <div style={{
                  background: '#f8fafc', borderRadius: 8, padding: 16,
                  border: '1px solid #e2e8f0',
                }}>
                  <div style={{ fontSize: 12, color: '#64748b', marginBottom: 8 }}>素材链接</div>
                  {isImage ? (
                    <img src={link} alt={selectedMaterial.intro} style={{ maxWidth: '100%', borderRadius: 8 }} onError={e => { e.currentTarget.style.display = 'none'; }} />
                  ) : isVideo ? (
                    <video src={link} controls style={{ maxWidth: '100%', borderRadius: 8 }} />
                  ) : (
                    <a href={link} target="_blank" rel="noreferrer" style={{ color: '#2563eb', fontSize: 13, wordBreak: 'break-all' }}>
                      {link}
                    </a>
                  )}
                </div>
              )}

              <a href={link} target="_blank" rel="noreferrer"
                style={{
                  display: 'inline-block', padding: '8px 20px', borderRadius: 8,
                  background: '#dc2626', color: 'white', fontSize: 13, fontWeight: 500,
                  textDecoration: 'none', textAlign: 'center',
                }}>
                打开原始素材 ↗
              </a>
            </div>
          </div>

          {/* 右侧文案 */}
          <div style={{ flex: '1 1 35%', display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{
              background: 'white', borderRadius: 12, border: '1px solid #e2e8f0',
              padding: 20, display: 'flex', flexDirection: 'column', gap: 12,
            }}>
              <div style={{ fontSize: 14, fontWeight: 600, color: '#1e293b' }}>外宣文案</div>
              {selectedMaterial.copy_text ? (
                <>
                  <div style={{
                    background: '#fef2f2', borderRadius: 8, padding: 14,
                    fontSize: 14, lineHeight: 1.7, color: '#374151',
                    whiteSpace: 'pre-wrap', border: '1px solid #fecaca',
                  }}>
                    {selectedMaterial.copy_text}
                  </div>
                  <button onClick={() => copyText(selectedMaterial.copy_text)}
                    style={{
                      padding: '8px 16px', borderRadius: 8, border: 'none',
                      background: copied ? '#16a34a' : '#dc2626', color: 'white',
                      fontSize: 13, fontWeight: 500, cursor: 'pointer',
                    }}>
                    {copied ? '已复制!' : '复制文案'}
                  </button>
                </>
              ) : (
                <div style={{ fontSize: 13, color: '#94a3b8', padding: 20, textAlign: 'center' }}>
                  此素材暂无外宣文案
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }

  // 主页：AI搜索 + 卡片/浏览切换
  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
      {/* AI 搜索栏 */}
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
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          {suggestions.map(s => (
            <button key={s} onClick={() => search(s)}
              style={{ padding: '4px 12px', border: '1px solid #e2e8f0', borderRadius: 16, background: 'white', cursor: 'pointer', fontSize: 12, color: '#64748b' }}>{s}</button>
          ))}
          <div style={{ flex: 1 }} />
          {/* 视图切换 */}
          <div style={{ display: 'flex', gap: 2, background: '#f1f5f9', borderRadius: 6, padding: 2 }}>
            <button onClick={() => setViewMode('cards')}
              style={{
                padding: '4px 12px', border: 'none', borderRadius: 5, fontSize: 12,
                background: viewMode === 'cards' ? 'white' : 'transparent', color: viewMode === 'cards' ? '#dc2626' : '#64748b',
                fontWeight: viewMode === 'cards' ? 600 : 400, cursor: 'pointer',
              }}>素材卡片</button>
            <button onClick={() => setViewMode('browse')}
              style={{
                padding: '4px 12px', border: 'none', borderRadius: 5, fontSize: 12,
                background: viewMode === 'browse' ? 'white' : 'transparent', color: viewMode === 'browse' ? '#dc2626' : '#64748b',
                fontWeight: viewMode === 'browse' ? 600 : 400, cursor: 'pointer',
              }}>文件浏览</button>
          </div>
        </div>
      </div>

      {/* 内容区 */}
      {viewMode === 'browse' ? (
        <div style={{ flex: 1, overflow: 'hidden' }}>
          <ModuleBrowseView module={MODULE} />
        </div>
      ) : (
        <div style={{ flex: 1, overflow: 'auto', padding: '16px 24px 24px' }}>
          <div style={{ maxWidth: 1200, margin: '0 auto' }}>
            {/* 筛选栏 */}
            <div style={{
              display: 'flex', gap: 12, marginBottom: 16, flexWrap: 'wrap',
              padding: '12px 16px', background: 'white', borderRadius: 8, border: '1px solid #e2e8f0',
            }}>
              {productOptions.length > 0 && (
                <select value={filterProduct} onChange={e => setFilterProduct(e.target.value)}
                  style={{ padding: '6px 12px', border: '1px solid #e2e8f0', borderRadius: 6, fontSize: 13, outline: 'none' }}>
                  <option value="">全部产品</option>
                  {productOptions.map(p => <option key={p} value={p}>{p}</option>)}
                </select>
              )}
              {typeOptions.length > 0 && (
                <select value={filterType} onChange={e => setFilterType(e.target.value)}
                  style={{ padding: '6px 12px', border: '1px solid #e2e8f0', borderRadius: 6, fontSize: 13, outline: 'none' }}>
                  <option value="">全部类型</option>
                  {typeOptions.map(t => <option key={t} value={t}>{t}</option>)}
                </select>
              )}
              <input type="text" value={searchText} onChange={e => setSearchText(e.target.value)}
                placeholder="搜索素材..."
                style={{ flex: 1, minWidth: 180, padding: '6px 12px', border: '1px solid #e2e8f0', borderRadius: 6, fontSize: 13, outline: 'none' }} />
              <span style={{ fontSize: 12, color: '#94a3b8', display: 'flex', alignItems: 'center' }}>
                {filteredMaterials.length} 条素材
              </span>
            </div>

            {/* 卡片网格 */}
            {materialsLoading ? (
              <div style={{ padding: 48, textAlign: 'center', color: '#94a3b8', fontSize: 14 }}>加载中...</div>
            ) : filteredMaterials.length === 0 ? (
              <div style={{
                textAlign: 'center', padding: '48px 24px', background: 'white',
                borderRadius: 12, border: '1px solid #e2e8f0', color: '#94a3b8',
              }}>
                <div style={{ fontSize: 32, marginBottom: 8 }}>📢</div>
                <div style={{ fontSize: 14, marginBottom: 4 }}>暂无外宣素材</div>
                <div style={{ fontSize: 12, color: '#94a3b8' }}>
                  请前往「管理后台」上传外宣素材 Excel 文件
                </div>
                <div style={{ fontSize: 11, color: '#cbd5e1', marginTop: 8 }}>
                  文件需包含列: 上传日期 / 所属产品 / 产品版本 / 素材介绍 / 素材类型 / 外宣素材(链接) / 外宣文案
                </div>
              </div>
            ) : (
              <div style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))',
                gap: 14,
              }}>
                {filteredMaterials.map((m, i) => {
                  const isImage = m.type && (m.type.includes('图片') || m.type.includes('海报'));
                  const isVideo = m.type && m.type.includes('视频');
                  return (
                    <div key={i} onClick={() => setSelectedMaterial(m)}
                      style={{
                        background: 'white', borderRadius: 10, border: '1px solid #e2e8f0',
                        cursor: 'pointer', overflow: 'hidden', transition: 'all 0.15s',
                        display: 'flex', flexDirection: 'column',
                      }}
                      onMouseEnter={e => {
                        e.currentTarget.style.borderColor = '#dc2626';
                        e.currentTarget.style.boxShadow = '0 4px 12px rgba(220,38,38,0.1)';
                      }}
                      onMouseLeave={e => {
                        e.currentTarget.style.borderColor = '#e2e8f0';
                        e.currentTarget.style.boxShadow = 'none';
                      }}
                    >
                      {/* 缩略图区域 */}
                      <div style={{
                        height: 140, background: '#f8fafc',
                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                        overflow: 'hidden', position: 'relative',
                      }}>
                        {isImage && m.link ? (
                          <img src={m.link} alt={m.intro} style={{ maxWidth: '100%', maxHeight: '100%', objectFit: 'contain' }}
                            onError={e => {
                              const img = e.currentTarget;
                              img.style.display = 'none';
                              const parent = img.parentElement;
                              if (parent) {
                                parent.textContent = '';
                                const span = document.createElement('span');
                                span.style.fontSize = '32px';
                                span.textContent = '🖼️';
                                parent.appendChild(span);
                              }
                            }} />
                        ) : isVideo ? (
                          <span style={{ fontSize: 32 }}>🎬</span>
                        ) : (
                          <span style={{ fontSize: 32 }}>📄</span>
                        )}
                        {/* 类型标签 */}
                        {m.type && (
                          <span style={{
                            position: 'absolute', top: 8, right: 8,
                            background: 'rgba(220,38,38,0.9)', color: 'white',
                            padding: '2px 8px', borderRadius: 4, fontSize: 10, fontWeight: 500,
                          }}>{m.type}</span>
                        )}
                      </div>
                      {/* 信息区域 */}
                      <div style={{ padding: '12px 14px', display: 'flex', flexDirection: 'column', gap: 6 }}>
                        <div style={{
                          fontSize: 13, fontWeight: 600, color: '#1e293b', lineHeight: 1.4,
                          display: '-webkit-box', WebkitLineClamp: 2,
                          WebkitBoxOrient: 'vertical', overflow: 'hidden',
                        }}>{m.intro || '(无标题)'}</div>
                        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                          {m.product && (
                            <span style={{ fontSize: 10, padding: '1px 6px', borderRadius: 3, background: '#eff6ff', color: '#2563eb' }}>
                              {m.product}
                            </span>
                          )}
                          {m.version && (
                            <span style={{ fontSize: 10, padding: '1px 6px', borderRadius: 3, background: '#f1f5f9', color: '#64748b' }}>
                              {m.version}
                            </span>
                          )}
                        </div>
                        {m.copy_text && (
                          <div style={{
                            fontSize: 11, color: '#64748b', lineHeight: 1.5,
                            display: '-webkit-box', WebkitLineClamp: 2,
                            WebkitBoxOrient: 'vertical', overflow: 'hidden',
                          }}>{m.copy_text}</div>
                        )}
                        <div style={{ fontSize: 11, color: '#94a3b8' }}>
                          {m.upload_date || '—'}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
