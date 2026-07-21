import { type BlockItem, type RichRun } from '../api';

/**
 * 统一 Blocks 渲染引擎 v2
 * - 支持 rich text runs（加粗/斜体/颜色/字号/超链接/行内代码）
 * - 增强标题层级样式
 * - 增强表格样式（表头/斑马纹/边框/合并单元格）
 * - 图片渲染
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
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      {blocks.map((block, idx) => {
        switch (block.type) {
          case 'heading1':
            return (
              <h1 key={idx} style={{
                fontSize: 22, fontWeight: 700, color: '#0f172a',
                margin: '20px 0 10px', paddingBottom: 6,
                borderBottom: '2px solid #e2e8f0',
              }}>
                <RichText runs={block.runs} fallback={block.text} />
              </h1>
            );
          case 'heading2':
            return (
              <h2 key={idx} style={{
                fontSize: 18, fontWeight: 600, color: '#1e293b',
                margin: '16px 0 8px', paddingLeft: 10,
                borderLeft: '3px solid #3b82f6',
              }}>
                <RichText runs={block.runs} fallback={block.text} />
              </h2>
            );
          case 'heading3':
            return (
              <h3 key={idx} style={{
                fontSize: 15, fontWeight: 600, color: '#334155',
                margin: '12px 0 6px',
              }}>
                <RichText runs={block.runs} fallback={block.text} />
              </h3>
            );
          case 'paragraph':
            return (
              <p key={idx} style={{
                fontSize: 13.5, color: '#475569', lineHeight: 1.85, margin: 0,
              }}>
                <RichText runs={block.runs} fallback={block.text} />
              </p>
            );
          case 'list':
            return (
              <ListBlock key={idx} block={block} />
            );
          case 'divider':
            return <hr key={idx} style={{ border: 'none', borderTop: '1px solid #e2e8f0', margin: '8px 0' }} />;
          case 'image':
            return <ImageBlock key={idx} block={block} />;
          case 'table':
            return <TableBlock key={idx} block={block} editable={editable} onCellEdit={onCellEdit} onAddRow={onAddRow} onDeleteRow={onDeleteRow} onDuplicateRow={onDuplicateRow} />;
          default:
            return null;
        }
      })}
    </div>
  );
}

// ---------- Rich Text 渲染 ----------

function RichText({ runs, fallback }: { runs?: RichRun[]; fallback?: string }) {
  if (!runs || runs.length === 0) {
    return <>{fallback || ''}</>;
  }
  return (
    <>
      {runs.map((run, i) => {
        let style: React.CSSProperties = {};
        if (run.b) style.fontWeight = 700;
        if (run.i) style.fontStyle = 'italic';
        if (run.u) style.textDecoration = 'underline';
        // 颜色处理：DOCX 颜色可能是 "FF0000" 或 "#FF0000"，统一加 #
        if (run.c) {
          let color = run.c;
          if (!color.startsWith('#') && !color.startsWith('rgb')) {
            color = '#' + color;
          }
          style.color = color;
        }
        if (run.s) style.fontSize = run.s + 'px';

        if (run.href) {
          return (
            <a key={i} href={run.href} target="_blank" rel="noopener noreferrer"
              style={{ ...style, color: style.color || '#2563eb', textDecoration: 'underline' }}>
              {run.t}
            </a>
          );
        }
        if (run.code) {
          return (
            <code key={i} style={{
              ...style,
              background: '#f1f5f9', padding: '2px 6px', borderRadius: 4,
              fontSize: '12px', fontFamily: 'monospace', color: '#dc2626',
            }}>
              {run.t}
            </code>
          );
        }
        return <span key={i} style={style}>{run.t}</span>;
      })}
    </>
  );
}

// ---------- 列表渲染 ----------

function ListBlock({ block }: { block: BlockItem }) {
  const items = block.items || [];
  const runsItems = block.runs_items || [];
  const isOrdered = block.list_type === 'ol';

  if (isOrdered) {
    return (
      <ol key="ol" style={{ fontSize: 13.5, color: '#475569', lineHeight: 1.85, paddingLeft: 22, margin: 0 }}>
        {items.map((item, i) => (
          <li key={i} style={{ marginBottom: 3 }}>
            {runsItems[i] ? <RichText runs={runsItems[i]} fallback={item} /> : item}
          </li>
        ))}
      </ol>
    );
  }
  return (
    <ul key="ul" style={{ fontSize: 13.5, color: '#475569', lineHeight: 1.85, paddingLeft: 22, margin: 0, listStyleType: 'disc' }}>
      {items.map((item, i) => (
        <li key={i} style={{ marginBottom: 3 }}>
          {runsItems[i] ? <RichText runs={runsItems[i]} fallback={item} /> : item}
        </li>
      ))}
    </ul>
  );
}

// ---------- 图片渲染 ----------

function ImageBlock({ block }: { block: BlockItem }) {
  if (block.scanned) {
    return (
      <div style={{
        padding: '12px 14px', background: '#fef2f2', borderRadius: 8,
        fontSize: 13, color: '#991b1b', border: '1px solid #fecaca',
        display: 'flex', alignItems: 'flex-start', gap: 8,
      }}>
        <span style={{ fontSize: 16, lineHeight: '20px' }}>📷</span>
        <div>
          <div style={{ fontWeight: 500, marginBottom: 2 }}>扫描版 PDF · 仅支持原图浏览</div>
          <div style={{ fontSize: 12, color: '#b91c1c' }}>{block.note || '未检测到文字层，不做 OCR。'}</div>
        </div>
      </div>
    );
  }

  if (block.src) {
    return (
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        <img
          src={block.src}
          alt={block.filename || block.note || ''}
          loading="lazy"
          style={{
            maxWidth: 400, maxHeight: 300, borderRadius: 8,
            border: '1px solid #e2e8f0', cursor: 'pointer',
          }}
          onClick={(e) => {
            const el = e.target as HTMLImageElement;
            const isFull = el.dataset.full === '1';
            if (isFull) {
              el.style.maxWidth = '400px'; el.style.maxHeight = '300px'; el.dataset.full = '0';
            } else {
              el.style.maxWidth = '100%'; el.style.maxHeight = 'none'; el.dataset.full = '1';
            }
          }}
        />
        {block.note && <div style={{ fontSize: 11, color: '#94a3b8', width: '100%' }}>{block.note}</div>}
      </div>
    );
  }

  // 无 src 的图片标记
  return (
    <div style={{
      padding: 8, background: '#fffbeb', borderRadius: 6,
      fontSize: 12, color: '#92400e', border: '1px solid #fde68a',
    }}>
      {block.note || `[图片: ${block.name || ''}]`}
    </div>
  );
}

// ---------- 表格渲染 ----------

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
    <div style={{ overflowX: 'auto', borderRadius: 8, border: '1px solid #e2e8f0' }}>
      <table style={{
        width: '100%', borderCollapse: 'collapse', fontSize: 12.5,
      }}>
        <tbody>
          {data.map((row: any[], ri: number) => (
            <tr key={ri} style={{
              borderBottom: '1px solid #f1f5f9',
              background: ri === 0 ? '#f8fafc' : (ri % 2 === 0 ? '#fafbfc' : 'transparent'),
            }}>
              {row.map((cell: any, ci: number) => {
                if (!cell || cell.hidden) return null;
                const val = typeof cell === 'string' ? cell : (cell.val || '');
                const cellStyle: React.CSSProperties = {
                  padding: '7px 12px',
                  border: '1px solid #f1f5f9',
                };
                if (typeof cell === 'object') {
                  if (cell.bg_color) cellStyle.background = cell.bg_color;
                  if (cell.font_color) cellStyle.color = cell.font_color;
                  if (cell.bold) cellStyle.fontWeight = 700;
                  if (cell.font_size) cellStyle.fontSize = cell.font_size;
                }
                const isHeader = ri === 0;
                if (isHeader) {
                  cellStyle.background = cellStyle.background || '#f1f5f9';
                  cellStyle.fontWeight = 700;
                  cellStyle.color = '#1e293b';
                }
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
                        style={{
                          width: '100%', border: 'none', background: 'transparent',
                          fontSize: 'inherit', color: 'inherit', fontWeight: 'inherit',
                          outline: 'none', padding: 0,
                        }}
                      />
                    ) : hyperlink ? (
                      <a href={hyperlink} target="_blank" rel="noopener noreferrer"
                        style={{ color: '#2563eb', textDecoration: 'underline' }}>
                        {val || '链接'}
                      </a>
                    ) : (typeof cell === 'object' && cell.runs) ? (
                      <RichText runs={cell.runs} fallback={val} />
                    ) : (
                      val || '—'
                    )}
                  </td>
                );
              })}
              {editable && (
                <td style={{
                  padding: '4px 6px', border: '1px solid #f1f5f9',
                  background: '#fafbfc', whiteSpace: 'nowrap', textAlign: 'center',
                }}>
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
          <button onClick={() => onAddRow(sheetIdx, data.length - 1)}
            style={{
              padding: '6px 14px', border: '1px solid #bbf7d0', borderRadius: 6,
              background: '#f0fdf4', cursor: 'pointer', fontSize: 12, color: '#16a34a',
            }}>+ 在末尾新增行</button>
        </div>
      )}
      {block.has_images && (
        <div style={{ marginTop: 8 }}>
          {block.image_srcs && block.image_srcs.length > 0 ? (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {block.image_srcs.map((src, i) => (
                <img key={i} src={src} alt={`图片${i+1}`} loading="lazy"
                  style={{
                    maxWidth: 150, maxHeight: 120, borderRadius: 4,
                    border: '1px solid #e2e8f0', cursor: 'pointer',
                  }}
                  onClick={(e) => {
                    const el = e.target as HTMLImageElement;
                    const exp = el.style.maxWidth === '100%';
                    el.style.maxWidth = exp ? '150px' : '100%';
                    el.style.maxHeight = exp ? '120px' : 'none';
                  }}
                />
              ))}
              <div style={{ fontSize: 11, color: '#94a3b8', alignSelf: 'center' }}>
                此工作表包含 {block.image_srcs.length} 张内嵌图片（点击放大）
              </div>
            </div>
          ) : (
            <div style={{
              padding: 8, background: '#fffbeb', borderRadius: 6,
              fontSize: 12, color: '#92400e',
            }}>
              此工作表包含 {block.image_count || 0} 张内嵌图片
            </div>
          )}
        </div>
      )}
    </div>
  );
}
