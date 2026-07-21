import { useState } from 'react';
import './index.css';

import IndustryPage from './pages/IndustryPage';
import PricingPage from './pages/PricingPage';
import ProductPage from './pages/ProductPage';
import ServicePage from './pages/ServicePage';
import ScriptsPage from './pages/ScriptsPage';
import CasesPage from './pages/CasesPage';
import MarketingPage from './pages/MarketingPage';
import AdminPage from './pages/AdminPage';

type Tab = 'industry' | 'pricing' | 'product' | 'service' | 'scripts' | 'cases' | 'marketing';

const tabs: { id: Tab; label: string; icon: string; desc: string; module: string }[] = [
  { id: 'industry',  label: '行业准入', icon: '🌐', desc: '行业能不能做 · 准入白名单',       module: 'industry_access' },
  { id: 'pricing',   label: '产品报价', icon: '💰', desc: '套餐价格 · 服务内容',             module: 'pricing' },
  { id: 'product',   label: '产品介绍', icon: '📦', desc: '产品功能 · 特点说明',             module: 'product' },
  { id: 'service',   label: '服务流程', icon: '📋', desc: 'SOP · 交付流程',                  module: 'service' },
  { id: 'scripts',   label: '销售话术', icon: '💬', desc: '话术库 · 异议处理 · 快问快答',     module: 'sales' },
  { id: 'cases',     label: '成功案例', icon: '📊', desc: '行业案例 · 效果展示',             module: 'cases' },
  { id: 'marketing', label: '外宣素材', icon: '📢', desc: '宣传文案 · 推广素材',             module: 'marketing' },
];

export default function App() {
  const [activeTab, setActiveTab] = useState<Tab>('industry');
  const [showAdmin, setShowAdmin] = useState(false);

  if (showAdmin) {
    return <AdminPage onBack={() => setShowAdmin(false)} />;
  }

  const renderPage = () => {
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

  return (
    <div style={{ height: '100vh', display: 'flex', flexDirection: 'column', background: '#f8fafc', fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif' }}>
      {/* Top nav */}
      <div style={{
        background: 'white', borderBottom: '1px solid #e2e8f0',
        display: 'flex', alignItems: 'center', padding: '0 20px', height: 50, flexShrink: 0, gap: 12,
      }}>
        {/* Logo */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginRight: 12 }}>
          <div style={{
            width: 28, height: 28, background: 'linear-gradient(135deg, #2563eb, #7c3aed)',
            borderRadius: 7, display: 'flex', alignItems: 'center', justifyContent: 'center',
            color: 'white', fontSize: 13, fontWeight: 800,
          }}>G</div>
          <div>
            <div style={{ fontSize: 13, fontWeight: 700, color: '#1e293b' }}>GEO知识库</div>
            <div style={{ fontSize: 9, color: '#94a3b8', marginTop: -1 }}>内部使用 · 严禁外泄</div>
          </div>
        </div>

        {/* Tabs */}
        <div style={{ display: 'flex', gap: 2, flex: 1, overflowX: 'auto' }}>
          {tabs.map(tab => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              style={{
                padding: '5px 12px', border: 'none', cursor: 'pointer', borderRadius: 7, fontSize: 13,
                background: activeTab === tab.id ? '#eff6ff' : 'transparent',
                color: activeTab === tab.id ? '#2563eb' : '#4b5563',
                fontWeight: activeTab === tab.id ? 600 : 400,
                display: 'flex', alignItems: 'center', gap: 5,
                whiteSpace: 'nowrap',
              }}
            >
              <span>{tab.icon}</span>
              <span>{tab.label}</span>
            </button>
          ))}
        </div>

        {/* Admin btn */}
        <button
          onClick={() => setShowAdmin(true)}
          style={{
            padding: '5px 12px', border: '1px solid #e2e8f0', borderRadius: 7,
            background: 'white', cursor: 'pointer', fontSize: 13, color: '#6b7280',
            display: 'flex', alignItems: 'center', gap: 5, whiteSpace: 'nowrap',
          }}
        >
          管理后台
        </button>
      </div>

      {/* Content */}
      <div style={{ flex: 1, overflow: 'hidden', display: 'flex' }}>
        <div style={{ flex: 1, overflow: 'auto' }}>
          {renderPage()}
        </div>
      </div>
    </div>
  );
}
