import { useState, useEffect } from 'react';
import { getIframeUrlsPublic } from '../api';

const TOOL_META = [
  {
    id: 'geoanalyze',
    label: 'AI可见度分析报告',
    desc: '生成AI可见度分析报告，提供详细的品牌在AI搜索中的可见度数据和优化建议。',
    icon: '📊',
    color: '#7c3aed',
  },
  {
    id: 'geotool',
    label: 'AI可见度免费诊断',
    desc: '快速诊断品牌在AI搜索中的可见度，区分B2C和B2B场景，给出基础优化方向。',
    icon: '🔍',
    color: '#2563eb',
  },
];

/**
 * OverseasDiagnosisPage — 出海GEO 售前诊断页面
 *
 * iframe URL 从后端配置读取（管理后台可修改）
 */
export default function OverseasDiagnosisPage() {
  const [activeTool, setActiveTool] = useState<string | null>(null);
  const [iframeUrls, setIframeUrls] = useState<{ geoanalyze: string; geotool: string }>({
    geoanalyze: '',
    geotool: '',
  });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    getIframeUrlsPublic()
      .then(setIframeUrls)
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const tools = TOOL_META.map(t => ({
    ...t,
    url: (iframeUrls as any)[t.id] || '',
  }));

  const currentTool = tools.find(t => t.id === activeTool);

  if (currentTool && currentTool.url) {
    return (
      <div style={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
        <div style={{
          padding: '10px 20px',
          background: 'white', borderBottom: '1px solid #e2e8f0',
          display: 'flex', alignItems: 'center', gap: 12, flexShrink: 0,
        }}>
          <button
            onClick={() => setActiveTool(null)}
            style={{
              padding: '5px 12px', border: '1px solid #e2e8f0', borderRadius: 6,
              background: 'white', cursor: 'pointer', fontSize: 13, color: '#6b7280',
              display: 'flex', alignItems: 'center', gap: 4,
            }}
          >
            ← 返回工具列表
          </button>
          <span style={{ fontSize: 14, fontWeight: 600, color: '#1e293b' }}>
            {currentTool.icon} {currentTool.label}
          </span>
          <a
            href={currentTool.url}
            target="_blank"
            rel="noreferrer"
            style={{
              marginLeft: 'auto', fontSize: 12, color: currentTool.color,
              textDecoration: 'none', display: 'flex', alignItems: 'center', gap: 3,
            }}
          >
            在新窗口打开 ↗
          </a>
        </div>

        <div style={{ flex: 1, position: 'relative', overflow: 'hidden' }}>
          <iframe
            src={currentTool.url}
            title={currentTool.label}
            style={{
              width: '100%', height: '100%', border: 'none',
              display: 'block',
            }}
            sandbox="allow-scripts allow-forms allow-popups"
          />
        </div>
      </div>
    );
  }

  if (loading) {
    return (
      <div style={{ height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#94a3b8', fontSize: 14 }}>
        加载中...
      </div>
    );
  }

  return (
    <div style={{ height: '100%', overflow: 'auto', background: '#faf5ff' }}>
      <div style={{ maxWidth: 900, margin: '0 auto', padding: '40px 24px' }}>
        <div style={{ textAlign: 'center', marginBottom: 40 }}>
          <div style={{
            display: 'inline-flex', alignItems: 'center', gap: 8,
            background: 'white', padding: '6px 16px', borderRadius: 20,
            border: '1px solid #e9d5ff', marginBottom: 16,
          }}>
            <span style={{
              background: '#7c3aed', color: 'white',
              padding: '2px 8px', borderRadius: 10, fontSize: 11, fontWeight: 600,
            }}>出海GEO</span>
            <span style={{ fontSize: 12, color: '#6b7280' }}>售前诊断工具</span>
          </div>
          <h1 style={{ fontSize: 24, fontWeight: 700, color: '#1e293b', marginBottom: 8 }}>
            AI 可见度诊断工具
          </h1>
          <p style={{ fontSize: 14, color: '#6b7280', maxWidth: 600, margin: '0 auto' }}>
            选择下方工具进行品牌AI可见度分析。这些工具由外部提供，在页面内嵌入使用。
          </p>
        </div>

        <div style={{
          display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(380px, 1fr))',
          gap: 20,
        }}>
          {tools.map(tool => (
            <div
              key={tool.id}
              onClick={() => setActiveTool(tool.id)}
              style={{
                background: 'white', borderRadius: 16, padding: 28,
                border: '1px solid #e9d5ff', cursor: 'pointer',
                transition: 'all 0.2s',
                display: 'flex', flexDirection: 'column', gap: 12,
              }}
              onMouseEnter={e => {
                e.currentTarget.style.boxShadow = '0 8px 24px rgba(124,58,237,0.12)';
                e.currentTarget.style.transform = 'translateY(-2px)';
              }}
              onMouseLeave={e => {
                e.currentTarget.style.boxShadow = 'none';
                e.currentTarget.style.transform = 'translateY(0)';
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <div style={{
                  width: 48, height: 48, borderRadius: 12,
                  background: `${tool.color}15`,
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  fontSize: 24,
                }}>{tool.icon}</div>
                <div>
                  <div style={{ fontSize: 16, fontWeight: 600, color: '#1e293b' }}>
                    {tool.label}
                  </div>
                  <div style={{ fontSize: 12, color: tool.color, marginTop: 2 }}>
                    {tool.url ? tool.url.replace('https://', '') : '未配置'}
                  </div>
                </div>
              </div>
              <p style={{ fontSize: 13, color: '#6b7280', lineHeight: 1.6, margin: 0 }}>
                {tool.desc}
              </p>
              <div style={{
                marginTop: 'auto', display: 'flex', alignItems: 'center', gap: 6,
                fontSize: 13, color: tool.color, fontWeight: 500,
              }}>
                <span>点击使用</span>
                <span>→</span>
              </div>
            </div>
          ))}
        </div>

        <div style={{
          marginTop: 32, padding: '16px 20px', background: 'white',
          borderRadius: 12, border: '1px solid #e9d5ff',
          fontSize: 13, color: '#6b7280', lineHeight: 1.7,
        }}>
          <strong style={{ color: '#1e293b' }}>使用说明：</strong>
          点击工具卡片后在页面内直接使用。如果工具加载异常，可点击"在新窗口打开"跳转使用。
          这些工具为外部服务，数据安全由各工具方负责。
        </div>
      </div>
    </div>
  );
}
