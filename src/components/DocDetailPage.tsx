import { useState, useEffect } from 'react';
import { getDocumentFileUrl } from '../api';

interface Props {
  docId: string;
  filename: string;
  ext: string;       // 含点号，如 ".pdf"
  onBack: () => void;
}

/**
 * 文档详情页 — 全屏原生预览
 *
 * 所有文件格式统一用 iframe 渲染原始文件：
 * - PDF/图片/TXT/MD/CSV → 浏览器原生可渲染，iframe 直接展示
 * - Excel/Word/PPT → 浏览器原生无法渲染，下载文件打开
 *   （开发环境不走 Office Online Viewer，公网部署后可用）
 *
 * 不做任何文字提取、排版重组，保持原始格式。
 */
export default function DocDetailPage({ docId, filename, ext, onBack }: Props) {
  const fileUrl = getDocumentFileUrl(docId);
  const extLower = ext.toLowerCase();

  // 浏览器原生可渲染的格式
  const nativeRenderable = ['.pdf', '.txt', '.md', '.csv', '.png', '.jpg', '.jpeg', '.gif', '.svg', '.webp'];
  // Office 格式：浏览器原生无法渲染
  const officeExt = ['.xlsx', '.xls', '.docx', '.doc', '.pptx', '.ppt'];

  useEffect(() => {
    // 滚动到顶部
    window.scrollTo(0, 0);
  }, [docId]);

  const isNative = nativeRenderable.includes(extLower);
  const isOffice = officeExt.includes(extLower);
  const fileSize = 0; // 不显示文件大小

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
            {extUpper(ext)} 格式 · 原始预览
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

      {/* 内容区 — 全屏 iframe */}
      <div style={{ flex: 1, overflow: 'hidden', padding: 0 }}>
        {isNative ? (
          <iframe
            src={fileUrl}
            title={filename}
            style={{ width: '100%', height: '100%', border: 'none' }}
          />
        ) : isOffice ? (
          <div style={{
            display: 'flex', flexDirection: 'column',
            alignItems: 'center', justifyContent: 'center',
            height: '100%', padding: 40, gap: 16,
          }}>
            <div style={{
              width: 64, height: 64, borderRadius: 16,
              background: officeIconBg(extLower),
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              fontSize: 28,
            }}>{officeIcon(extLower)}</div>
            <div style={{ fontSize: 16, fontWeight: 600, color: '#1e293b' }}>
              {filename}
            </div>
            <div style={{
              fontSize: 13, color: '#64748b', textAlign: 'center',
              maxWidth: 480, lineHeight: 1.8,
            }}>
              此文件为 {extUpper(ext)} 格式，浏览器无法直接渲染原始版式。<br/>
              点击下方按钮下载文件，使用 Excel/Word/PowerPoint 打开查看完整内容。
            </div>
            <a
              href={fileUrl}
              download={filename}
              style={{
                padding: '10px 28px', border: 'none',
                borderRadius: 10, cursor: 'pointer',
                background: '#2563eb', color: 'white',
                fontSize: 14, fontWeight: 600,
                textDecoration: 'none',
                display: 'flex', alignItems: 'center', gap: 8,
              }}
            >
              <span style={{ fontSize: 16 }}>⬇</span>
              <span>下载文件</span>
            </a>
          </div>
        ) : (
          // 未知格式，尝试 iframe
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

function officeIcon(ext: string): string {
  if (ext.includes('xls')) return '📊';
  if (ext.includes('doc')) return '📘';
  if (ext.includes('ppt')) return '📗';
  return '📄';
}

function officeIconBg(ext: string): string {
  if (ext.includes('xls')) return '#f0fdf4';
  if (ext.includes('doc')) return '#eff6ff';
  if (ext.includes('ppt')) return '#fffbeb';
  return '#f8fafc';
}
