"use client";

export default function AdminOverviewCard({ onOpen }: { onOpen: () => void }) {
  return <button type="button" className="settings-card settings-admin-entry" onClick={onOpen}>
      <div><strong>管理员 · 角色创建概况</strong><small>查看用户及角色创建情况</small></div>
      <b aria-hidden="true">&gt;</b>
    </button>;
}
