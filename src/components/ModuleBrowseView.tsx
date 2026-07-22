import { useState, useEffect } from 'react';
import {
  getModuleDocuments,
  type ModuleDocInfo,
} from '../api';
import DocDetailPage from './DocDetailPage';

const MODULE_THEME: Record<string, { color: string; bg: string; icon: string }> = {
  pricing:   { color: '#16a34a', bg: '#f0fdf4', icon: '💰' },
  product:   { color: '#9333ea', bg: '#faf5ff', icon: '📦' },
  service:   { color: '#ea580c', bg: '#fff7ed', icon: '📋' },
  sales:     { color: '#0891b2', bg: '#ecfeff', icon: '💬' },
  cases:     { color: '#ca8a04', bg: '#fffbeb', icon: '📊' },
  marketing: { color: '#dc2626', bg: '#fef2f2', icon: '📢' },
  // 出海GEO
  overseas_industry_access: { color: '#7c3aed', bg: '#faf5ff', icon: '🌐' },
  overseas_pricing:         { color: '#7c3aed', bg: '#faf5ff', icon: '💰' },
  overseas_product:         { color: '#7c3aed', bg: '#faf5ff', icon: '📦' },
  overseas_service:         { color: '#7c3aed', bg: '#faf5ff', icon: '📋' },
  overseas_cases:           { color: '#7c3aed', bg: '#faf5ff', icon: '📊' },
  overseas_marketing:       { color: '#7c3aed', bg: '#faf5ff', icon: '📢' },
};

interface Props {
  module: string;
}

export default function ModuleBrowseView({ module }: Props) {
  const [docs, setDocs] = useState<ModuleDocInfo[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedDoc, setSelectedDoc] = useState<ModuleDocInfo | null>(null);

  const theme = MODULE_THEME[module] || { color: '#2563eb', bg: '#eff6ff', icon: '📄' };

  useEffect(() => {
    async function load() {
      setLoading(true);
      try {
        const result = await getModuleDocuments(module);
        setDocs(result);
      } catch {
        setDocs([]);
      } finally {
        setLoading(false);
      }
    }
    load();
  }, [module]);

  // 如果选中了文档，进入全屏详情页
  if (selectedDoc) {
    return (
      <div style={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
        <DocDetailPage
          docId={selectedDoc.doc_id}
          filename={selectedDoc.filename}
          ext={selectedDoc.ext}
          onBack={() => setSelectedDoc(null)}
        />
      </div>
    );
  }

  if (loading) {
    return (
      <div style={{ padding: '24px', textAlign: 'center', color: '#94a3b8', fontSize: 14 }}>
        加载中...
      </div>
    );
  }

  return (
    <div style={{ padding: '20px 24px', maxWidth: 1200, margin: '0 auto' }}>
      {/* 头部说明 */}
      <div style={{
        display: 'flex', alignItems: 'center', gap: 12, marginBottom: 16,
        padding: '16px 20px', borderRadius: 12,
        background: theme.bg, border: `1px solid ${theme.color}22`,
      }}>
        <div style={{
          width: 40, height: 40, borderRadius: 10,
          background: theme.color, color: 'white',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          fontSize: 20, flexShrink: 0,
        }}>{theme.icon}</div>
        <div>
          <div style={{ fontSize: 15, fontWeight: 600, color: '#1e293b' }}>资料库浏览</div>
          <div style={{ fontSize: 12, color: '#64748b' }}>
            共 {docs.length} 个文档 · 点击文件名查看完整内容
          </div>
        </div>
      </div>

      {/* 文档列表 */}
      {docs.length === 0 ? (
        <div style={{
          textAlign: 'center', padding: '48px 24px',
          background: 'white', borderRadius: 12, border: '1px solid #e2e8f0',
          color: '#94a3b8',
        }}>
          <div style={{ fontSize: 32, marginBottom: 8 }}>{theme.icon}</div>
          <div style={{ fontSize: 14, marginBottom: 4 }}>此模块暂无资料</div>
          <div style={{ fontSize: 12, color: '#94a3b8' }}>
            请前往「管理后台」上传对应模块的文档文件
          </div>
        </div>
      ) : (
        <div style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))',
          gap: 12,
        }}>
          {docs.map(doc => {
            const ext = doc.ext.toLowerCase();
            const fileIcon = ext === '.pdf' ? '📕' : ext === '.xlsx' || ext === '.xls' ? '📊' :
              ext === '.docx' ? '📘' : ext === '.pptx' ? '📗' :
              ext === '.png' || ext === '.jpg' || ext === '.jpeg' ? '🖼️' :
              ext === '.md' ? '📝' : ext === '.txt' ? '📄' : '📄';
            const isPreviewOnly = doc.chunks === 0 || (doc as any).preview_only;

            return (
              <div
                key={doc.doc_id}
                onClick={() => setSelectedDoc(doc)}
                style={{
                  background: 'white', borderRadius: 10,
                  border: '1px solid #e2e8f0', cursor: 'pointer',
                  padding: '16px 18px', transition: 'all 0.15s',
                  display: 'flex', flexDirection: 'column', gap: 8,
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.borderColor = theme.color;
                  e.currentTarget.style.boxShadow = `0 2px 8px ${theme.color}22`;
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.borderColor = '#e2e8f0';
                  e.currentTarget.style.boxShadow = 'none';
                }}
              >
                {/* 文件图标 + 名称 */}
                <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10 }}>
                  <span style={{ fontSize: 28, flexShrink: 0 }}>{fileIcon}</span>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{
                      fontSize: 13, fontWeight: 600, color: '#1e293b',
                      lineHeight: 1.4,
                      display: '-webkit-box',
                      WebkitLineClamp: 2,
                      WebkitBoxOrient: 'vertical',
                      overflow: 'hidden',
                    }}>{doc.filename}</div>
                  </div>
                </div>

                {/* 文件信息 */}
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <span style={{
                    fontSize: 10, padding: '2px 8px', borderRadius: 4,
                    background: theme.bg, color: theme.color, fontWeight: 500,
                  }}>{ext.toUpperCase().replace('.', '')}</span>
                  <span style={{ fontSize: 11, color: '#94a3b8' }}>
                    {(doc.size / 1024).toFixed(1)} KB
                  </span>
                  {isPreviewOnly ? (
                    <span style={{
                      fontSize: 10, padding: '2px 8px', borderRadius: 4,
                      background: '#fef3c7', color: '#d97706', fontWeight: 500,
                    }}>仅预览</span>
                  ) : (
                    <span style={{
                      fontSize: 10, padding: '2px 8px', borderRadius: 4,
                      background: '#f0fdf4', color: '#16a34a', fontWeight: 500,
                    }}>{doc.chunks} 分块</span>
                  )}
                </div>

                {/* 操作提示 */}
                <div style={{
                  fontSize: 12, color: theme.color, fontWeight: 500,
                  display: 'flex', alignItems: 'center', gap: 4,
                }}>
                  <span>点击查看完整内容</span>
                  <span>→</span>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
