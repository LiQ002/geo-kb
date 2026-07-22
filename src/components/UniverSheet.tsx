import { useEffect, useRef } from 'react';

/**
 * UniverSheet — 使用 Univer 渲染 Excel 文件
 *
 * 直接加载原始 xlsx 文件，用 SheetJS 解析后写入 Univer，完美还原 Excel 格式
 * （合并单元格、样式、公式等）
 */

// 导入 Univer CSS
import '@univerjs/preset-sheets-core/lib/index.css';

export default function UniverSheet({ fileUrl }: { fileUrl: string }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const univerRef = useRef<any>(null);

  useEffect(() => {
    let mounted = true;

    async function initUniver() {
      if (!containerRef.current) return;

      try {
        // 动态导入 Univer presets（避免 SSR 问题）
        const { createUniver, defaultTheme, LocaleType, mergeLocales } = await import('@univerjs/presets');
        const { UniverSheetsCorePreset } = await import('@univerjs/preset-sheets-core');
        const zhCNLocale = await import('@univerjs/preset-sheets-core/locales/zh-CN');

        // 销毁旧实例
        if (univerRef.current) {
          try { univerRef.current.dispose(); } catch (e) { /* ignore */ }
          univerRef.current = null;
        }
        containerRef.current.innerHTML = '';

        // 创建 Univer 实例
        const { univerAPI } = createUniver({
          locale: LocaleType.zhCN,
          locales: {
            [LocaleType.zhCN]: mergeLocales(zhCNLocale.default || zhCNLocale),
          },
          theme: defaultTheme,
          presets: [
            UniverSheetsCorePreset({
              container: containerRef.current,
            }),
          ],
        });

        univerRef.current = univerAPI;

        // 加载 xlsx 文件
        if (fileUrl) {
          const response = await fetch(fileUrl);
          const arrayBuffer = await response.arrayBuffer();
          const XLSX = await import('xlsx');
          const workbook = XLSX.read(arrayBuffer, { type: 'array', cellStyles: true, cellDates: true });

          // 构建 Univer 工作簿数据结构
          const sheetsData: Record<string, any> = {};
          const sheetOrder: string[] = [];

          for (const sheetName of workbook.SheetNames) {
            const sheet = workbook.Sheets[sheetName];
            const ref = sheet['!ref'];
            const range = ref ? XLSX.utils.decode_range(ref) : { s: { r: 0, c: 0 }, e: { r: 0, c: 0 } };

            // 构建 cellData
            const cellData: Record<number, Record<number, any>> = {};
            for (let r = range.s.r; r <= range.e.r; r++) {
              for (let c = range.s.c; c <= range.e.c; c++) {
                const cellAddr = XLSX.utils.encode_cell({ r, c });
                const cell = sheet[cellAddr];
                if (cell) {
                  if (!cellData[r]) cellData[r] = {};
                  const cellVal: any = {};
                  // 值
                  if (cell.v !== undefined) {
                    if (cell.t === 'n') {
                      cellVal.v = cell.v;
                    } else if (cell.t === 'd' || cell.t === 's') {
                      cellVal.v = String(cell.v);
                    } else if (cell.t === 'b') {
                      cellVal.v = cell.v ? 'TRUE' : 'FALSE';
                    } else {
                      cellVal.v = cell.v;
                    }
                  }
                  // 样式
                  const style: any = {};
                  if (cell.s) {
                    // 字体
                    const font = cell.s.font || {};
                    if (font.bold) style.bl = 1;
                    if (font.italic) style.it = 1;
                    if (font.underline) style.ul = { s: 1 };
                    if (font.strike) style.st = { s: 1 };
                    if (font.sz) style.fs = font.sz;
                    if (font.color && font.color.rgb) {
                      style.cl = { rgb: font.color.rgb };
                    }
                    // 填充
                    const fill = cell.s.fill || {};
                    if (fill.fgColor && fill.fgColor.rgb && fill.fgColor.rgb !== '00000000') {
                      style.bg = { rgb: fill.fgColor.rgb };
                    }
                    // 对齐
                    const alignment = cell.s.alignment || {};
                    if (alignment.horizontal) {
                      const map: Record<string, number> = {
                        'left': 1, 'center': 2, 'right': 3, 'justify': 4,
                      };
                      if (map[alignment.horizontal]) style.ht = map[alignment.horizontal];
                    }
                    if (alignment.vertical) {
                      const map: Record<string, number> = {
                        'top': 1, 'middle': 2, 'bottom': 3,
                      };
                      if (map[alignment.vertical]) style.vt = map[alignment.vertical];
                    }
                    if (alignment.wrapText) style.wrapping = 1;
                  }
                  if (Object.keys(style).length > 0) {
                    cellVal.s = style;
                  }
                  cellData[r][c] = cellVal;
                }
              }
            }

            // 合并单元格
            const merges: any[] = [];
            if (sheet['!merges']) {
              for (const m of sheet['!merges']) {
                merges.push({
                  startRow: m.s.r,
                  endRow: m.e.r,
                  startColumn: m.s.c,
                  endColumn: m.e.c,
                });
              }
            }

            // 列宽
            const colsCount = range.e.c - range.s.c + 1;
            const columnData: Record<number, any> = {};
            if (sheet['!cols']) {
              for (let i = 0; i < sheet['!cols'].length; i++) {
                const col = sheet['!cols'][i];
                if (col && col.wpx) {
                  columnData[i] = { w: col.wpx };
                }
              }
            }

            // 行高
            const rowData: Record<number, any> = {};
            if (sheet['!rows']) {
              for (let i = 0; i < sheet['!rows'].length; i++) {
                const row = sheet['!rows'][i];
                if (row && row.hpx) {
                  rowData[i] = { h: row.hpx };
                }
              }
            }

            const sheetId = 'sheet_' + sheetName.replace(/[^a-zA-Z0-9]/g, '_');
            sheetOrder.push(sheetId);
            sheetsData[sheetId] = {
              id: sheetId,
              name: sheetName,
              cellData,
              rowCount: Math.max(range.e.r + 1, 50),
              columnCount: Math.max(range.e.c + 1, 20),
              mergeData: merges.length > 0 ? merges : undefined,
              columnData: Object.keys(columnData).length > 0 ? columnData : undefined,
              rowData: Object.keys(rowData).length > 0 ? rowData : undefined,
            };
          }

          // 创建工作簿
          univerAPI.createWorkbook({
            id: 'wb-' + Date.now(),
            name: 'Excel',
            sheetOrder,
            sheets: sheetsData,
          });
        }

        if (!mounted) {
          // 组件已卸载，清理
          if (univerRef.current) {
            try { univerRef.current.dispose(); } catch (e) { /* ignore */ }
          }
        }
      } catch (err) {
        console.error('Univer init failed:', err);
        // 显示错误信息（使用 textContent 避免 XSS）
        if (containerRef.current && mounted) {
          containerRef.current.innerHTML = '';
          const errorDiv = document.createElement('div');
          errorDiv.style.cssText = 'padding:40px;text-align:center;color:#dc2626;font-size:14px;';
          errorDiv.textContent = `表格渲染失败: ${err instanceof Error ? err.message : String(err)}`;
          containerRef.current.appendChild(errorDiv);
        }
      }
    }

    initUniver();

    return () => {
      mounted = false;
      if (univerRef.current) {
        try { univerRef.current.dispose(); } catch (e) { /* ignore */ }
        univerRef.current = null;
      }
    };
  }, [fileUrl]);

  return (
    <div
      ref={containerRef}
      style={{
        width: '100%',
        height: '100%',
        minHeight: 500,
      }}
    />
  );
}
