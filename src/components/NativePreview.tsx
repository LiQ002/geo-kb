/**
 * #4 原生预览组件（Mode B）
 *
 * PDF → 浏览器内置 PDF 查看器 iframe
 * Excel/Word/PPT → Office Online Viewer iframe（需公网可访问，开发环境降级提示）
 * 图片 → 直接 img
 * 文本/Markdown → pre 原文展示
 */
import { useState, useEffect } from 'react';
import { getDocumentFileUrl } from '../api';

interface Props {
  docId: string;
  ext: string;       // 含点号，如 ".pdf"
  filename: string;
}

export default function NativePreview({ docId, ext, filename }: Props) {
  const fileUrl = getDocumentFileUrl(docId);
  const extLower = ext.toLowerCase();

  // PDF：浏览器内置 PDF 查看器
  if (extLower === '.pdf') {
    return (
      <iframe
        src={fileUrl}
        title={filename}
        style={{ width: '100%', height: '70vh', border: '1px solid #e2e8f0', borderRadius: 8 }}
      />
    );
  }

  // 图片
  if (['.png', '.jpg', '.jpeg', '.gif', '.bmp', '.webp'].includes(extLower)) {
    return (
      <div style={{ textAlign: 'center', padding: 16 }}>
        <img src={fileUrl} alt={filename} style={{ maxWidth: '100%', maxHeight: '70vh', borderRadius: 8 }} />
      </div>
    );
  }

  // Excel / Word / PPT：尝试 Office Online Viewer
  if (['.xlsx', '.xls', '.docx', '.doc', '.pptx', '.ppt'].includes(extLower)) {
    return <OfficeOnlinePreview fileUrl={fileUrl} filename={filename} ext={extLower} />;
  }

  // 文本/Markdown/CSV
  return <TextPreview docId={docId} filename={filename} />;
}

/** Office Online Viewer — 需要公网可访问的文件 URL */
function OfficeOnlinePreview({ fileUrl, filename, ext }: { fileUrl: string; filename: string; ext: string }) {
  const [mode, setMode] = useState<'loading' | 'ready' | 'fallback'>('loading');

  useEffect(() => {
    // 检测文件 URL 是否公网可访问
    // 开发环境（localhost）一定不可公网访问，直接走降级
    const isLocalhost = fileUrl.includes('localhost') || fileUrl.includes('127.0.0.1') || fileUrl.includes('0.0.0.0');
    if (isLocalhost) {
      setMode('fallback');
      return;
    }

    // 尝试加载 Office Online Viewer
    setMode('ready');
  }, [fileUrl]);

  if (mode === 'loading') {
    return <div style={{ textAlign: 'center', padding: '40px', color: '#94a3b8' }}>正在加载原生预览...</div>;
  }

  if (mode === 'fallback') {
    return (
      <div style={{
        padding: 24, textAlign: 'center',
        background: '#fef3c7', borderRadius: 8, border: '1px solid #fde68a',
        color: '#92400e', fontSize: 13,
      }}>
        <div style={{ fontSize: 28, marginBottom: 8 }}>🌐</div>
        <div style={{ fontWeight: 600, marginBottom: 6 }}>原生预览需要公网可访问的文件 URL</div>
        <div style={{ fontSize: 12, color: '#b45309', lineHeight: 1.6 }}>
          当前为开发环境（localhost），Office Online Viewer 无法访问本地文件。<br/>
          部署到公网后，Excel/Word/PPT 将自动通过 Office Online Viewer 渲染原始版式。<br/>
          <br/>
          当前可使用「自动排版」模式查看结构化内容，或
          <a href={fileUrl} download={filename} style={{ color: '#2563eb', marginLeft: 4 }}>下载原始文件</a>
        </div>
      </div>
    );
  }

  // ready — 使用 Office Online Viewer
  const viewerUrl = `https://view.officeapps.live.com/op/embed.aspx?src=${encodeURIComponent(fileUrl)}`;
  return (
    <iframe
      src={viewerUrl}
      title={filename}
      style={{ width: '100%', height: '70vh', border: '1px solid #e2e8f0', borderRadius: 8 }}
    />
  );
}

/** 文本类文件直接展示原文 */
function TextPreview({ docId, filename }: { docId: string; filename: string }) {
  const [text, setText] = useState<string>('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      try {
        const resp = await fetch(getDocumentFileUrl(docId));
        const t = await resp.text();
        setText(t);
      } catch {
        setText('加载失败');
      } finally {
        setLoading(false);
      }
    })();
  }, [docId]);

  if (loading) return <div style={{ textAlign: 'center', padding: '40px', color: '#94a3b8' }}>加载中...</div>;

  return (
    <pre style={{
      fontSize: 13, color: '#64748b',
      whiteSpace: 'pre-wrap', lineHeight: 1.6,
      maxHeight: '60vh', overflow: 'auto',
      background: '#f8fafc', padding: 16, borderRadius: 8,
      border: '1px solid #e2e8f0',
    }}>{text}</pre>
  );
}
