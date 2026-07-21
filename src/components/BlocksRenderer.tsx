import { type BlockItem } from '../api';

/**
 * 统一 Blocks 渲染引擎
 * 一套渲染逻辑吃所有文件格式：heading/paragraph/table/image/list/divider
 */

export function BlocksRenderer({ blocks, editable, onCellEdit, onAddRow, onDeleteRow, onDuplicateRow }: {
  blocks: BlockItem[];
  editable?: boolean;
  onCellEdit?: (sheetIdx: number, rowIdx: number, colIdx: number, value: string) => void;
  onAddRow?: (sheetIdx: number, afterRowIdx: number) => void;
  onDeleteRow?: (sheetIdx: number, rowIdx: number) => void;
  onDuplicateRow?: (sheetIdx: number, rowIdx: number) => void;
}) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      {blocks.map((block, idx) => {
        switch (block.type) {
          case 'heading1':
            return <h1 key={idx} style={{ fontSize: 19, fontWeight: 500, color: '#1e293b', margin: '16px 0 8px' }}>{block.text}</h1>;
          case 'heading2':
            return <h2 key={idx} style={{ fontSize: 17, fontWeight: 500, color: '#1e293b', margin: '14px 0 6px' }}>{block.text}</h2>;
          case 'heading3':
            return <h3 key={idx} style={{ fontSize: 15, fontWeight: 500, color: '#334155', margin: '12px 0 4px' }}>{block.text}</h3>;
          case 'paragraph':
            return <p key={idx} style={{ fontSize: 13, color: '#475569', lineHeight: 1.7, margin: 0 }}>{block.text}</p>;
          case 'list':
            return (
              <ul key={idx} style={{ fontSize: 13, color: '#475569', lineHeight: 1.7, paddingLeft: 20, margin: 0 }}>
                {block.items?.map((item, i) => <li key={i} style={{ marginBottom: 2 }}>{item}</li>)}
              </ul>
            );
          case 'divider':
            return <hr key={idx} style={{ border: 'none', borderTop: '1px solid #e2e8f0', margin: '8px 0' }} />;
          case 'image':
            if (block.scanned) {
              return (
                <div key={idx} style={{ padding: '12px 14px', background: '#fef2f2', borderRadius: 8, fontSize: 13, color: '#991b1b', border: '1px solid #fecaca', display: 'flex', alignItems: 'flex-start', gap: 8 }}>
                  <span style={{ fontSize: 16, lineHeight: '20px' }}>📷</span>
                  <div>
                    <div style={{ fontWeight: 500, marginBottom: 2 }}>扫描版 PDF · 仅支持原图浏览</div>
                    <div style={{ fontSize: 12, color: '#b91c1c' }}>{block.note || '未检测到文字层，不做 OCR。'}</div>
                  </div>
                </div>
              );
            }
            // #6 如果有 src，展示提取出来的真实图片
            if (block.src) {
              return (
                <div key={idx} style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                  <img
                    src={block.src}
                    alt={block.filename || block.note || ''}
                    loading="lazy"
                    style={{ maxWidth: 260, maxHeight: 200, borderRadius: 6, border: '1px solid #e2e8f0', cursor: 'pointer' }}
                    onClick={(e) => {
                      const el = e.target as HTMLImageElement;
                      const isFull = el.dataset.full === '1';
                      if (isFull) { el.style.maxWidth = '260px'; el.style.maxHeight = '200px'; el.dataset.full = '0'; }
                      else { el.style.maxWidth = '100%'; el.style.maxHeight = 'none'; el.dataset.full = '1'; }
                    }}
                  />
                  {block.note && <div style={{ fontSize: 11, color: '#94a3b8', width: '100%' }}>{block.note}</div>}
                </div>
              );
            }
            return (
              <div key={idx} style={{ padding: 8, background: '#fffbeb', borderRadius: 6, fontSize: 12, color: '#92400e', border: '1px solid #fde68a' }}>
                {block.note || `[图片: ${block.name || ''}]`}
              </div>
            );
          case 'table':
            return <TableBlock key={idx} block={block} editable={editable} onCellEdit={onCellEdit} onAddRow={onAddRow} onDeleteRow={onDeleteRow} onDuplicateRow={onDuplicateRow} />;
          default:
            return null;
        }
      })}
    </div>
  );
}

function TableBlock({ block, editable, onCellEdit, onAddRow, onDeleteRow, onDuplicateRow }: {
  block: BlockItem;
  editable?: boolean;
  onCellEdit?: (sheetIdx: number, rowIdx: number, colIdx: number, value: string) => void;
  onAddRow?: (sheetIdx: number, afterRowIdx: number) => void;
  onDeleteRow?: (sheetIdx: number, rowIdx: number) => void;
  onDuplicateRow?: (sheetIdx: number, rowIdx: number) => void;
}) {
  const data = block.data || [];
  const sheetIdx = block.sheet_index || 0;

  return (
    <div style={{ overflowX: 'auto' }}>
      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12, border: '1px solid #e2e8f0' }}>
        <tbody>
          {data.map((row: any[], ri: number) => (
            <tr key={ri} style={{ borderBottom: '1px solid #f1f5f9', background: ri === 0 ? '#f8fafc' : 'transparent' }}>
              {row.map((cell: any, ci: number) => {
                if (!cell || cell.hidden) return null;
                const val = typeof cell === 'string' ? cell : (cell.val || '');
                const cellStyle: React.CSSProperties = { padding: '6px 10px', border: '1px solid #f1f5f9' };
                if (typeof cell === 'object') {
                  if (cell.bg_color) cellStyle.background = cell.bg_color;
                  if (cell.font_color) cellStyle.color = cell.font_color;
                  if (cell.bold) cellStyle.fontWeight = 700;
                  if (cell.font_size) cellStyle.fontSize = cell.font_size;
                }
                const isHeader = ri === 0;
                if (isHeader) { cellStyle.background = cellStyle.background || '#f8fafc'; cellStyle.fontWeight = 700; }
                const rowSpan = typeof cell === 'object' ? cell.rowspan : undefined;
                const colSpan = typeof cell === 'object' ? cell.colspan : undefined;
                const hyperlink = typeof cell === 'object' ? cell.hyperlink : undefined;

                return (
                  <td key={ci} style={cellStyle} rowSpan={rowSpan} colSpan={colSpan}>
                    {editable && onCellEdit ? (
                      <input
                        type="text"
                        value={val}
                        onChange={(e) => onCellEdit(sheetIdx, ri, ci, e.target.value)}
                        style={{ width: '100%', border: 'none', background: 'transparent', fontSize: 'inherit', color: 'inherit', fontWeight: 'inherit', outline: 'none', padding: 0 }}
                      />
                    ) : hyperlink ? (
                      <a href={hyperlink} target="_blank" rel="noopener noreferrer" style={{ color: '#2563eb', textDecoration: 'underline' }}>{val || '链接'}</a>
                    ) : (
                      val || '—'
                    )}
                  </td>
                );
              })}
              {editable && (
                <td style={{ padding: '4px 6px', border: '1px solid #f1f5f9', background: '#fafbfc', whiteSpace: 'nowrap', textAlign: 'center' }}>
                  {onAddRow && <button title="在下方新增行" onClick={() => onAddRow(sheetIdx, ri)} style={{ border: 'none', background: 'transparent', cursor: 'pointer', fontSize: 14, color: '#16a34a', padding: '0 3px' }}>+</button>}
                  {onDuplicateRow && <button title="复制此行" onClick={() => onDuplicateRow(sheetIdx, ri)} style={{ border: 'none', background: 'transparent', cursor: 'pointer', fontSize: 12, color: '#2563eb', padding: '0 3px' }}>o</button>}
                  {onDeleteRow && <button title="删除此行" onClick={() => onDeleteRow(sheetIdx, ri)} style={{ border: 'none', background: 'transparent', cursor: 'pointer', fontSize: 14, color: '#dc2626', padding: '0 3px' }}>x</button>}
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
      {editable && onAddRow && (
        <div style={{ marginTop: 8 }}>
          <button onClick={() => onAddRow(sheetIdx, data.length - 1)} style={{ padding: '6px 14px', border: '1px solid #bbf7d0', borderRadius: 6, background: '#f0fdf4', cursor: 'pointer', fontSize: 12, color: '#16a34a' }}>+ 在末尾新增行</button>
        </div>
      )}
      {block.has_images && (
        <div style={{ marginTop: 8 }}>
          {block.image_srcs && block.image_srcs.length > 0 ? (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {block.image_srcs.map((src, i) => (
                <img key={i} src={src} alt={`图片${i+1}`} loading="lazy"
                  style={{ maxWidth: 120, maxHeight: 100, borderRadius: 4, border: '1px solid #e2e8f0', cursor: 'pointer' }}
                  onClick={(e) => { const el = e.target as HTMLImageElement; const exp = el.style.maxWidth === '100%'; el.style.maxWidth = exp ? '120px' : '100%'; el.style.maxHeight = exp ? '100px' : 'none'; }}
                />
              ))}
              <div style={{ fontSize: 11, color: '#94a3b8', alignSelf: 'center' }}>此工作表包含 {block.image_srcs.length} 张内嵌图片（点击放大）</div>
            </div>
          ) : (
            <div style={{ padding: 8, background: '#fffbeb', borderRadius: 6, fontSize: 12, color: '#92400e' }}>
              此工作表包含 {block.image_count || 0} 张内嵌图片
            </div>
          )}
        </div>
      )}
    </div>
  );
}
