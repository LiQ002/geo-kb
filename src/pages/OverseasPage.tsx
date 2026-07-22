import { useState } from 'react';
import ModuleBrowseView from '../components/ModuleBrowseView';

interface Props {
  module: string;
  moduleLabel: string;
  activeTab: string;
}

/**
 * OverseasPage — 出海GEO 模块页面
 *
 * 与国内GEO的区别：
 * - 不做 AI 问答（无 ragChat 搜索栏）
 * - 不做向量化（只展示文档资料）
 * - 只用 ModuleBrowseView 展示文档列表 + 详情预览
 *
 * 售前诊断 tab 由 App.tsx 单独处理（iframe 嵌入外部工具）
 */
export default function OverseasPage({ module, moduleLabel }: Props) {
  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
      {/* 页面标题栏 */}
      <div style={{
        padding: '12px 24px',
        background: '#faf5ff',
        borderBottom: '1px solid #e9d5ff',
        display: 'flex', alignItems: 'center', gap: 10,
        flexShrink: 0,
      }}>
        <span style={{
          background: '#7c3aed', color: 'white',
          padding: '2px 8px', borderRadius: 10, fontSize: 11, fontWeight: 600,
        }}>出海GEO</span>
        <span style={{ fontSize: 15, fontWeight: 600, color: '#1e293b' }}>{moduleLabel}</span>
        <span style={{ fontSize: 12, color: '#94a3b8' }}>
          海外市场专用资料
        </span>
      </div>

      {/* 文档浏览 */}
      <div style={{ flex: 1, overflow: 'auto' }}>
        <ModuleBrowseView module={module} />
      </div>
    </div>
  );
}
