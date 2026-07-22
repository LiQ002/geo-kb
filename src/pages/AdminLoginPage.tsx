import { useState } from 'react';
import { adminLogin } from '../api';

export default function AdminLoginPage() {
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    if (!password) return;
    setLoading(true);
    setError('');
    try {
      await adminLogin(password);
      window.location.replace(window.location.pathname + window.location.search);
    } catch (err: any) {
      setError(err?.message || '登录失败');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div style={{
      minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center',
      background: 'linear-gradient(135deg, #78716c 0%, #44403c 100%)',
    }}>
      <div style={{
        width: 360, background: 'white', borderRadius: 16,
        padding: '36px 28px', boxShadow: '0 20px 60px rgba(0,0,0,0.3)',
      }}>
        <div style={{ textAlign: 'center', marginBottom: 28 }}>
          <div style={{
            width: 48, height: 48, borderRadius: 12, margin: '0 auto 12px',
            background: '#1e293b',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            fontSize: 22, color: 'white', fontWeight: 700,
          }}>A</div>
          <div style={{ fontSize: 18, fontWeight: 700, color: '#1e293b' }}>管理后台</div>
          <div style={{ fontSize: 12, color: '#94a3b8', marginTop: 4 }}>
            GEO 知识库管理系统
          </div>
        </div>

        <form onSubmit={handleLogin}>
          <div style={{ marginBottom: 14 }}>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="管理密码"
              autoFocus
              style={{
                width: '100%', padding: '11px 14px',
                border: `1px solid ${error ? '#ef4444' : '#e2e8f0'}`,
                borderRadius: 8, fontSize: 14, outline: 'none',
                boxSizing: 'border-box',
              }}
              onFocus={(e) => e.target.style.borderColor = '#1e293b'}
              onBlur={(e) => e.target.style.borderColor = error ? '#ef4444' : '#e2e8f0'}
            />
          </div>

          {error && (
            <div style={{ fontSize: 12, color: '#ef4444', marginBottom: 12, textAlign: 'center' }}>
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={loading || !password}
            style={{
              width: '100%', padding: '11px',
              border: 'none', borderRadius: 8,
              background: loading ? '#94a3b8' : '#1e293b',
              color: 'white', fontSize: 14, fontWeight: 600,
              cursor: loading ? 'wait' : 'pointer',
            }}
          >
            {loading ? '验证中...' : '登录'}
          </button>
        </form>
      </div>
    </div>
  );
}
