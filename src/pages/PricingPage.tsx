import { useState, useEffect, useMemo, Fragment } from 'react';
import type { ReactNode } from 'react';
import { ragChat, type RAGResponse, getModuleDocuments, getDocumentContent, type ModuleDocInfo, type DocContent } from '../api';

const MODULE = 'pricing';

// 9个版本颜色主题（按完整版Excel列顺序）
const VERSION_COLORS = [
  { name: '尊享版', color: '#3B6D11', bg: '#EAF3DE', border: '#97C459' },
  { name: '尊享升级版', color: '#633806', bg: '#FAEEDA', border: '#EF9F27', recommended: true },
  { name: '行业版-旅游/TOC餐饮', color: '#085041', bg: '#E1F5EE', border: '#5DCAA5' },
  { name: '行业版-教育', color: '#72243E', bg: '#FBEAF0', border: '#ED93B1' },
  { name: '行业版-初级医疗', color: '#791F1F', bg: '#FCEBEB', border: '#F09595' },
  { name: '行业版-中级医疗', color: '#A32D2D', bg: '#FCEBEB', border: '#F09595' },
  { name: '行业版-高级医疗', color: '#501313', bg: '#FCEBEB', border: '#F09595' },
  { name: '医生个人IP-初级', color: '#0C447C', bg: '#E6F1FB', border: '#85B7EB' },
  { name: '医生个人IP-高级', color: '#042C53', bg: '#E6F1FB', border: '#85B7EB' },
];

// 分档信息：哪些版本属于同一档（用于分组显示）
const VERSION_GROUPS = [
  { label: '标准版', indices: [0, 1, 2, 3] },          // 尊享版、尊享升级版、行业版-旅游、行业版-教育
  { label: '医疗行业版', indices: [4, 5, 6] },            // 初级、中级、高级
  { label: '医生个人IP版', indices: [7, 8] },            // 初级、高级
];

// 需要在价格上加"起"字的版本索引
const VERSIONS_NEED_PRICE_PREFIX = [4, 5, 6, 7, 8]; // 医疗三档 + IP两档

interface PricingRow {
  stage: string;
  item: string;
  detail: string;
  values: string[];
}

interface PricingData {
  versions: string[];
  versionDescriptions: string[];
  versionPrices: string[];
  rows: PricingRow[];
  stageGroups: { stage: string; rows: PricingRow[] }[];
}

interface CustomFlowStep {
  flow: string;
  content: string;
}

interface CustomData {
  title: string;
  steps: CustomFlowStep[];
  customDimensions: string;
}

function parsePricingExcel(content: DocContent): PricingData | null {
  if (!content.sheets || content.sheets.length === 0) return null;
  const sheet = content.sheets[0];
  const rows = sheet.rows;
  if (rows.length < 4) return null;

  // Excel structure (0-indexed):
  // row0 = empty header
  // row1 = version names (with merged cells for parent versions)
  //   col4=尊享版, col5=尊享升级版, col6=行业版-旅游, col7=行业版-教育
  //   col8=行业版-医疗(merged col8-10, only col8 has value)
  //   col11=个人IP版(merged col11-12, only col11 has value)
  // row2 = sub-version names (医疗三档, IP两档)
  //   col8=行业版-初级医疗, col9=行业版-中级医疗, col10=行业版-高级医疗
  //   col11=医生个人IP-初级, col12=医生个人IP-高级
  // row3 = 适合的客户 (descriptions)
  // row4+ = data rows

  const versionRow1 = rows[1] || [];  // version headers (row 2 in Excel)
  const versionRow2 = rows[2] || [];  // sub-version headers (row 3 in Excel)
  const versions: string[] = [];
  const versionColIndices: number[] = [];

  // Determine version columns: for each column, check both rows
  // Priority: sub-version (row2) > parent version (row1)
  const maxCols = Math.max(versionRow1.length, versionRow2.length);
  for (let c = 4; c < maxCols; c++) {
    const v1 = (versionRow1[c] || '').trim();   // parent version name
    const v2 = (versionRow2[c] || '').trim();   // sub-version name
    // Use sub-version if available, otherwise parent version
    const name = v2 || v1;
    if (name) {
      versions.push(name);
      versionColIndices.push(c);
    }
  }

  if (versions.length === 0) return null;

  // row3 = 适合的客户描述 (descriptions)
  const descRow = rows[3] || [];
  const versionDescriptions: string[] = [];
  for (let i = 0; i < versions.length; i++) {
    const colIdx = versionColIndices[i];
    const d = (descRow[colIdx] || '').trim();
    versionDescriptions.push(d);
  }

  // row4+ = data rows
  // Handle merged cells: when 'item' (col2) is empty but 'detail' (col3) has a value,
  // it's a sub-row of a merged cell group. Inherit the last non-empty item.
  const pricingRows: PricingRow[] = [];
  let currentStage = '';
  for (let r = 4; r < rows.length; r++) {
    const row = rows[r] || [];
    const stage = (row[1] || '').trim();
    if (stage) currentStage = stage;

    let item = (row[2] || '').trim();
    const detail = (row[3] || '').trim();

    // If item is empty but detail has content, this is a sub-row of a merged cell
    // Use the detail as the item name (e.g., DeepSeek, B2B媒体平台, etc.)
    let effectiveDetail = detail;
    if (!item && detail) {
      item = detail;
      effectiveDetail = '';  // detail moved to item, no need to repeat
    }

    if (!item) continue;

    const values: string[] = [];
    for (let i = 0; i < versions.length; i++) {
      const colIdx = versionColIndices[i];
      values.push(((row[colIdx] || '').trim()));
    }
    pricingRows.push({ stage: currentStage, item, detail: effectiveDetail, values });
  }

  // 提取价格
  const versionPrices = versions.map((_, i) => {
    const priceRow = pricingRows.find(r => r.item.includes('价格') || r.item.includes('套餐价格'));
    return priceRow ? priceRow.values[i] : '';
  });

  // 按阶段分组
  const stageMap = new Map<string, PricingRow[]>();
  for (const pr of pricingRows) {
    if (!stageMap.has(pr.stage)) stageMap.set(pr.stage, []);
    stageMap.get(pr.stage)!.push(pr);
  }
  const stageGroups = Array.from(stageMap.entries()).map(([stage, rs]) => ({ stage, rows: rs }));

  return { versions, versionDescriptions, versionPrices, rows: pricingRows, stageGroups };
}

function parseCustomExcel(content: DocContent): CustomData | null {
  if (!content.sheets || content.sheets.length === 0) return null;
  const sheet = content.sheets[0];
  const rows = sheet.rows;
  if (rows.length < 3) return null;

  const title = (rows[0]?.[1] || 'GEO专属定制化服务').trim();
  const steps: CustomFlowStep[] = [];
  let customDimensions = '';

  for (let r = 1; r < rows.length; r++) {
    const row = rows[r] || [];
    const flow = (row[2] || '').trim();   // C列: 服务流程
    const cont = (row[3] || '').trim();   // D列: 服务内容
    const dim = (row[4] || '').trim();    // E列: 可定制维度

    if (dim && dim.length > 20) {
      customDimensions = dim;
    }
    if (flow && cont) {
      // 避免重复流程名
      if (steps.length === 0 || steps[steps.length - 1].flow !== flow) {
        steps.push({ flow, content: cont });
      } else {
        // 同一流程的子内容追加
        steps[steps.length - 1].content += '\n' + cont;
      }
    } else if (cont && steps.length > 0) {
      steps[steps.length - 1].content += '\n' + cont;
    }
  }

  if (!customDimensions) {
    customDimensions = '定制版可交付维度\n一、维护周期：xx周期\n二、优化范围：xx大场景、xx个词条\n三、交付承诺：\n1、收录量＞xxx条\n2、TOP3排名占比xxx%\n3、文章发布量xxx\n4、优化平台数xxx\n5、高权重信源覆盖xxx\n\n其他可量化指标：品牌可见度、信源文章引用量等【尊享升级版】报表中的维度可沟通。';
  }

  return { title, steps, customDimensions };
}

function isCustomDoc(filename: string): boolean {
  return filename.includes('定制版') || filename.includes('定制');
}

function formatValue(val: string): { text: string; isYes: boolean; isNo: boolean; isNumber: boolean; isPrice: boolean } {
  const v = val.trim();
  if (v === '✅' || v === '✔' || v === '✓') return { text: '✓', isYes: true, isNo: false, isNumber: false, isPrice: false };
  if (v === '❌' || v === '✗' || v === '×') return { text: '—', isYes: false, isNo: true, isNumber: false, isPrice: false };
  const isPrice = /[¥￥]/.test(v) || /\d+.*\/.*年|半年/.test(v);
  return { text: v, isYes: false, isNo: false, isNumber: /\d/.test(v), isPrice };
}

function formatMdInline(text: string): ReactNode {
  // 清理 markdown 转义符 (\-, \., \+, \*)
  let remaining = text.replace(/\\([\-+.()*])/g, '$1');
  // 简单 markdown 行内渲染: **粗体**、`代码`、# 标题、- 列表、链接
  const parts: ReactNode[] = [];
  let key = 0;
  // 标题
  const headingMatch = remaining.match(/^(#{1,6})\s+(.*)$/);
  if (headingMatch) {
    const level = headingMatch[1].length;
    const sizes = [19, 17, 15, 14, 13, 12];
    return <span style={{ fontSize: sizes[level - 1], fontWeight: 500, color: '#1e293b', display: 'block', margin: '8px 0 4px' }}>{headingMatch[2]}</span>;
  }
  // 列表项
  if (/^[-*]\s/.test(remaining)) {
    remaining = remaining.replace(/^[-*]\s/, '');
    return <div key={key++} style={{ display: 'flex', gap: 6, marginBottom: 2 }}><span style={{ color: '#3B6D11' }}>•</span><span>{formatMdInline(remaining)}</span></div>;
  }
  // 数字列表项
  const numMatch = remaining.match(/^(\d+)[.、]\s(.*)$/);
  if (numMatch) {
    return <div key={key++} style={{ display: 'flex', gap: 6, marginBottom: 2 }}><span style={{ color: '#534AB7', fontWeight: 500, minWidth: 16 }}>{numMatch[1]}.</span><span>{formatMdInline(numMatch[2])}</span></div>;
  }
  // 分隔线
  if (/^---+$/.test(remaining.trim())) {
    return <hr key={key++} style={{ border: 'none', borderTop: '1px solid #e2e8f0', margin: '12px 0' }} />;
  }
  // 行内: **粗体** `代码` [链接](url)
  const regex = /(\*\*([^*]+)\*\*|`([^`]+)`|\[([^\]]+)\]\(([^)]+)\))/;
  while (remaining) {
    const m = remaining.match(regex);
    if (!m) { parts.push(remaining); break; }
    const idx = remaining.indexOf(m[0]);
    if (idx > 0) parts.push(remaining.slice(0, idx));
    if (m[2]) parts.push(<strong key={key++} style={{ fontWeight: 500, color: '#1e293b' }}>{m[2]}</strong>);
    else if (m[3]) parts.push(<code key={key++} style={{ background: '#f1f5f9', padding: '1px 4px', borderRadius: 3, fontSize: 12, color: '#dc2626' }}>{m[3]}</code>);
    else if (m[4]) parts.push(<a key={key++} href={m[5]} target="_blank" rel="noreferrer" style={{ color: '#2563eb', textDecoration: 'none' }}>{m[4]}</a>);
    remaining = remaining.slice(idx + m[0].length);
  }
  return <>{parts}</>;
}

function GenericDocViewer({ content }: { content: DocContent }) {
  const { type, text, pages, sheets, filename, ext } = content;

  // Markdown / TXT / CSV
  if (type === 'md' || type === 'markdown' || (!pages?.length && !sheets?.length && text)) {
    const lines = (text || '').split('\n');
    return (
      <div style={{ background: 'white', borderRadius: 12, border: '1px solid #e2e8f0', padding: '20px 28px', maxWidth: 860, margin: '0 auto' }}>
        <div style={{ fontSize: 11, color: '#94a3b8', marginBottom: 12, paddingBottom: 8, borderBottom: '1px solid #f1f5f9' }}>
          {ext?.toUpperCase()} 文档 · {filename}
        </div>
        <div style={{ fontSize: 13, color: '#334155', lineHeight: 1.8 }}>
          {lines.map((line, i) => <div key={i}>{line.trim() ? formatMdInline(line) : <div style={{ height: 6 }} />}</div>)}
        </div>
      </div>
    );
  }

  // PDF
  if (type === 'pdf') {
    return (
      <div style={{ maxWidth: 860, margin: '0 auto' }}>
        {pages.map((page, i) => (
          <div key={i} style={{ background: 'white', borderRadius: 12, border: '1px solid #e2e8f0', padding: '20px 28px', marginBottom: 16 }}>
            <div style={{ fontSize: 11, color: '#94a3b8', marginBottom: 10, display: 'flex', alignItems: 'center', gap: 6 }}>
              <span style={{ background: '#eef2ff', color: '#4f46e5', padding: '1px 8px', borderRadius: 10, fontSize: 10, fontWeight: 500 }}>PDF</span>
              第 {page.page} 页 / 共 {pages.length} 页
            </div>
            {page.text && <pre style={{ fontSize: 13, color: '#334155', whiteSpace: 'pre-wrap', lineHeight: 1.7, margin: '0 0 12px', fontFamily: 'inherit' }}>{page.text}</pre>}
            {page.tables?.map((table, ti) => (
              <table key={ti} style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12, margin: '12px 0' }}>
                <tbody>
                  {table.map((row, ri) => (
                    <tr key={ri} style={{ background: ri === 0 ? '#f8fafc' : 'transparent' }}>
                      {row.map((cell, ci) => <td key={ci} style={{ border: '1px solid #e2e8f0', padding: '6px 10px', color: '#334155' }}>{cell || '—'}</td>)}
                    </tr>
                  ))}
                </tbody>
              </table>
            ))}
          </div>
        ))}
      </div>
    );
  }

  // Word
  if (type === 'docx') {
    const page0 = pages[0] || {};
    return (
      <div style={{ background: 'white', borderRadius: 12, border: '1px solid #e2e8f0', padding: '20px 28px', maxWidth: 860, margin: '0 auto' }}>
        <div style={{ fontSize: 11, color: '#94a3b8', marginBottom: 12, paddingBottom: 8, borderBottom: '1px solid #f1f5f9' }}>
          <span style={{ background: '#dbeafe', color: '#2563eb', padding: '1px 8px', borderRadius: 10, fontSize: 10, fontWeight: 500 }}>Word</span> · {filename}
        </div>
        {page0.paragraphs?.map((p, pi) => {
          const isHeading = p.style?.includes('Heading');
          const level = isHeading ? parseInt(p.style?.replace(/\D/g, '') || '1') : 0;
          const sizes = [13, 18, 16, 14, 13, 12];
          return (
            <div key={pi} style={{
              fontSize: isHeading ? sizes[Math.min(level, 5)] : 13,
              fontWeight: isHeading ? 500 : 400,
              color: isHeading ? '#1e293b' : '#334155',
              marginBottom: isHeading ? 8 : 6,
              lineHeight: 1.7,
            }}>{p.text}</div>
          );
        })}
        {page0.tables?.map((table, ti) => (
          <table key={ti} style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12, margin: '16px 0' }}>
            <tbody>
              {table.map((row, ri) => (
                <tr key={ri} style={{ background: ri === 0 ? '#f8fafc' : 'transparent' }}>
                  {row.map((cell, ci) => <td key={ci} style={{ border: '1px solid #e2e8f0', padding: '6px 10px', color: '#334155' }}>{cell}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        ))}
      </div>
    );
  }

  // PPT
  if (type === 'pptx') {
    return (
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16, justifyContent: 'center' }}>
        {pages.map((page, i) => (
          <div key={i} style={{ width: 420, background: 'white', borderRadius: 12, border: '1px solid #e2e8f0', overflow: 'hidden' }}>
            <div style={{ padding: '8px 16px', background: '#f8fafc', borderBottom: '1px solid #e2e8f0', fontSize: 11, color: '#64748b', fontWeight: 500 }}>
              <span style={{ background: '#fef3c7', color: '#d97706', padding: '1px 8px', borderRadius: 10, fontSize: 10, fontWeight: 500, marginRight: 6 }}>PPT</span>
              幻灯片 {page.page}
            </div>
            <div style={{ padding: '16px 20px' }}>
              {page.texts?.map((t, ti) => {
                if (typeof t === 'string') {
                  return <div key={ti} style={{ fontSize: 13, color: '#334155', marginBottom: 6, lineHeight: 1.6 }}>{t}</div>;
                }
                if (Array.isArray(t)) {
                  return (
                    <table key={ti} style={{ width: '100%', borderCollapse: 'collapse', fontSize: 11, margin: '8px 0' }}>
                      <tbody>
                        {(t as string[][]).map((row, ri) => (
                          <tr key={ri} style={{ background: ri === 0 ? '#f8fafc' : 'transparent' }}>
                            {row.map((cell, ci) => <td key={ci} style={{ border: '1px solid #e2e8f0', padding: '4px 8px' }}>{cell}</td>)}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  );
                }
                return null;
              })}
              {page.notes && <div style={{ marginTop: 8, padding: 8, background: '#fffbeb', borderRadius: 6, fontSize: 11, color: '#92400e' }}>📝 {page.notes}</div>}
            </div>
          </div>
        ))}
      </div>
    );
  }

  // 其他文本类 (csv 等)
  if (text) {
    return (
      <div style={{ background: 'white', borderRadius: 12, border: '1px solid #e2e8f0', padding: '20px 28px', maxWidth: 860, margin: '0 auto' }}>
        <pre style={{ fontSize: 13, color: '#334155', whiteSpace: 'pre-wrap', lineHeight: 1.7, margin: 0 }}>{text}</pre>
      </div>
    );
  }

  return <div style={{ textAlign: 'center', padding: '48px', color: '#94a3b8', fontSize: 14 }}>该格式暂不支持预览</div>;
}

export default function PricingPage() {
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<RAGResponse | null>(null);

  const [docs, setDocs] = useState<ModuleDocInfo[]>([]);
  const [selectedDocId, setSelectedDocId] = useState('');
  const [docContent, setDocContent] = useState<DocContent | null>(null);
  const [contentLoading, setContentLoading] = useState(true);

  const [compareVersions, setCompareVersions] = useState<Set<number>>(new Set([0, 1, 2]));
  const [expandedStages, setExpandedStages] = useState<Set<string>>(new Set());

  useEffect(() => {
    async function loadDocs() {
      try {
        const result = await getModuleDocuments(MODULE);
        result.sort((a, b) => {
          // 完整版优先，然后定制版，最后精简版
          if (a.filename.includes('完整版')) return -1;
          if (b.filename.includes('完整版')) return 1;
          if (a.filename.includes('定制版')) return -1;
          if (b.filename.includes('定制版')) return 1;
          return 0;
        });
        setDocs(result);
        if (result.length > 0) {
          const firstId = result[0].doc_id;
          setSelectedDocId(firstId);
          loadContent(firstId);
        } else {
          setContentLoading(false);
        }
      } catch {
        setContentLoading(false);
      }
    }
    loadDocs();
  }, []);

  async function loadContent(docId: string) {
    setContentLoading(true);
    try {
      const content = await getDocumentContent(docId);
      setDocContent(content);
      setExpandedStages(new Set());
      // 如果是完整版，重置勾选为前3个
      const doc = docs.find(d => d.doc_id === docId);
      if (doc && !isCustomDoc(doc.filename)) {
        setCompareVersions(new Set([0, 1, 2]));
      }
    } catch {
      setDocContent(null);
    } finally {
      setContentLoading(false);
    }
  }

  const selectedDoc = docs.find(d => d.doc_id === selectedDocId);
  const isCustom = selectedDoc ? isCustomDoc(selectedDoc.filename) : false;

  const pricingData = useMemo(() => {
    if (!docContent || isCustom) return null;
    return parsePricingExcel(docContent);
  }, [docContent, isCustom]);

  const customData = useMemo(() => {
    if (!docContent || !isCustom) return null;
    return parseCustomExcel(docContent);
  }, [docContent, isCustom]);

  async function search(q?: string) {
    const queryText = (q ?? query).trim();
    if (!queryText) return;
    setQuery(queryText);
    setLoading(true);
    setResult(null);
    try {
      const res = await ragChat(queryText, MODULE);
      setResult(res);
    } catch (e: any) {
      setResult({ answer: `检索失败: ${e?.message}`, sources: [], module: MODULE });
    } finally {
      setLoading(false);
    }
  }

  function toggleVersion(idx: number) {
    setCompareVersions(prev => {
      const next = new Set(prev);
      if (next.has(idx)) {
        if (next.size > 2) next.delete(idx);
      } else {
        next.add(idx);
      }
      return next;
    });
  }

  function toggleStage(stage: string) {
    setExpandedStages(prev => {
      const next = new Set(prev);
      if (next.has(stage)) next.delete(stage);
      else next.add(stage);
      return next;
    });
  }

  const suggestions = ['全部套餐价格对比', '教育行业报价方案', '医疗行业方案', '定制版怎么收费？'];

  const sortedVersions = pricingData ? pricingData.versions.map((v, i) => ({ name: v, idx: i })).sort((a, b) => {
    // 按固定顺序排序，不按价格排序
    const orderA = VERSION_COLORS.findIndex(c => c.name === pricingData.versions[a.idx]);
    const orderB = VERSION_COLORS.findIndex(c => c.name === pricingData.versions[b.idx]);
    return (orderA === -1 ? 999 : orderA) - (orderB === -1 ? 999 : orderB);
  }) : [];

  // 给价格加"起"字 — 在价格末尾加"起"，如"23800/年起"
  function formatPrice(price: string, versionIdx: number): string {
    if (!price) return '';
    if (VERSIONS_NEED_PRICE_PREFIX.includes(versionIdx)) {
      return price.endsWith('起') ? price : `${price}起`;
    }
    return price;
  }

  return (
    <div>
      <div style={{ padding: '16px 24px 0', maxWidth: 1280, margin: '0 auto' }}>
        <div style={{ display: 'flex', gap: 8, marginBottom: 10 }}>
          <input
            type="text" value={query} onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') search(); }}
            placeholder="输入需求，AI从报价资料中智能推荐最佳套餐..."
            style={{ flex: 1, padding: '10px 16px', border: '1px solid #e2e8f0', borderRadius: 8, fontSize: 14, outline: 'none' }}
          />
          <button onClick={() => search()} disabled={loading}
            style={{ padding: '10px 24px', border: 'none', borderRadius: 8, cursor: loading ? 'wait' : 'pointer', background: loading ? '#94a3b8' : '#3B6D11', color: 'white', fontSize: 14, fontWeight: 500 }}>
            {loading ? '检索中...' : 'AI 推荐'}
          </button>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {suggestions.map(s => (
            <button key={s} onClick={() => search(s)} style={{ padding: '4px 12px', border: '1px solid #e2e8f0', borderRadius: 16, background: 'white', cursor: 'pointer', fontSize: 12, color: '#64748b' }}>{s}</button>
          ))}
        </div>
      </div>

      {result ? (
        <div style={{ padding: '16px 24px', maxWidth: 1280, margin: '0 auto' }}>
          <div style={{ background: 'white', borderRadius: 12, border: '1px solid #e2e8f0', padding: '20px 24px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
              <div style={{ fontSize: 14, fontWeight: 500, color: '#1e293b' }}>AI 套餐推荐</div>
              <button onClick={() => { setResult(null); setQuery(''); }} style={{ padding: '4px 12px', border: '1px solid #e2e8f0', borderRadius: 6, background: 'white', cursor: 'pointer', fontSize: 12, color: '#64748b' }}>返回报价浏览</button>
            </div>
            {result.summary && <p style={{ fontSize: 14, lineHeight: 1.7, color: '#1e293b', marginBottom: 16 }}>{result.summary}</p>}
            {result.answer && !result.summary && <p style={{ fontSize: 14, lineHeight: 1.7, whiteSpace: 'pre-wrap' }}>{result.answer}</p>}
            {result.sources && result.sources.length > 0 && (
              <div style={{ marginTop: 16, borderTop: '1px solid #f1f5f9', paddingTop: 12 }}>
                <div style={{ fontSize: 12, color: '#64748b', marginBottom: 8 }}>引用来源</div>
                {result.sources.map((s, i) => <div key={i} style={{ fontSize: 12, color: '#64748b', marginBottom: 2 }}>· {s.file} {s.location} (相似度 {(s.score * 100).toFixed(0)}%)</div>)}
              </div>
            )}
          </div>
        </div>
      ) : contentLoading ? (
        <div style={{ textAlign: 'center', padding: '48px', color: '#94a3b8', fontSize: 14 }}>加载报价数据...</div>
      ) : docs.length === 0 ? (
        <div style={{ textAlign: 'center', padding: '48px 24px', color: '#94a3b8', fontSize: 14 }}>
          <div style={{ fontSize: 32, marginBottom: 8 }}>💰</div>
          <div>此模块暂无报价资料，请前往管理后台上传</div>
        </div>
      ) : (
        <div style={{ padding: '16px 24px', maxWidth: 1280, margin: '0 auto' }}>
          {/* 文档切换 Tab */}
          {docs.length > 1 && (
            <div style={{ display: 'flex', gap: 6, marginBottom: 16, overflowX: 'auto', paddingBottom: 4 }}>
              {docs.map(doc => {
                const active = selectedDocId === doc.doc_id;
                const isCust = isCustomDoc(doc.filename);
                const label = doc.filename.replace(/中细软-国内GEO|产品报价表-|报价标准参考-|2026\.6/, '').replace(/\.xlsx$|\.md$/, '');
                return (
                  <button key={doc.doc_id} onClick={() => { setSelectedDocId(doc.doc_id); loadContent(doc.doc_id); }}
                    style={{
                      padding: '8px 16px', border: active ? '1px solid #3B6D11' : '1px solid #e2e8f0',
                      borderRadius: 8, background: active ? '#EAF3DE' : 'white',
                      cursor: 'pointer', fontSize: 12, whiteSpace: 'nowrap',
                      color: active ? '#3B6D11' : '#64748b', fontWeight: active ? 500 : 400,
                      display: 'flex', alignItems: 'center', gap: 6,
                    }}>
                    {isCust ? '⚙️ ' : ''}{label}
                    <span style={{ fontSize: 10, color: '#94a3b8' }}>({doc.chunks}块)</span>
                  </button>
                );
              })}
            </div>
          )}

          {/* 定制版: 服务流程 + 可定制维度 */}
          {isCustom && customData ? (
            <div>
              {/* 服务流程 */}
              <div style={{ marginBottom: 24 }}>
                <div style={{ fontSize: 15, fontWeight: 500, color: '#3C3489', marginBottom: 12 }}>{customData.title}</div>
                <div style={{ display: 'flex', gap: 12, overflowX: 'auto', paddingBottom: 8 }}>
                  {customData.steps.map((step, i) => (
                    <div key={i} style={{
                      minWidth: 200, maxWidth: 260, padding: 16, borderRadius: 12,
                      background: 'white', border: '1px solid #AFA9EC', position: 'relative', flexShrink: 0,
                    }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
                        <div style={{
                          width: 28, height: 28, borderRadius: '50%', background: '#534AB7', color: 'white',
                          display: 'flex', alignItems: 'center', justifyContent: 'center',
                          fontSize: 13, fontWeight: 500, flexShrink: 0,
                        }}>{i + 1}</div>
                        <div style={{ fontSize: 13, fontWeight: 500, color: '#3C3489' }}>{step.flow}</div>
                      </div>
                      <div style={{ fontSize: 12, color: '#5F5E5A', lineHeight: 1.6, whiteSpace: 'pre-wrap' }}>{step.content}</div>
                      {i < customData.steps.length - 1 && (
                        <div style={{ position: 'absolute', right: -8, top: '50%', transform: 'translateY(-50%)', color: '#AFA9EC', fontSize: 16 }}>→</div>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              {/* 可定制维度 */}
              <div style={{
                background: '#EEEDFE', borderRadius: 12, border: '1px solid #CECBF6', padding: '20px 24px',
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
                  <span style={{ fontSize: 16 }}>⚙️</span>
                  <div style={{ fontSize: 14, fontWeight: 500, color: '#3C3489' }}>可定制维度</div>
                </div>
                <div style={{
                  background: 'white', borderRadius: 8, padding: 16,
                  fontSize: 13, color: '#444441', lineHeight: 1.8, whiteSpace: 'pre-wrap',
                }}>
                  {customData.customDimensions}
                </div>
                <div style={{ marginTop: 12, fontSize: 12, color: '#7F77DD', display: 'flex', alignItems: 'center', gap: 6 }}>
                  <span>💡</span>
                  <span>以上标准产品无法满足客户需求的，单独询单定制。</span>
                </div>
              </div>
            </div>
          ) : pricingData ? (
            <div>
              {/* 版本卡片横排 — 按分档分组显示 */}
              <div style={{ marginBottom: 20 }}>
                <div style={{ fontSize: 14, fontWeight: 500, color: '#1e293b', marginBottom: 10, display: 'flex', alignItems: 'center', gap: 8 }}>
                  产品版本套餐
                  <span style={{ fontSize: 11, color: '#94a3b8', fontWeight: 400 }}>勾选对比（已选 {compareVersions.size}/{pricingData.versions.length}）</span>
                </div>
                {VERSION_GROUPS.map((group, gi) => {
                  const groupVersions = sortedVersions.filter(sv => group.indices.includes(sv.idx));
                  if (groupVersions.length === 0) return null;
                  return (
                    <div key={gi} style={{ marginBottom: 14 }}>
                      <div style={{ fontSize: 12, fontWeight: 500, color: '#64748b', marginBottom: 6, paddingLeft: 2 }}>{group.label}</div>
                      <div style={{ display: 'flex', gap: 10, overflowX: 'auto', paddingBottom: 6 }}>
                        {groupVersions.map(({ name, idx }) => {
                          const theme = VERSION_COLORS[idx % VERSION_COLORS.length];
                          const isSelected = compareVersions.has(idx);
                          const price = formatPrice(pricingData.versionPrices[idx] || '', idx);
                          const desc = pricingData.versionDescriptions[idx] || '';
                          return (
                            <div key={idx} onClick={() => toggleVersion(idx)}
                              style={{
                                minWidth: 190, maxWidth: 210, padding: 14, borderRadius: 12,
                                border: isSelected ? `2px solid ${theme.color}` : '1px solid #e2e8f0',
                                background: isSelected ? theme.bg : 'white',
                                cursor: 'pointer', transition: 'all 0.15s', position: 'relative', flexShrink: 0,
                              }}>
                              {theme.recommended && (
                                <div style={{ position: 'absolute', top: -10, right: 12, background: theme.color, color: 'white', fontSize: 10, fontWeight: 500, padding: '2px 10px', borderRadius: 4 }}>推荐</div>
                              )}
                              <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 8 }}>
                                <div style={{
                                  width: 16, height: 16, borderRadius: 4,
                                  border: isSelected ? `2px solid ${theme.color}` : '2px solid #cbd5e1',
                                  background: isSelected ? theme.color : 'white',
                                  display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0,
                                }}>
                                  {isSelected && <span style={{ color: 'white', fontSize: 10 }}>✓</span>}
                                </div>
                                <div style={{ fontSize: 13, fontWeight: 500, color: isSelected ? theme.color : '#1e293b' }}>{name}</div>
                              </div>
                              {price && <div style={{ fontSize: 19, fontWeight: 500, color: theme.color, marginBottom: 4 }}>{price}</div>}
                              {desc && <div style={{ fontSize: 11, color: '#64748b', lineHeight: 1.5, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden', cursor: 'help' }} title={desc}>{desc}</div>}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
                <div style={{ fontSize: 11, color: '#94a3b8', marginTop: 6 }}>点击卡片勾选/取消（至少保留 2 个）· 共 {pricingData.versions.length} 个版本</div>
              </div>

              {/* 功能对比矩阵 */}
              <div style={{ background: 'white', borderRadius: 12, border: '1px solid #e2e8f0', overflow: 'hidden' }}>
                <div style={{ padding: '12px 16px', borderBottom: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: '#f8fafc' }}>
                  <div style={{ fontSize: 14, fontWeight: 500, color: '#1e293b' }}>功能对比明细</div>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button onClick={() => setExpandedStages(new Set(pricingData.stageGroups.map(g => g.stage)))}
                      style={{ padding: '4px 12px', border: '1px solid #e2e8f0', borderRadius: 6, background: 'white', cursor: 'pointer', fontSize: 11, color: '#64748b' }}>全部展开</button>
                    <button onClick={() => setExpandedStages(new Set())}
                      style={{ padding: '4px 12px', border: '1px solid #e2e8f0', borderRadius: 6, background: 'white', cursor: 'pointer', fontSize: 11, color: '#64748b' }}>全部折叠</button>
                  </div>
                </div>

                <div style={{ overflowX: 'auto' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12, tableLayout: 'fixed' }}>
                    <colgroup>
                      <col style={{ width: '200px' }} />
                      {Array.from(compareVersions).sort((a, b) => a - b).map(idx => (
                        <col key={idx} style={{ width: `${Math.max(100, 700 / compareVersions.size)}px` }} />
                      ))}
                    </colgroup>
                    <thead>
                      <tr style={{ background: '#f8fafc', borderBottom: '2px solid #e2e8f0' }}>
                        <th style={{ padding: '10px 12px', textAlign: 'left', fontWeight: 500, color: '#444441', position: 'sticky', left: 0, background: '#f8fafc', zIndex: 1 }}>服务项目</th>
                        {Array.from(compareVersions).sort((a, b) => a - b).map(idx => {
                          const theme = VERSION_COLORS[idx % VERSION_COLORS.length];
                          return (
                            <th key={idx} style={{ padding: '10px 12px', textAlign: 'center', fontWeight: 500, color: theme.color, background: theme.bg }}>
                              <div>{pricingData.versions[idx]}</div>
                              {pricingData.versionPrices[idx] && (
                                <div style={{ fontSize: 11, fontWeight: 500, marginTop: 2 }}>{formatPrice(pricingData.versionPrices[idx], idx)}</div>
                              )}
                            </th>
                          );
                        })}
                      </tr>
                    </thead>
                    <tbody>
                      {pricingData.stageGroups.map((group, gi) => {
                        const isExpanded = expandedStages.has(group.stage);
                        return (
                          <Fragment key={gi}>
                            <tr onClick={() => toggleStage(group.stage)} style={{ background: '#EEEDFE', cursor: 'pointer', borderBottom: '1px solid #e2e8f0' }}>
                              <td colSpan={compareVersions.size + 1} style={{ padding: '8px 12px', fontWeight: 500, color: '#3C3489', fontSize: 13 }}>
                                {isExpanded ? '▼' : '▶'} {group.stage === '服务保证' ? '服务标准' : group.stage}
                                <span style={{ fontSize: 11, color: '#7F77DD', fontWeight: 400, marginLeft: 8 }}>({group.rows.length}项)</span>
                              </td>
                            </tr>
                            {isExpanded && group.rows.map((row, ri) => (
                              <tr key={`${gi}-${ri}`} style={{ borderBottom: '1px solid #f1f5f9' }}>
                                <td style={{ padding: '8px 12px', position: 'sticky', left: 0, background: 'white', zIndex: 1, verticalAlign: 'top' }}>
                                  <div style={{ fontSize: 12, fontWeight: 500, color: '#1e293b' }} title={row.item}>{row.item}</div>
                                  {row.detail && row.detail !== row.item && (
                                    <div style={{ fontSize: 11, color: '#94a3b8', marginTop: 2, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden', lineHeight: 1.4, cursor: 'help' }} title={row.detail}>
                                      {row.detail}
                                    </div>
                                  )}
                                </td>
                                {Array.from(compareVersions).sort((a, b) => a - b).map(idx => {
                                  const val = row.values[idx] || '';
                                  const fmt = formatValue(val);
                                  const theme = VERSION_COLORS[idx % VERSION_COLORS.length];
                                  const isLongText = val.length > 20;
                                  return (
                                    <td key={idx} style={{ padding: '8px 12px', textAlign: 'center', verticalAlign: 'middle', maxWidth: 200 }}
                                      title={isLongText && !fmt.isYes && !fmt.isNo ? val : undefined}
                                    >
                                      {fmt.isYes ? (
                                        <span style={{ color: '#3B6D11', fontSize: 16, fontWeight: 500 }}>✓</span>
                                      ) : fmt.isNo ? (
                                        <span style={{ color: '#B4B2A9', fontSize: 14 }}>—</span>
                                      ) : fmt.isPrice ? (
                                        <span style={{ fontSize: 13, fontWeight: 500, color: theme.color }}>{val}</span>
                                      ) : fmt.isNumber ? (
                                        <span style={{ fontSize: 11, color: '#444441', fontWeight: 500, whiteSpace: 'pre-line', display: '-webkit-box', WebkitLineClamp: 3, WebkitBoxOrient: 'vertical', overflow: 'hidden', cursor: isLongText ? 'help' : 'default' }}>{val}</span>
                                      ) : (
                                        <span style={{ fontSize: 11, color: '#64748b', display: '-webkit-box', WebkitLineClamp: 3, WebkitBoxOrient: 'vertical', overflow: 'hidden', cursor: isLongText ? 'help' : 'default' }}>{val || '—'}</span>
                                      )}
                                    </td>
                                  );
                                })}
                              </tr>
                            ))}
                          </Fragment>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          ) : docContent ? (
            <GenericDocViewer content={docContent} />
          ) : (
            <div style={{ textAlign: 'center', padding: '48px', color: '#94a3b8', fontSize: 14 }}>报价数据解析失败</div>
          )}
        </div>
      )}
    </div>
  );
}
