import { useState, useEffect } from 'react';
import {
  getDocumentContent,
  type DocContent,
  type DocContentSheet,
  type MergedRange,
} from '../api';

/**
 * ExcelPreviewWrapper — Excel 文件预览组件
 *
 * 直接使用后端 openpyxl 解析的表格数据（值、合并单元格、单元格样式），
 * 渲染为 HTML <table>，不依赖第三方 canvas 渲染库。
 *
 * 支持 .xlsx / .xls / .csv 格式
 */

interface Props {
  fileUrl: string;
  docId: string;
}

/** ARGB 颜色转 CSS 颜色（FF4E83FD → #4E83FD） */
function argbToCss(argb: string): string | undefined {
  if (!argb || typeof argb !== 'string') return undefined;
  if (argb.length === 8) {
    const rgb = argb.slice(2);
    return `#${rgb}`;
  }
  if (argb.startsWith('#')) return argb;
  if (argb.length === 6) return `#${argb}`;
  return undefined;
}

interface CellSpan {
  colspan?: number;
  rowspan?: number;
  isCovered?: boolean;
}

function buildSpanMap(mergedRanges: MergedRange[]): Map<string, CellSpan> {
  const map = new Map<string, CellSpan>();
  for (const mr of mergedRanges) {
    const minR = mr.min_row;
    const maxR = mr.max_row;
    const minC = mr.min_col;
    const maxC = mr.max_col;
    const colspan = maxC - minC + 1;
    const rowspan = maxR - minR + 1;

    const key = `${minR}_${minC}`;
    map.set(key, { colspan: colspan > 1 ? colspan : undefined, rowspan: rowspan > 1 ? rowspan : undefined });

    for (let r = minR; r <= maxR; r++) {
      for (let c = minC; c <= maxC; c++) {
        if (r === minR && c === minC) continue;
        map.set(`${r}_${c}`, { isCovered: true });
      }
    }
  }
  return map;
}

function SheetView({ sheet, sheetIndex }: { sheet: DocContentSheet; sheetIndex: number }) {
  const rows = sheet.rows || [];
  const mergedRanges = (Array.isArray(sheet.merged_cells) ? sheet.merged_cells : []) as MergedRange[];
  const cellInfo = sheet.cell_info || {};
  const colWidths = sheet.col_widths || [];

  const spanMap = buildSpanMap(mergedRanges);
  const maxCol = sheet.col_count || (rows.length > 0 ? Math.max(...rows.map(r => r.length)) : 0);

  let maxRow = rows.length;
  for (const mr of mergedRanges) {
    if (mr.max_row > maxRow) maxRow = mr.max_row;
  }

  return (
    <div style={{ marginBottom: 24 }}>
      <div style={{
        fontSize: 14, fontWeight: 600, color: '#1e293b',
        marginBottom: 10, paddingBottom: 8,
        borderBottom: '2px solid #e2e8f0',
        display: 'flex', alignItems: 'center', gap: 8,
      }}>
        <span style={{
          background: '#eef2ff', color: '#4f46e5',
          padding: '2px 10px', borderRadius: 10,
          fontSize: 11, fontWeight: 500,
        }}>Sheet {sheetIndex + 1}</span>
        <span>{sheet.name}</span>
        <span style={{ fontSize: 11, color: '#94a3b8', fontWeight: 400 }}>
          {sheet.row_count} 行 × {sheet.col_count} 列
        </span>
      </div>
      <div style={{
        overflow: 'auto', border: '1px solid #cbd5e1',
        borderRadius: 8, background: 'white',
        maxHeight: '75vh',
      }}>
        <table style={{
          borderCollapse: 'collapse',
          fontSize: 12,
          tableLayout: 'fixed',
          width: 'max-content',
          minWidth: '100%',
        }}>
          <colgroup>
            {Array.from({ length: maxCol }, (_, ci) => (
              <col key={ci} style={{
                width: colWidths[ci] ? `${colWidths[ci]}px` : '80px',
              }} />
            ))}
          </colgroup>
          <tbody>
            {Array.from({ length: maxRow }, (_, ri) => {
              const row = rows[ri] || [];
              const cells = [];
              for (let ci = 0; ci < maxCol; ci++) {
                const cellKey = `${ri + 1}_${ci + 1}`;
                const span = spanMap.get(cellKey);
                if (span?.isCovered) continue;

                const val = row[ci] || '';
                const info = cellInfo[cellKey];
                const bg = info?.bg_color ? argbToCss(info.bg_color) : undefined;
                const fontColor = info?.font_color ? argbToCss(info.font_color) : undefined;
                const bold = info?.bold;
                const hyperlink = info?.hyperlink;

                const isFirstRow = ri === 0;
                const isHeader = isFirstRow || (bold && bg);

                const cellStyle: React.CSSProperties = {
                  border: '1px solid #e2e8f0',
                  padding: '5px 8px',
                  color: fontColor || (isHeader ? '#1e293b' : '#334155'),
                  background: bg || (isFirstRow ? '#f8fafc' : undefined),
                  fontWeight: bold ? 600 : (isFirstRow ? 500 : 400),
                  whiteSpace: 'pre-wrap',
                  wordBreak: 'break-word',
                  verticalAlign: 'top',
                  textAlign: 'left' as const,
                };

                cells.push(
                  <td
                    key={ci}
                    colSpan={span?.colspan}
                    rowSpan={span?.rowspan}
                    style={cellStyle}
                  >
                    {hyperlink ? (
                      <a href={hyperlink} target="_blank" rel="noreferrer"
                        style={{ color: '#2563eb', textDecoration: 'none' }}>
                        {val || hyperlink}
                      </a>
                    ) : val}
                  </td>
                );
              }
              return <tr key={ri}>{cells}</tr>;
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export default function ExcelPreviewWrapper({ docId }: Props) {
  const [content, setContent] = useState<DocContent | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeSheet, setActiveSheet] = useState(0);

  useEffect(() => {
    setLoading(true);
    setError(null);
    getDocumentContent(docId)
      .then(data => {
        setContent(data);
        setActiveSheet(0);
        setLoading(false);
      })
      .catch(err => {
        setError(err?.message || '加载失败');
        setLoading(false);
      });
  }, [docId]);

  if (loading) {
    return (
      <div style={{ padding: 40, textAlign: 'center', color: '#94a3b8', fontSize: 14 }}>
        正在加载表格数据...
      </div>
    );
  }

  if (error) {
    return (
      <div style={{ padding: 40, textAlign: 'center', color: '#dc2626', fontSize: 14 }}>
        加载失败：{error}
      </div>
    );
  }

  const sheets = content?.sheets || [];
  if (sheets.length === 0) {
    return (
      <div style={{ padding: 40, textAlign: 'center', color: '#94a3b8', fontSize: 14 }}>
        表格数据为空
      </div>
    );
  }

  return (
    <div style={{ padding: '12px 20px' }}>
      {/* 多 Sheet 切换 Tab */}
      {sheets.length > 1 && (
        <div style={{
          display: 'flex', gap: 4, marginBottom: 12,
          borderBottom: '1px solid #e2e8f0', paddingBottom: 0,
          overflowX: 'auto',
        }}>
          {sheets.map((s, si) => (
            <button
              key={si}
              onClick={() => setActiveSheet(si)}
              style={{
                padding: '6px 16px', border: 'none', cursor: 'pointer',
                fontSize: 12, whiteSpace: 'nowrap',
                color: activeSheet === si ? '#2563eb' : '#64748b',
                fontWeight: activeSheet === si ? 600 : 400,
                background: activeSheet === si ? '#eff6ff' : 'transparent',
                borderRadius: '6px 6px 0 0',
                borderBottom: activeSheet === si ? '2px solid #2563eb' : '2px solid transparent',
                marginBottom: '-1px',
              }}
            >
              {s.name}
            </button>
          ))}
        </div>
      )}

      <SheetView key={activeSheet} sheet={sheets[activeSheet]} sheetIndex={activeSheet} />
    </div>
  );
}
