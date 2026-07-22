/**
 * OverseasIndustryPage — 出海GEO 行业准入
 *
 * 没有文件上传，纯信息展示页面。
 * 展示行业准入规则、标准GEO vs 品牌GEO 判断逻辑。
 */

export default function OverseasIndustryPage() {
  return (
    <div style={{ height: '100%', overflow: 'auto', background: '#faf5ff' }}>
      <div style={{ maxWidth: 900, margin: '0 auto', padding: '32px 24px' }}>

        {/* 页面标题 */}
        <div style={{ marginBottom: 28 }}>
          <div style={{
            display: 'inline-flex', alignItems: 'center', gap: 6,
            background: '#7c3aed', color: 'white',
            padding: '3px 10px', borderRadius: 10, fontSize: 11, fontWeight: 600, marginBottom: 12,
          }}>出海GEO</div>
          <h1 style={{ fontSize: 24, fontWeight: 700, color: '#1e293b', margin: 0 }}>行业准入</h1>
          <p style={{ fontSize: 14, color: '#64748b', marginTop: 6 }}>
            出海GEO行业准入规则与判断标准
          </p>
        </div>

        {/* 卡片1: 准入总则 */}
        <div style={{
          background: 'white', borderRadius: 12, border: '1px solid #e9d5ff',
          padding: '24px 28px', marginBottom: 20,
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 16 }}>
            <div style={{
              width: 36, height: 36, borderRadius: 9,
              background: '#7c3aed', color: 'white',
              display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 18,
            }}>🌐</div>
            <div>
              <div style={{ fontSize: 16, fontWeight: 600, color: '#1e293b' }}>准入总则</div>
              <div style={{ fontSize: 12, color: '#94a3b8' }}>哪些行业可以做出海GEO</div>
            </div>
          </div>

          {/* 绿色框：可以做的 */}
          <div style={{
            background: '#f0fdf4', border: '1px solid #bbf7d0', borderRadius: 8,
            padding: '14px 18px', marginBottom: 12,
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 8 }}>
              <span style={{ fontSize: 16 }}>✅</span>
              <span style={{ fontSize: 13, fontWeight: 600, color: '#15803d' }}>准入行业</span>
            </div>
            <div style={{ fontSize: 13, color: '#374151', lineHeight: 1.7 }}>
              除 <b>黑五类</b>、<b>灰五类</b>、<b>金融</b> 行业外，其他行业均可以做出海GEO。
            </div>
          </div>

          {/* 红色框：禁止的 */}
          <div style={{
            background: '#fef2f2', border: '1px solid #fecaca', borderRadius: 8,
            padding: '14px 18px',
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 8 }}>
              <span style={{ fontSize: 16 }}>🚫</span>
              <span style={{ fontSize: 13, fontWeight: 600, color: '#dc2626' }}>禁止行业</span>
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {['黑五类', '灰五类', '金融'].map(item => (
                <span key={item} style={{
                  background: 'white', border: '1px solid #fecaca', borderRadius: 6,
                  padding: '4px 12px', fontSize: 13, color: '#dc2626', fontWeight: 500,
                }}>{item}</span>
              ))}
            </div>
          </div>
        </div>

        {/* 卡片2: 服务类型判断 */}
        <div style={{
          background: 'white', borderRadius: 12, border: '1px solid #e9d5ff',
          padding: '24px 28px', marginBottom: 20,
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 16 }}>
            <div style={{
              width: 36, height: 36, borderRadius: 9,
              background: '#7c3aed', color: 'white',
              display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 18,
            }}>⚖️</div>
            <div>
              <div style={{ fontSize: 16, fontWeight: 600, color: '#1e293b' }}>服务类型判断</div>
              <div style={{ fontSize: 12, color: '#94a3b8' }}>标准GEO服务 vs 品牌GEO服务</div>
            </div>
          </div>

          {/* 两栏对比 */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
            {/* 标准GEO */}
            <div style={{
              background: '#eff6ff', border: '2px solid #3b82f6', borderRadius: 10,
              padding: '18px 20px',
            }}>
              <div style={{
                display: 'inline-block', background: '#3b82f6', color: 'white',
                padding: '2px 10px', borderRadius: 10, fontSize: 11, fontWeight: 600, marginBottom: 10,
              }}>标准GEO服务</div>
              <div style={{ fontSize: 13, color: '#1e40af', fontWeight: 600, marginBottom: 8 }}>
                适用：实体产品出海企业
              </div>
              <div style={{ fontSize: 13, color: '#374151', lineHeight: 1.7, marginBottom: 12 }}>
                标准版产品（9800/19800/29800）面向拥有<b>实体产品</b>的出海企业。
              </div>
              {/* 价格 */}
              <div style={{
                background: 'white', borderRadius: 8, padding: '10px 14px',
                border: '1px solid #dbeafe',
              }}>
                {['¥9,800/年', '¥19,800/年', '¥29,800/年'].map((price, i) => (
                  <div key={i} style={{
                    display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                    padding: '4px 0', borderBottom: i < 2 ? '1px solid #f1f5f9' : 'none',
                  }}>
                    <span style={{ fontSize: 12, color: '#64748b' }}>套餐{i + 1}</span>
                    <span style={{ fontSize: 14, fontWeight: 600, color: '#3b82f6' }}>{price}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* 品牌GEO */}
            <div style={{
              background: '#faf5ff', border: '2px solid #8b5cf6', borderRadius: 10,
              padding: '18px 20px',
            }}>
              <div style={{
                display: 'inline-block', background: '#8b5cf6', color: 'white',
                padding: '2px 10px', borderRadius: 10, fontSize: 11, fontWeight: 600, marginBottom: 10,
              }}>品牌GEO服务</div>
              <div style={{ fontSize: 13, color: '#6d28d9', fontWeight: 600, marginBottom: 8 }}>
                适用：非实体产品出海业务
              </div>
              <div style={{ fontSize: 13, color: '#374151', lineHeight: 1.7, marginBottom: 12 }}>
                非实体产品需<b>单独评估</b>，并匹配品牌GEO服务方案。
              </div>
              {/* 非实体产品类型 */}
              <div style={{
                background: 'white', borderRadius: 8, padding: '10px 14px',
                border: '1px solid #e9d5ff',
              }}>
                <div style={{ fontSize: 12, color: '#94a3b8', marginBottom: 6 }}>非实体产品类型：</div>
                {['服务类', '游戏类', '软件类'].map(item => (
                  <span key={item} style={{
                    display: 'inline-block', background: '#f3e8ff', borderRadius: 4,
                    padding: '2px 8px', marginRight: 6, marginBottom: 4,
                    fontSize: 12, color: '#7c3aed', fontWeight: 500,
                  }}>{item}</span>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* 卡片3: 判断流程 */}
        <div style={{
          background: 'white', borderRadius: 12, border: '1px solid #e9d5ff',
          padding: '24px 28px',
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 16 }}>
            <div style={{
              width: 36, height: 36, borderRadius: 9,
              background: '#7c3aed', color: 'white',
              display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 18,
            }}>📋</div>
            <div>
              <div style={{ fontSize: 16, fontWeight: 600, color: '#1e293b' }}>判断流程</div>
              <div style={{ fontSize: 12, color: '#94a3b8' }}>客户咨询时的判断步骤</div>
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 0 }}>
            {[
              { step: 1, title: '检查行业准入', desc: '是否属于黑五类、灰五类、金融行业？', tag: '否 → 继续', tagColor: '#16a34a' },
              { step: 2, title: '判断产品类型', desc: '客户是否有实体产品？', tag: '是 → 标准GEO', tagColor: '#3b82f6' },
              { step: 3, title: '匹配服务方案', desc: '非实体产品 → 单独评估 → 品牌GEO服务', tag: '品牌GEO', tagColor: '#8b5cf6' },
            ].map((item, i) => (
              <div key={i} style={{ display: 'flex', gap: 14 }}>
                {/* 步骤号 + 竖线 */}
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
                  <div style={{
                    width: 28, height: 28, borderRadius: '50%',
                    background: '#7c3aed', color: 'white',
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    fontSize: 13, fontWeight: 600, flexShrink: 0,
                  }}>{item.step}</div>
                  {i < 2 && <div style={{ width: 2, flex: 1, background: '#e9d5ff', minHeight: 20 }} />}
                </div>
                {/* 内容 */}
                <div style={{ paddingBottom: i < 2 ? 16 : 0 }}>
                  <div style={{ fontSize: 14, fontWeight: 600, color: '#1e293b', marginBottom: 4 }}>
                    {item.title}
                  </div>
                  <div style={{ fontSize: 13, color: '#64748b', marginBottom: 6 }}>
                    {item.desc}
                  </div>
                  <span style={{
                    display: 'inline-block', background: `${item.tagColor}15`, color: item.tagColor,
                    padding: '2px 8px', borderRadius: 4, fontSize: 12, fontWeight: 500,
                  }}>{item.tag}</span>
                </div>
              </div>
            ))}
          </div>
        </div>

      </div>
    </div>
  );
}
