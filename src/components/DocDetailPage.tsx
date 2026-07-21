import { useState, useEffect, lazy, Suspense } from 'react';
import {
  getDocumentFileUrl,
  getDocumentContent,
  type DocContent,
  type BlockItem,
} from '../api';
import { BlocksRenderer } from './BlocksRenderer';

// Excel 预览器（后端解析 + HTML 表格渲染）
const ExcelPreviewWrapper = lazy(() => import('./ExcelPreviewWrapper'));

interface Props {
  docId: string;
  filename: string;
  ext: string;       // 含点号，如 ".pdf"
  onBack: () => void;
}

/**
 * 文档详情页 — 全屏预览
 *
 * 渲染策略：
 * - PDF → iframe 原生渲染（浏览器内置 PDF 查看器）
 * - 图片 → 直接 img 标签
 * - Excel/Word/MD/TXT/CSV → 调 /content API 获取结构化数据，用 BlocksRenderer 渲染表格和文本
 *   （浏览器无法原生渲染 Office 格式，但后端已解析出表格数据，可直接在页面展示）
 * - 其他未知格式 → iframe 尝试
 */
export default function DocDetailPage({ docId, filename, ext, onBack }: Props) {
  const fileUrl = getDocumentFileUrl(docId);
  const extLower = ext.toLowerCase();

  // 浏览器原生可渲染的格式
  const nativeRenderable = ['.pdf', '.png', '.jpg', '.jpeg', '.gif', '.svg', '.webp'];
  // Excel 格式 — 用 Univer 渲染
  const excelExt = ['.xlsx', '.xls', '.csv'];
  // 需要走后端解析的结构化格式
  const structuredExt = ['.docx', '.doc', '.md', '.txt'];

  const [content, setContent] = useState<DocContent | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isNative = nativeRenderable.includes(extLower);
  const isExcel = excelExt.includes(extLower);
  const isStructured = structuredExt.includes(extLower);
  const blocks = content?.blocks || [];

  useEffect(() => {
    window.scrollTo(0, 0);
    if (isStructured) {
      setLoading(true);
      setError(null);
      getDocumentContent(docId)
        .then(data => {
          setContent(data);
          setLoading(false);
        })
        .catch(err => {
          setError(err?.message || '加载失败');
          setLoading(false);
        });
    }
  }, [docId, isStructured]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', background: '#f8fafc' }}>
      {/* 顶部导航条 */}
      <div style={{
        display: 'flex', alignItems: 'center', gap: 12,
        padding: '10px 20px', background: 'white',
        borderBottom: '1px solid #e2e8f0', flexShrink: 0,
      }}>
        <button
          onClick={onBack}
          style={{
            display: 'flex', alignItems: 'center', gap: 6,
            padding: '6px 12px', border: '1px solid #e2e8f0',
            borderRadius: 8, background: 'white', cursor: 'pointer',
            fontSize: 13, color: '#475569', fontWeight: 500,
          }}
        >
          <span style={{ fontSize: 16 }}>←</span>
          <span>返回列表</span>
        </button>

        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{
            fontSize: 14, fontWeight: 600, color: '#1e293b',
            whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
          }}>{filename}</div>
          <div style={{ fontSize: 11, color: '#94a3b8' }}>
            {extUpper(ext)} 格式
            {isStructured && content ? ` · ${blocks.length} 个内容块` : ' · 原始预览'}
          </div>
        </div>

        <a
          href={fileUrl}
          download={filename}
          style={{
            padding: '6px 12px', border: '1px solid #e2e8f0',
            borderRadius: 8, background: 'white', cursor: 'pointer',
            fontSize: 13, color: '#475569', textDecoration: 'none',
            display: 'flex', alignItems: 'center', gap: 6,
          }}
        >
          <span style={{ fontSize: 14 }}>⬇</span>
          <span>下载</span>
        </a>
      </div>

      {/* 内容区 */}
      <div style={{ flex: 1, overflow: 'auto', padding: 0 }}>
        {isNative ? (
          /* PDF/图片 → iframe 原生渲染 */
          <iframe
            src={fileUrl}
            title={filename}
            style={{ width: '100%', height: '100%', border: 'none' }}
          />
        ) : isExcel ? (
          /* Excel → 轻量级 canvas 预览器 */
          <Suspense fallback={
            <div style={{ padding: 40, textAlign: 'center', color: '#94a3b8', fontSize: 14 }}>
              正在加载表格预览器...
            </div>
          }>
            <ExcelPreviewWrapper fileUrl={fileUrl} docId={docId} />
          </Suspense>
        ) : isStructured ? (
          /* Word/MD/TXT → 后端解析的结构化内容渲染 */
          loading ? (
            <div style={{ padding: 40, textAlign: 'center', color: '#94a3b8', fontSize: 14 }}>
              正在解析文件内容...
            </div>
          ) : error ? (
            <div style={{ padding: 40, textAlign: 'center', color: '#dc2626', fontSize: 14 }}>
              加载失败：{error}
            </div>
          ) : content?.preview_only ? (
            /* preview_only 模式（PDF/PPT 跳过解析），走 iframe */
            <iframe
              src={fileUrl}
              title={filename}
              style={{ width: '100%', height: '100%', border: 'none' }}
            />
          ) : blocks.length > 0 ? (
            /* 有结构化 blocks 数据，用 BlocksRenderer 渲染 */
            <div style={{ padding: '20px 24px', maxWidth: 1400, margin: '0 auto' }}>
              <BlocksRenderer blocks={blocks} />
            </div>
          ) : content?.text ? (
            /* 纯文本兜底 */
            <div style={{ padding: '20px 24px', maxWidth: 1000, margin: '0 auto' }}>
              <pre style={{
                whiteSpace: 'pre-wrap', wordBreak: 'break-all',
                fontSize: 13, lineHeight: 1.8, color: '#1e293b',
                fontFamily: 'inherit',
              }}>{content.text}</pre>
            </div>
          ) : (
            /* 无内容兜底 → iframe */
            <iframe
              src={fileUrl}
              title={filename}
              style={{ width: '100%', height: '100%', border: 'none' }}
            />
          )
        ) : (
          /* 未知格式，尝试 iframe */
          <iframe
            src={fileUrl}
            title={filename}
            style={{ width: '100%', height: '100%', border: 'none' }}
          />
        )}
      </div>
    </div>
  );
}

function extUpper(ext: string): string {
  return ext.replace('.', '').toUpperCase();
}
