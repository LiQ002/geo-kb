import { useState, useEffect, useMemo } from 'react';
import { getTrainingCourses, type TrainingCourse } from '../api';

const CATEGORY_COLORS: Record<string, { color: string; bg: string }> = {
  '销售技巧': { color: '#ea580c', bg: '#fff7ed' },
  '产品功能': { color: '#2563eb', bg: '#eff6ff' },
  '运营服务': { color: '#0891b2', bg: '#ecfeff' },
};

function getCategoryStyle(cat: string) {
  return CATEGORY_COLORS[cat] || { color: '#64748b', bg: '#f1f5f9' };
}

/**
 * TrainingVideoPage — 视频课程页面
 *
 * 借鉴易询盘培训课程平台设计：
 * - 左侧：分类筛选（课程分类/时间/来源）
 * - 右侧：课程卡片列表（缩略图+分类标签+标题+日期+来源）
 * - 点击课程 → iframe 嵌入易询盘播放页面
 */
export default function TrainingVideoPage() {
  const [courses, setCourses] = useState<TrainingCourse[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedCourse, setSelectedCourse] = useState<TrainingCourse | null>(null);
  const [filterCategory, setFilterCategory] = useState('');
  const [filterYear, setFilterYear] = useState('');
  const [searchText, setSearchText] = useState('');

  useEffect(() => {
    setLoading(true);
    getTrainingCourses()
      .then(data => { setCourses(data); setLoading(false); })
      .catch(() => { setCourses([]); setLoading(false); });
  }, []);

  // 筛选
  const filteredCourses = useMemo(() => {
    return courses.filter(c => {
      if (filterCategory && c.category !== filterCategory) return false;
      if (filterYear && !c.date.startsWith(filterYear)) return false;
      if (searchText) {
        const text = `${c.title} ${c.description} ${c.category}`.toLowerCase();
        if (!searchText.toLowerCase().includes(text.toLowerCase()) && !text.includes(searchText.toLowerCase())) return false;
      }
      return true;
    });
  }, [courses, filterCategory, filterYear, searchText]);

  // 分类统计
  const categories = useMemo(() => {
    const counts: Record<string, number> = {};
    courses.forEach(c => { counts[c.category] = (counts[c.category] || 0) + 1; });
    return Object.entries(counts).map(([name, count]) => ({ name, count }));
  }, [courses]);

  // 年份统计
  const years = useMemo(() => {
    const counts: Record<string, number> = {};
    courses.forEach(c => {
      const y = c.date.slice(0, 4);
      if (y) counts[y] = (counts[y] || 0) + 1;
    });
    return Object.entries(counts).sort((a, b) => b[0].localeCompare(a[0])).map(([name, count]) => ({ name, count }));
  }, [courses]);

  // 来源统计
  const sources = useMemo(() => {
    const counts: Record<string, number> = {};
    courses.forEach(c => { counts[c.source] = (counts[c.source] || 0) + 1; });
    return Object.entries(counts).map(([name, count]) => ({ name, count }));
  }, [courses]);

  // 视频播放页
  if (selectedCourse) {
    const catStyle = getCategoryStyle(selectedCourse.category);
    return (
      <div style={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
        {/* 头部 */}
        <div style={{
          padding: '10px 20px', background: 'white',
          borderBottom: '1px solid #e2e8f0',
          display: 'flex', alignItems: 'center', gap: 12, flexShrink: 0,
        }}>
          <button onClick={() => setSelectedCourse(null)}
            style={{
              padding: '6px 14px', border: '1px solid #e2e8f0', borderRadius: 6,
              background: 'white', cursor: 'pointer', fontSize: 13, color: '#6b7280',
            }}>
            ← 返回列表
          </button>
          <span style={{
            fontSize: 11, padding: '2px 8px', borderRadius: 4,
            background: catStyle.bg, color: catStyle.color, fontWeight: 500,
          }}>{selectedCourse.category}</span>
          <span style={{ fontSize: 14, fontWeight: 600, color: '#1e293b', flex: 1 }}>
            {selectedCourse.title}
          </span>
          <a href={selectedCourse.url} target="_blank" rel="noreferrer"
            style={{ fontSize: 12, color: '#ea580c', textDecoration: 'none' }}>
            在新窗口打开 ↗
          </a>
        </div>

        {/* iframe 播放 */}
        <div style={{ flex: 1, position: 'relative', overflow: 'hidden', background: '#1e293b' }}>
          <iframe
            src={selectedCourse.url}
            title={selectedCourse.title}
            style={{ width: '100%', height: '100%', border: 'none' }}
            sandbox="allow-same-origin allow-scripts allow-forms allow-popups"
          />
        </div>

        {/* 课程信息 */}
        <div style={{
          padding: '12px 20px', background: 'white',
          borderTop: '1px solid #e2e8f0', flexShrink: 0,
        }}>
          <div style={{ fontSize: 13, color: '#64748b', lineHeight: 1.6 }}>
            {selectedCourse.description}
          </div>
          <div style={{ display: 'flex', gap: 12, marginTop: 6, fontSize: 12, color: '#94a3b8' }}>
            <span>📅 {selectedCourse.date}</span>
            <span>来源: {selectedCourse.source}</span>
          </div>
        </div>
      </div>
    );
  }

  // 课程列表页
  return (
    <div style={{ height: '100%', display: 'flex' }}>
      {/* 左侧筛选栏 — 无数据时隐藏 */}
      {courses.length > 0 && (
      <div style={{
        width: 200, minWidth: 200, background: 'white',
        borderRight: '1px solid #e2e8f0', display: 'flex', flexDirection: 'column',
        overflow: 'auto',
      }}>
        {/* 课程分类 */}
        <div style={{ padding: '14px 16px 8px' }}>
          <div style={{ fontSize: 13, fontWeight: 600, color: '#1e293b', marginBottom: 10 }}>
            课程分类
          </div>
        </div>
        <div style={{ padding: '0 8px' }}>
          <div
            onClick={() => setFilterCategory('')}
            style={{
              padding: '8px 12px', borderRadius: 6, cursor: 'pointer',
              background: !filterCategory ? '#fff7ed' : 'transparent',
              display: 'flex', alignItems: 'center', justifyContent: 'space-between',
              transition: 'background 0.15s',
            }}
            onMouseEnter={e => { if (filterCategory) e.currentTarget.style.background = '#f8fafc'; }}
            onMouseLeave={e => { if (filterCategory) e.currentTarget.style.background = 'transparent'; }}
          >
            <span style={{ fontSize: 13, fontWeight: !filterCategory ? 600 : 400, color: !filterCategory ? '#ea580c' : '#475569' }}>
              全部课程
            </span>
            <span style={{ fontSize: 11, color: '#94a3b8' }}>{courses.length}</span>
          </div>
          {categories.map(cat => {
            const cs = getCategoryStyle(cat.name);
            const isActive = filterCategory === cat.name;
            return (
              <div
                key={cat.name}
                onClick={() => setFilterCategory(isActive ? '' : cat.name)}
                style={{
                  padding: '8px 12px', borderRadius: 6, cursor: 'pointer',
                  background: isActive ? cs.bg : 'transparent',
                  display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                  transition: 'background 0.15s',
                }}
                onMouseEnter={e => { if (!isActive) e.currentTarget.style.background = '#f8fafc'; }}
                onMouseLeave={e => { if (!isActive) e.currentTarget.style.background = 'transparent'; }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <span style={{ width: 6, height: 6, borderRadius: '50%', background: cs.color }} />
                  <span style={{ fontSize: 13, fontWeight: isActive ? 600 : 400, color: isActive ? cs.color : '#475569' }}>
                    {cat.name}
                  </span>
                </div>
                <span style={{ fontSize: 11, color: '#94a3b8' }}>{cat.count}</span>
              </div>
            );
          })}
        </div>

        {/* 时间 */}
        <div style={{ padding: '14px 16px 8px', marginTop: 8, borderTop: '1px solid #f1f5f9' }}>
          <div style={{ fontSize: 13, fontWeight: 600, color: '#1e293b', marginBottom: 10 }}>
            时间
          </div>
        </div>
        <div style={{ padding: '0 8px' }}>
          <div
            onClick={() => setFilterYear('')}
            style={{
              padding: '8px 12px', borderRadius: 6, cursor: 'pointer',
              background: !filterYear ? '#fff7ed' : 'transparent',
              display: 'flex', alignItems: 'center', justifyContent: 'space-between',
            }}
          >
            <span style={{ fontSize: 13, fontWeight: !filterYear ? 600 : 400, color: !filterYear ? '#ea580c' : '#475569' }}>
              全部
            </span>
          </div>
          {years.map(y => {
            const isActive = filterYear === y.name;
            return (
              <div
                key={y.name}
                onClick={() => setFilterYear(isActive ? '' : y.name)}
                style={{
                  padding: '8px 12px', borderRadius: 6, cursor: 'pointer',
                  background: isActive ? '#fff7ed' : 'transparent',
                  display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                }}
              >
                <span style={{ fontSize: 13, fontWeight: isActive ? 600 : 400, color: isActive ? '#ea580c' : '#475569' }}>
                  {y.name}年
                </span>
                <span style={{ fontSize: 11, color: '#94a3b8' }}>{y.count}</span>
              </div>
            );
          })}
        </div>

        {/* 来源 */}
        <div style={{ padding: '14px 16px 8px', marginTop: 8, borderTop: '1px solid #f1f5f9' }}>
          <div style={{ fontSize: 13, fontWeight: 600, color: '#1e293b', marginBottom: 10 }}>
            来源
          </div>
        </div>
        <div style={{ padding: '0 8px 16px' }}>
          {sources.map(s => (
            <div key={s.name} style={{
              padding: '8px 12px', borderRadius: 6,
              display: 'flex', alignItems: 'center', justifyContent: 'space-between',
            }}>
              <span style={{ fontSize: 13, color: '#475569' }}>{s.name}</span>
              <span style={{ fontSize: 11, color: '#94a3b8' }}>{s.count}</span>
            </div>
          ))}
        </div>
      </div>
      )}

      {/* 右侧课程列表 */}
      <div style={{ flex: 1, overflow: 'auto', background: '#fffbf5' }}>
        {/* 搜索栏 — 无数据时隐藏 */}
        {courses.length > 0 && (
        <div style={{
          padding: '16px 24px', display: 'flex', gap: 10, alignItems: 'center',
        }}>
          <input
            type="text"
            value={searchText}
            onChange={e => setSearchText(e.target.value)}
            placeholder="搜索课程名称、讲师..."
            style={{
              flex: 1, maxWidth: 400, padding: '8px 14px',
              border: '1px solid #e2e8f0', borderRadius: 8,
              fontSize: 13, outline: 'none', background: 'white',
            }}
          />
          <span style={{ fontSize: 12, color: '#94a3b8' }}>
            共 {filteredCourses.length} 个课程
          </span>
          <span style={{ flex: 1 }} />
          <select
            value={filterCategory}
            onChange={e => setFilterCategory(e.target.value)}
            style={{
              padding: '6px 12px', border: '1px solid #e2e8f0', borderRadius: 6,
              fontSize: 12, outline: 'none', background: 'white', color: '#64748b',
            }}
          >
            <option value="">全部分类</option>
            {categories.map(c => <option key={c.name} value={c.name}>{c.name}</option>)}
          </select>
        </div>
        )}

        {/* 课程卡片列表 */}
        {loading ? (
          <div style={{ padding: 60, textAlign: 'center', color: '#94a3b8', fontSize: 14 }}>
            加载中...
          </div>
        ) : courses.length === 0 ? (
          <div style={{
            textAlign: 'center', padding: '64px 24px', color: '#94a3b8',
          }}>
            <div style={{ fontSize: 40, marginBottom: 12 }}>🎬</div>
            <div style={{ fontSize: 15, fontWeight: 500, color: '#64748b', marginBottom: 6 }}>
              暂无课程
            </div>
            <div style={{ fontSize: 13, lineHeight: 1.6, maxWidth: 360, margin: '0 auto' }}>
              尚未上传培训课程资料，请在管理后台「培训课程」Tab 中添加课程。
            </div>
          </div>
        ) : filteredCourses.length === 0 ? (
          <div style={{
            textAlign: 'center', padding: '48px 24px', color: '#94a3b8',
          }}>
            <div style={{ fontSize: 32, marginBottom: 8 }}>🔍</div>
            <div style={{ fontSize: 14 }}>没有匹配筛选条件的课程</div>
          </div>
        ) : (
          <div style={{ padding: '0 24px 24px', display: 'flex', flexDirection: 'column', gap: 12 }}>
            {filteredCourses.map((course, idx) => {
              const cs = getCategoryStyle(course.category);
              const colors = ['#fef3c7', '#ede9fe', '#dbeafe', '#fce7f3', '#d1fae5', '#fee2e2'];
              const bgColors = ['#ea580c', '#7c3aed', '#2563eb', '#db2777', '#16a34a', '#dc2626'];
              const colorIdx = idx % colors.length;
              return (
                <div
                  key={course.id}
                  onClick={() => setSelectedCourse(course)}
                  style={{
                    background: 'white', borderRadius: 10, border: '1px solid #e2e8f0',
                    cursor: 'pointer', overflow: 'hidden',
                    display: 'flex', gap: 0, transition: 'all 0.15s',
                  }}
                  onMouseEnter={e => {
                    e.currentTarget.style.borderColor = '#ea580c';
                    e.currentTarget.style.boxShadow = '0 4px 12px rgba(234,88,12,0.1)';
                  }}
                  onMouseLeave={e => {
                    e.currentTarget.style.borderColor = '#e2e8f0';
                    e.currentTarget.style.boxShadow = 'none';
                  }}
                >
                  {/* 缩略图 */}
                  <div style={{
                    width: 140, minWidth: 140, height: 80,
                    background: colors[colorIdx],
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    position: 'relative',
                  }}>
                    {/* 播放按钮 */}
                    <div style={{
                      width: 32, height: 32, borderRadius: '50%',
                      background: 'rgba(255,255,255,0.9)',
                      display: 'flex', alignItems: 'center', justifyContent: 'center',
                    }}>
                      <div style={{
                        width: 0, height: 0,
                        borderTop: '7px solid transparent',
                        borderBottom: '7px solid transparent',
                        borderLeft: `12px solid ${bgColors[colorIdx]}`,
                        marginLeft: 3,
                      }} />
                    </div>
                    {/* 类型标签 */}
                    <span style={{
                      position: 'absolute', top: 6, right: 6,
                      background: 'rgba(0,0,0,0.5)', color: 'white',
                      padding: '1px 6px', borderRadius: 3, fontSize: 9,
                    }}>视频</span>
                  </div>

                  {/* 课程信息 */}
                  <div style={{
                    flex: 1, padding: '10px 16px',
                    display: 'flex', flexDirection: 'column', gap: 4, justifyContent: 'center',
                  }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <span style={{
                        fontSize: 10, padding: '2px 8px', borderRadius: 3,
                        background: cs.bg, color: cs.color, fontWeight: 500,
                      }}>{course.category}</span>
                      <span style={{ fontSize: 13, fontWeight: 600, color: '#1e293b' }}>
                        {course.title}
                      </span>
                    </div>
                    <div style={{ fontSize: 12, color: '#64748b', lineHeight: 1.5 }}>
                      {course.description}
                    </div>
                    <div style={{ display: 'flex', gap: 12, fontSize: 11, color: '#94a3b8' }}>
                      <span>📅 {course.date}</span>
                      <span>来源: {course.source}</span>
                      <span style={{ marginLeft: 'auto', color: '#ea580c', fontWeight: 500 }}>▶ 观看</span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
