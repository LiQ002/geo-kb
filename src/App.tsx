import { useState, useEffect } from 'react';
import './index.css';
import {
  getModules, type ModuleInfo,
  isAdminAuthenticated, adminVerify,
} from './api';

import IndustryPage from './pages/IndustryPage';
import PricingPage from './pages/PricingPage';
import ProductPage from './pages/ProductPage';
import ServicePage from './pages/ServicePage';
import ScriptsPage from './pages/ScriptsPage';
import CasesPage from './pages/CasesPage';
import MarketingPage from './pages/MarketingPage';
import OverseasPage from './pages/OverseasPage';
import OverseasDiagnosisPage from './pages/OverseasDiagnosisPage';
import OverseasIndustryPage from './pages/OverseasIndustryPage';
import OverseasCasesPage from './pages/OverseasCasesPage';
import AdminPage from './pages/AdminPage';
import AdminLoginPage from './pages/AdminLoginPage';

type GeoScope = 'domestic' | 'overseas' | 'training';
type Tab = 'industry' | 'pricing' | 'product' | 'service' | 'scripts' | 'cases' | 'marketing' | 'diagnosis';

interface TabDef {
  id: Tab;
  label: string;
  icon: string;
  desc: string;
  module: string;
}

const domesticTabs: TabDef[] = [
  { id: 'industry',  label: '行业准入', icon: '🌐', desc: '行业能不能做 · 准入白名单',       module: 'industry_access' },
  { id: 'pricing',   label: '产品报价', icon: '💰', desc: '套餐价格 · 服务内容',             module: 'pricing' },
  { id: 'product',   label: '产品介绍', icon: '📦', desc: '产品功能 · 特点说明',             module: 'product' },
  { id: 'service',   label: '服务流程', icon: '📋', desc: 'SOP · 交付流程',                  module: 'service' },
  { id: 'cases',     label: '成功案例', icon: '📊', desc: '行业案例 · 效果展示',             module: 'cases' },
  { id: 'marketing', label: '外宣素材', icon: '📢', desc: '宣传文案 · 推广素材',             module: 'marketing' },
];

const overseasTabs: TabDef[] = [
  { id: 'industry',  label: '行业准入', icon: '🌐', desc: '行业能不能做 · 准入白名单',       module: 'overseas_industry_access' },
  { id: 'pricing',   label: '产品报价', icon: '💰', desc: '套餐价格 · 服务内容',             module: 'overseas_pricing' },
  { id: 'product',   label: '产品介绍', icon: '📦', desc: '产品功能 · 特点说明',             module: 'overseas_product' },
  { id: 'service',   label: '服务流程', icon: '📋', desc: 'SOP · 交付流程',                  module: 'overseas_service' },
  { id: 'diagnosis', label: '售前诊断', icon: '🔍', desc: 'AI可见度分析 · 诊断工具',        module: 'overseas_diagnosis' },
  { id: 'cases',     label: '成功案例', icon: '📊', desc: '在线查询 · 行业案例',             module: 'overseas_cases' },
  { id: 'marketing', label: '外宣素材', icon: '📢', desc: '宣传文案 · 推广素材',             module: 'overseas_marketing' },
];

const trainingTabs: TabDef[] = [
  { id: 'scripts', label: '销售培训资料', icon: '🎬', desc: '视频课程 · 场景对话 · 培训文档', module: 'sales' },
];

const scopeConfig: { key: GeoScope; label: string; color: string; icon: string }[] = [
  { key: 'domestic', label: '国内GEO', color: '#2563eb', icon: '🇨🇳' },
  { key: 'overseas', label: '出海GEO', color: '#7c3aed', icon: '🌍' },
  { key: 'training', label: '销售培训', color: '#ea580c', icon: '🎓' },
];

type AuthState = 'checking' | 'kb_ok' | 'admin_login' | 'admin_ok';

export default function App() {
  const [authState, setAuthState] = useState<AuthState>('checking');
  const [geoScope, setGeoScope] = useState<GeoScope>('domestic');
  const [activeTab, setActiveTab] = useState<Tab>('industry');
  const [showAdmin, setShowAdmin] = useState(false);
  const [modules, setModules] = useState<ModuleInfo[]>([]);

  // 初始认证检查
  useEffect(() => {
    async function checkAuth() {
      // 先检查管理后台模式
      if (window.location.hash === '#admin' || window.location.pathname.includes('admin')) {
        // 管理后台入口
        if (isAdminAuthenticated()) {
          const valid = await adminVerify();
          setAuthState(valid ? 'admin_ok' : 'admin_login');
        } else {
          setAuthState('admin_login');
        }
        return;
      }
      // 知识库入口 — 无需认证，直接进入
      setAuthState('kb_ok');
    }
    checkAuth();
  }, []);

  // KB 认证后加载模块
  useEffect(() => {
    if (authState === 'kb_ok') {
      getModules().then(setModules).catch(() => {});
    }
  }, [authState]);

  // 监听管理后台认证失效事件
  useEffect(() => {
    const handleAdminUnauthorized = () => setAuthState('admin_login');
    window.addEventListener('admin-unauthorized', handleAdminUnauthorized);
    return () => {
      window.removeEventListener('admin-unauthorized', handleAdminUnauthorized);
    };
  }, []);

  // 检查是否是管理后台 URL 入口
  useEffect(() => {
    if (window.location.hash === '#admin') {
      setShowAdmin(true);
    }
  }, []);

  // 认证检查中
  if (authState === 'checking') {
    return (
      <div style={{
        height: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center',
        background: '#f8fafc', color: '#94a3b8', fontSize: 14,
      }}>
        正在加载...
      </div>
    );
  }

  // 管理后台登录页
  if (authState === 'admin_login') {
    return <AdminLoginPage />;
  }

  // 管理后台模式
  if (authState === 'admin_ok' || showAdmin) {
    return (
      <AdminPage
        onBack={() => {
          setShowAdmin(false);
          setAuthState('kb_ok');
          // 清除 admin hash
          if (window.location.hash === '#admin') {
            history.replaceState(null, '', window.location.pathname);
          }
        }}
      />
    );
  }

  // 知识库正常页面
  const getTabs = (scope: GeoScope): TabDef[] => {
    if (scope === 'domestic') return domesticTabs;
    if (scope === 'overseas') return overseasTabs;
    return trainingTabs;
  };

  const handleScopeChange = (scope: GeoScope) => {
    setGeoScope(scope);
    if (scope === 'training') {
      setActiveTab('scripts');
    } else {
      setActiveTab('industry');
    }
  };

  const renderPage = () => {
    if (geoScope === 'training') {
      return <ScriptsPage />;
    }
    if (geoScope === 'overseas' && activeTab === 'diagnosis') {
      return <OverseasDiagnosisPage />;
    }
    if (geoScope === 'overseas' && activeTab === 'industry') {
      return <OverseasIndustryPage />;
    }
    if (geoScope === 'overseas' && activeTab === 'cases') {
      return <OverseasCasesPage />;
    }
    if (geoScope === 'overseas') {
      const tab = overseasTabs.find(t => t.id === activeTab) || overseasTabs[0];
      return <OverseasPage module={tab.module} moduleLabel={tab.label} activeTab={activeTab} />;
    }
    switch (activeTab) {
      case 'industry':  return <IndustryPage />;
      case 'pricing':   return <PricingPage />;
      case 'product':   return <ProductPage />;
      case 'service':   return <ServicePage />;
      case 'scripts':   return <ScriptsPage />;
      case 'cases':     return <CasesPage />;
      case 'marketing': return <MarketingPage />;
      default: return <IndustryPage />;
    }
  };

  const currentTabs = getTabs(geoScope);
  const scopeColor = scopeConfig.find(s => s.key === geoScope)?.color || '#2563eb';

  return (
    <div style={{ height: '100vh', display: 'flex', flexDirection: 'column', background: '#f8fafc', fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif' }}>
      {/* ───── 第一层：顶栏（品牌 + 一级导航 + 管理） ───── */}
      <div style={{
        background: '#1e293b', flexShrink: 0, height: 56,
        display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0 20px',
        boxShadow: '0 2px 8px rgba(0,0,0,0.15)', position: 'relative', zIndex: 10,
      }}>
        {/* Logo + 标题 */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexShrink: 0 }}>
          <div style={{
            width: 32, height: 32, background: 'linear-gradient(135deg, #3b82f6, #8b5cf6)',
            borderRadius: 8, display: 'flex', alignItems: 'center', justifyContent: 'center',
            color: 'white', fontSize: 15, fontWeight: 800, boxShadow: '0 2px 6px rgba(59,130,246,0.3)',
          }}>G</div>
          <div>
            <div style={{ fontSize: 15, fontWeight: 700, color: '#f8fafc', lineHeight: 1.2 }}>GEO知识库</div>
            <div style={{ fontSize: 10, color: '#94a3b8', marginTop: 1, letterSpacing: '0.5px' }}>内部使用 · 严禁外泄</div>
          </div>
        </div>

        {/* 一级 scope 导航 */}
        <div style={{ display: 'flex', gap: 2, background: '#0f172a', borderRadius: 10, padding: 3, border: '1px solid #334155' }}>
          {scopeConfig.map(s => {
            const active = geoScope === s.key;
            return (
              <button
                key={s.key}
                onClick={() => handleScopeChange(s.key)}
                style={{
                  padding: '5px 16px', border: 'none', cursor: 'pointer', borderRadius: 7, fontSize: 13,
                  background: active ? s.color : 'transparent',
                  color: active ? 'white' : '#94a3b8',
                  fontWeight: active ? 600 : 400,
                  display: 'flex', alignItems: 'center', gap: 6,
                  whiteSpace: 'nowrap',
                  boxShadow: active ? `0 2px 8px ${s.color}66` : 'none',
                  transition: 'all 0.2s',
                }}
              >
                <span>{s.icon}</span>
                <span>{s.label}</span>
              </button>
            );
          })}
        </div>

        {/* 管理后台按钮 */}
        <button
          onClick={() => {
            setShowAdmin(true);
            history.replaceState(null, '', '#admin');
          }}
          style={{
            padding: '6px 14px', border: '1px solid #475569', borderRadius: 7,
            background: '#334155', cursor: 'pointer', fontSize: 13, color: '#cbd5e1',
            display: 'flex', alignItems: 'center', gap: 5, whiteSpace: 'nowrap', flexShrink: 0,
            transition: 'all 0.15s',
          }}
        >
          ⚙️ 管理后台
        </button>
      </div>

      {/* ───── 第二层：二级 Tab 导航栏 ───── */}
      <div style={{
        background: 'white', flexShrink: 0, height: 44,
        display: 'flex', alignItems: 'center', padding: '0 20px',
        borderBottom: '1px solid #e2e8f0', position: 'relative', zIndex: 5,
        boxShadow: '0 1px 3px rgba(0,0,0,0.04)',
      }}>
        {/* 当前 scope 标签（竖线分隔，小标题） */}
        <div style={{
          fontSize: 12, fontWeight: 600, color: scopeColor, marginRight: 16,
          borderRight: '2px solid #e2e8f0', paddingRight: 16, display: 'flex', alignItems: 'center', gap: 5,
          whiteSpace: 'nowrap', flexShrink: 0, height: 24,
        }}>
          {scopeConfig.find(s => s.key === geoScope)?.icon}
          <span>{scopeConfig.find(s => s.key === geoScope)?.label}</span>
        </div>

        {/* 二级 Tabs */}
        <div style={{ display: 'flex', gap: 0, flex: 1, overflowX: 'auto', height: '100%', alignItems: 'stretch' }}>
          {currentTabs.map(tab => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                style={{
                  padding: '0 16px', border: 'none', cursor: 'pointer', fontSize: 13,
                  background: 'transparent',
                  color: active ? scopeColor : '#64748b',
                  fontWeight: active ? 600 : 400,
                  display: 'flex', alignItems: 'center', gap: 6,
                  whiteSpace: 'nowrap',
                  position: 'relative',
                  transition: 'color 0.15s',
                }}
              >
                <span>{tab.icon}</span>
                <span>{tab.label}</span>
                {/* 底部高亮条 */}
                {active && (
                  <div style={{
                    position: 'absolute', bottom: 0, left: 8, right: 8, height: 3,
                    background: scopeColor, borderRadius: '3px 3px 0 0',
                  }} />
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* ───── 第三层：内容区 ───── */}
      <div style={{ flex: 1, overflow: 'hidden', display: 'flex' }}>
        <div style={{ flex: 1, overflow: 'auto' }}>
          {renderPage()}
        </div>
      </div>
    </div>
  );
}
