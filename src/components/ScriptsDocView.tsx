import { useState, useEffect } from 'react';
import {
  getModuleDocuments,
  getDocumentContent,
  getDocumentFileUrl,
  type ModuleDocInfo,
  type DocContent,
} from '../api';
import { BlocksRenderer } from './BlocksRenderer';

interface Props {
  module: string;
}

/**
 * 话术资料目录式浏览器
 * 左侧：文件列表（目录式）
 * 右侧：选中文件的完整内容预览
 */
export default function ScriptsDocView({ module }: Props) {
  const [docs, setDocs] = useState<ModuleDocInfo[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedDoc, setSelectedDoc] = useState<ModuleDocInfo | null>(null);
  const [content, setContent] = useState<DocContent | null>(null);
  const [contentLoading, setContentLoading] = useState(false);

  useEffect(() => {
    async function load() {
      setLoading(true);
      try {
        const result = await getModuleDocuments(module);
        setDocs(result);
        if (result.length > 0) {
          handleSelectDoc(result[0]);
        }
      } catch {
        setDocs([]);
      } finally {
        setLoading(false);
      }
    }
    load();
  }, [module]);

  async function handleSelectDoc(doc: ModuleDocInfo) {
    setSelectedDoc(doc);
    setContent(null);
    setContentLoading(true);
    try {
      const c = await getDocumentContent(doc.doc_id);
      setContent(c);
    } catch {
      setContent(null);
    } finally {
      setContentLoading(false);
    }
  }

  function getFileIcon(ext: string): string {
    const e = ext.toLowerCase();
    if (e === '.pdf') return '📕';
    if (e === '.xlsx' || e === '.xls') return '📊';
    if (e === '.docx') return '📘';
    if (e === '.pptx') return '📗';
    if (e === '.md') return '📝';
    if (e === '.txt') return '📄';
    if (e === '.png' || e === '.jpg' || e === '.jpeg') return '🖼️';
    return '📄';
  }

  // 判断内容是 PDF/图片（iframe 预览）还是结构化（BlocksRenderer 渲染）
  const ext = selectedDoc?.ext.toLowerCase() || '';
  const isNative = ['.pdf', '.png', '.jpg', '.jpeg', '.gif', '.svg', '.webp'].includes(ext);
  const blocks = content?.blocks || [];

  if (loading) {
    return (
      <div style={{ height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#94a3b8', fontSize: 14 }}>
        加载中...
      </div>
    );
  }

  if (docs.length === 0) {
    return (
      <div style={{ height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', flexDirection: 'column', gap: 8, color: '#94a3b8' }}>
        <div style={{ fontSize: 36 }}>📂</div>
        <div style={{ fontSize: 14 }}>此模块暂无话术资料</div>
        <div style={{ fontSize: 12 }}>请前往管理后台上传文档</div>
      </div>
    );
  }

  return (
    <div style={{ height: '100%', display: 'flex' }}>
      {/* 左侧文件列表 */}
      <div style={{
        width: 280, minWidth: 280, background: 'white',
        borderRight: '1px solid #e2e8f0', display: 'flex', flexDirection: 'column',
        overflow: 'hidden',
      }}>
        {/* 头部 */}
        <div style={{
          padding: '12px 16px', borderBottom: '1px solid #f1f5f9',
          flexShrink: 0,
        }}>
          <div style={{ fontSize: 13, fontWeight: 600, color: '#1e293b', display: 'flex', alignItems: 'center', gap: 6 }}>
            <span style={{ fontSize: 16 }}>📁</span>
            <span>话术资料目录</span>
          </div>
          <div style={{ fontSize: 11, color: '#94a3b8', marginTop: 2 }}>
            共 {docs.length} 个文档
          </div>
        </div>

        {/* 文件列表 */}
        <div style={{ flex: 1, overflow: 'auto', padding: '4px 0' }}>
          {docs.map(doc => {
            const isActive = selectedDoc?.doc_id === doc.doc_id;
            const icon = getFileIcon(doc.ext);
            return (
              <div
                key={doc.doc_id}
                onClick={() => handleSelectDoc(doc)}
                style={{
                  padding: '10px 16px', cursor: 'pointer',
                  background: isActive ? '#ecfeff' : 'transparent',
                  borderLeft: isActive ? '3px solid #0891b2' : '3px solid transparent',
                  transition: 'background 0.15s',
                  display: 'flex', alignItems: 'flex-start', gap: 10,
                }}
                onMouseEnter={(e) => {
                  if (!isActive) e.currentTarget.style.background = '#f8fafc';
                }}
                onMouseLeave={(e) => {
                  if (!isActive) e.currentTarget.style.background = 'transparent';
                }}
              >
                <span style={{ fontSize: 20, flexShrink: 0, marginTop: 1 }}>{icon}</span>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{
                    fontSize: 13, fontWeight: isActive ? 600 : 400,
                    color: isActive ? '#0891b2' : '#334155',
                    lineHeight: 1.4,
                    wordBreak: 'break-all',
                  }}>{doc.filename}</div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 3 }}>
                    <span style={{
                      fontSize: 10, padding: '1px 6px', borderRadius: 3,
                      background: '#f1f5f9', color: '#64748b',
                    }}>{doc.ext.toUpperCase().replace('.', '')}</span>
                    <span style={{ fontSize: 11, color: '#94a3b8' }}>
                      {(doc.size / 1024).toFixed(0)} KB
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* 底部下载按钮 */}
        {selectedDoc && (
          <div style={{ padding: '8px 16px', borderTop: '1px solid #f1f5f9', flexShrink: 0 }}>
            <a
              href={getDocumentFileUrl(selectedDoc.doc_id)}
              download={selectedDoc.filename}
              style={{
                display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6,
                padding: '6px 12px', border: '1px solid #e2e8f0', borderRadius: 6,
                background: 'white', cursor: 'pointer',
                fontSize: 12, color: '#64748b', textDecoration: 'none',
              }}
            >
              <span>⬇</span>
              <span>下载当前文件</span>
            </a>
          </div>
        )}
      </div>

      {/* 右侧内容预览 */}
      <div style={{ flex: 1, overflow: 'auto', background: '#f8fafc' }}>
        {selectedDoc ? (
          <div style={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
            {/* 文件标题栏 */}
            <div style={{
              padding: '10px 20px', background: 'white',
              borderBottom: '1px solid #e2e8f0', flexShrink: 0,
              display: 'flex', alignItems: 'center', gap: 8,
            }}>
              <span style={{ fontSize: 18 }}>{getFileIcon(ext)}</span>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{
                  fontSize: 14, fontWeight: 600, color: '#1e293b',
                  whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
                }}>{selectedDoc.filename}</div>
                <div style={{ fontSize: 11, color: '#94a3b8' }}>
                  {ext.toUpperCase().replace('.', '')} 格式
                  {blocks.length > 0 && ` · ${blocks.length} 个内容块`}
                </div>
              </div>
            </div>

            {/* 内容区 */}
            <div style={{ flex: 1, overflow: 'auto', padding: 0 }}>
              {contentLoading ? (
                <div style={{ padding: 40, textAlign: 'center', color: '#94a3b8', fontSize: 14 }}>
                  正在解析文件内容...
                </div>
              ) : isNative ? (
                /* PDF/图片 → iframe 原生预览 */
                <iframe
                  src={getDocumentFileUrl(selectedDoc.doc_id)}
                  title={selectedDoc.filename}
                  style={{ width: '100%', height: '100%', border: 'none' }}
                />
              ) : blocks.length > 0 ? (
                /* 结构化 blocks 渲染 */
                <div style={{ padding: '16px 24px', maxWidth: 1200, margin: '0 auto' }}>
                  <BlocksRenderer blocks={blocks} />
                </div>
              ) : content?.text ? (
                /* 纯文本 */
                <div style={{ padding: '16px 24px', maxWidth: 1000, margin: '0 auto' }}>
                  <pre style={{
                    whiteSpace: 'pre-wrap', wordBreak: 'break-all',
                    fontSize: 13, lineHeight: 1.8, color: '#1e293b',
                    fontFamily: 'inherit',
                  }}>{content.text}</pre>
                </div>
              ) : content?.preview_only ? (
                <iframe
                  src={getDocumentFileUrl(selectedDoc.doc_id)}
                  title={selectedDoc.filename}
                  style={{ width: '100%', height: '100%', border: 'none' }}
                />
              ) : (
                <div style={{ padding: 40, textAlign: 'center', color: '#94a3b8', fontSize: 14 }}>
                  无法预览此文件
                </div>
              )}
            </div>
          </div>
        ) : (
          <div style={{ height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', flexDirection: 'column', gap: 8, color: '#94a3b8' }}>
            <div style={{ fontSize: 36 }}>📄</div>
            <div style={{ fontSize: 14 }}>从左侧选择文件查看内容</div>
          </div>
        )}
      </div>
    </div>
  );
}
