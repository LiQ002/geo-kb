/**
 * OverseasCasesPage — 出海GEO 成功案例
 *
 * 没有文件上传，提供外部在线案例查询入口。
 * 设计为卡片引导页，展示链接+密码+内部使用提示。
 */

const CASE_URL = 'https://oms.melark.com/#/geo-case?t=1783655329297';
const CASE_PASSWORD = 'Rocdesk88888888';

export default function OverseasCasesPage() {
  const handleOpen = () => {
    window.open(CASE_URL, '_blank');
  };

  const handleCopyPassword = () => {
    navigator.clipboard.writeText(CASE_PASSWORD).then(() => {
      const btn = document.getElementById('copy-pwd-btn');
      if (btn) {
        const original = btn.innerText;
        btn.innerText = '已复制';
        setTimeout(() => { btn.innerText = original; }, 2000);
      }
    });
  };

  const handleCopyLink = () => {
    navigator.clipboard.writeText(CASE_URL).then(() => {
      const btn = document.getElementById('copy-link-btn');
      if (btn) {
        const original = btn.innerText;
        btn.innerText = '已复制';
        setTimeout(() => { btn.innerText = original; }, 2000);
      }
    });
  };

  return (
    <div style={{ height: '100%', overflow: 'auto', background: '#faf5ff' }}>
      <div style={{ maxWidth: 700, margin: '0 auto', padding: '40px 24px' }}>

        {/* 标题 */}
        <div style={{ textAlign: 'center', marginBottom: 32 }}>
          <div style={{
            display: 'inline-flex', alignItems: 'center', gap: 6,
            background: '#7c3aed', color: 'white',
            padding: '3px 10px', borderRadius: 10, fontSize: 11, fontWeight: 600, marginBottom: 12,
          }}>出海GEO</div>
          <h1 style={{ fontSize: 24, fontWeight: 700, color: '#1e293b', margin: 0 }}>成功案例</h1>
          <p style={{ fontSize: 14, color: '#64748b', marginTop: 6 }}>
            在线查询出海GEO各行业成功案例
          </p>
        </div>

        {/* 主卡片 */}
        <div style={{
          background: 'white', borderRadius: 16, border: '1px solid #e9d5ff',
          padding: '32px 36px', marginBottom: 20,
          boxShadow: '0 4px 12px rgba(124,58,237,0.08)',
        }}>
          {/* 图标 */}
          <div style={{ textAlign: 'center', marginBottom: 20 }}>
            <div style={{
              width: 64, height: 64, borderRadius: 16,
              background: 'linear-gradient(135deg, #7c3aed, #6366f1)',
              display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
              fontSize: 30,
            }}>📊</div>
          </div>

          {/* 说明 */}
          <div style={{ fontSize: 14, color: '#374151', textAlign: 'center', lineHeight: 1.7, marginBottom: 24 }}>
            点击下方按钮进入在线案例查询系统，
            <br />
            输入访问密码后即可浏览各行业出海GEO成功案例
          </div>

          {/* 密码区 */}
          <div style={{
            background: '#faf5ff', border: '1px dashed #c4b5fd', borderRadius: 10,
            padding: '16px 20px', marginBottom: 20,
          }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
              <div>
                <div style={{ fontSize: 11, color: '#94a3b8', marginBottom: 2, letterSpacing: '0.5px' }}>访问密码</div>
                <div style={{ fontSize: 16, fontWeight: 600, color: '#7c3aed', fontFamily: 'monospace' }}>
                  {CASE_PASSWORD}
                </div>
              </div>
              <button
                id="copy-pwd-btn"
                onClick={handleCopyPassword}
                style={{
                  padding: '6px 14px', border: '1px solid #c4b5fd', borderRadius: 7,
                  background: 'white', cursor: 'pointer', fontSize: 13, color: '#7c3aed',
                  fontWeight: 500, whiteSpace: 'nowrap',
                  transition: 'all 0.15s',
                }}
              >
                复制密码
              </button>
            </div>
          </div>

          {/* 按钮组 */}
          <div style={{ display: 'flex', gap: 12 }}>
            {/* 主按钮：打开案例 */}
            <button
              onClick={handleOpen}
              style={{
                flex: 1, padding: '12px 20px', border: 'none', borderRadius: 10,
                background: 'linear-gradient(135deg, #7c3aed, #6366f1)', color: 'white',
                fontSize: 15, fontWeight: 600, cursor: 'pointer',
                display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
                boxShadow: '0 4px 12px rgba(124,58,237,0.3)',
                transition: 'all 0.15s',
              }}
              onMouseEnter={(e) => { e.currentTarget.style.transform = 'translateY(-1px)'; e.currentTarget.style.boxShadow = '0 6px 16px rgba(124,58,237,0.4)'; }}
              onMouseLeave={(e) => { e.currentTarget.style.transform = 'none'; e.currentTarget.style.boxShadow = '0 4px 12px rgba(124,58,237,0.3)'; }}
            >
              <span>🚀</span>
              <span>打开案例系统</span>
            </button>

            {/* 复制链接 */}
            <button
              id="copy-link-btn"
              onClick={handleCopyLink}
              style={{
                padding: '12px 18px', border: '1px solid #c4b5fd', borderRadius: 10,
                background: 'white', cursor: 'pointer', fontSize: 14, color: '#7c3aed',
                fontWeight: 500, whiteSpace: 'nowrap',
                transition: 'all 0.15s',
              }}
            >
              复制链接
            </button>
          </div>
        </div>

        {/* 内部提示 */}
        <div style={{
          background: '#fff7ed', border: '1px solid #fed7aa', borderRadius: 10,
          padding: '14px 18px', marginBottom: 20,
          display: 'flex', alignItems: 'flex-start', gap: 10,
        }}>
          <span style={{ fontSize: 18, flexShrink: 0 }}>⚠️</span>
          <div>
            <div style={{ fontSize: 13, fontWeight: 600, color: '#9a3412', marginBottom: 2 }}>
              内部使用提示
            </div>
            <div style={{ fontSize: 12, color: '#c2410c', lineHeight: 1.6 }}>
              此链接仅供内部查询案例使用，<b>请勿直接发送给客户</b>。
              如需向客户展示案例，请自行截图或整理后发送。
            </div>
          </div>
        </div>

        {/* 链接地址 */}
        <div style={{
          background: '#f8fafc', borderRadius: 8, padding: '10px 14px',
          border: '1px solid #e2e8f0',
        }}>
          <div style={{ fontSize: 11, color: '#94a3b8', marginBottom: 4, letterSpacing: '0.5px' }}>链接地址</div>
          <div style={{
            fontSize: 12, color: '#64748b', fontFamily: 'monospace',
            wordBreak: 'break-all',
          }}>{CASE_URL}</div>
        </div>
      </div>
    </div>
  );
}
