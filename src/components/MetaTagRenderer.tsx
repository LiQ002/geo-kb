import React from 'react';

/**
 * AI 回答元标记渲染器
 * 把 [URL:地址 文字] 转为可点击链接
 * 把 [IMAGE:路径] 转为图片占位符
 */

/**
 * 渲染带元标记的文本为 React 节点
 * 支持 [URL:地址 文字] 和 [IMAGE:路径] 两种标记
 */
export function renderMetaTags(text: string): React.ReactNode {
  if (!text) return null;

  const parts: React.ReactNode[] = [];
  let remaining = text;
  let keyIdx = 0;

  while (remaining) {
    // 查找 [URL: 开头
    const urlIdx = remaining.indexOf('[URL:');
    const imgIdx = remaining.indexOf('[IMAGE:');

    // 找最近的标记
    let nearestIdx = -1;
    let isUrl = false;
    if (urlIdx >= 0 && (imgIdx < 0 || urlIdx < imgIdx)) {
      nearestIdx = urlIdx;
      isUrl = true;
    } else if (imgIdx >= 0) {
      nearestIdx = imgIdx;
      isUrl = false;
    }

    if (nearestIdx < 0) {
      // 没有标记了，直接输出剩余文本
      parts.push(<span key={keyIdx++}>{remaining}</span>);
      break;
    }

    // 输出标记前的文本
    if (nearestIdx > 0) {
      parts.push(<span key={keyIdx++}>{remaining.substring(0, nearestIdx)}</span>);
    }

    if (isUrl) {
      // [URL:地址 文字] 或 [URL:地址]
      const closeIdx = remaining.indexOf(']', nearestIdx);
      if (closeIdx < 0) {
        parts.push(<span key={keyIdx++}>{remaining.substring(nearestIdx)}</span>);
        break;
      }
      const tagContent = remaining.substring(nearestIdx + 5, closeIdx).trim();
      const spaceIdx = tagContent.indexOf(' ');
      const url = spaceIdx >= 0 ? tagContent.substring(0, spaceIdx).trim() : tagContent;
      const linkText = spaceIdx >= 0 ? tagContent.substring(spaceIdx + 1).trim() : url;
      parts.push(
        <a key={keyIdx++} href={url} target="_blank" rel="noopener noreferrer" style={{ color: '#2563eb', textDecoration: 'underline' }}>
          {linkText}
        </a>
      );
      remaining = remaining.substring(closeIdx + 1);
    } else {
      // [IMAGE:路径]
      const closeIdx = remaining.indexOf(']', nearestIdx);
      if (closeIdx < 0) {
        parts.push(<span key={keyIdx++}>{remaining.substring(nearestIdx)}</span>);
        break;
      }
      const imgPath = remaining.substring(nearestIdx + 7, closeIdx).trim();
      parts.push(
        <span key={keyIdx++} style={{ display: 'inline-block', padding: '2px 8px', background: '#f0fdf4', border: '1px solid #bbf7d0', borderRadius: 4, fontSize: 12, color: '#16a34a', margin: '0 2px' }}>
          [图片: {imgPath.split(':').pop() || imgPath}]
        </span>
      );
      remaining = remaining.substring(closeIdx + 1);
    }
  }

  return <>{parts}</>;
}
