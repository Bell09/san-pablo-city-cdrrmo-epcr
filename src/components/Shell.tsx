/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useContext, ReactNode } from "react";
import {
  LayoutDashboard,
  FilePlus2,
  FolderOpen,
  Search as SearchIcon,
  BarChart3,
  Users,
  LogOut,
  Sun,
  Moon,
  PanelLeftClose,
  PanelLeft,
} from "lucide-react";
import { useColors, ThemeCtx } from "./ThemeContext";
import { CDRRMO_LOGO } from "../constants/cdrrmo";
import { UserAccount } from "../types/epcr";
import { initials } from "../utils/epcr";

export const NAV = [
  { key: "dashboard", label: "Dashboard", icon: LayoutDashboard, admin: false },
  { key: "epcr", label: "New EPCR", icon: FilePlus2, admin: false },
  { key: "records", label: "Patient Records", icon: FolderOpen, admin: false },
  { key: "search", label: "Search & Retrieval", icon: SearchIcon, admin: false },
  { key: "reports", label: "Reports & Analytics", icon: BarChart3, admin: false },
  { key: "users", label: "User Management", icon: Users, admin: true },
];

export function Shell({
  screen,
  setScreen,
  user,
  onLogout,
  children,
}: {
  screen: string;
  setScreen: (s: string) => void;
  user: UserAccount;
  onLogout: () => void;
  children: ReactNode;
}) {
  const { C, G, isDark } = useColors();
  const { toggle } = useContext(ThemeCtx);
  const [collapsed, setCollapsed] = useState(false);

  const sideW = collapsed ? 72 : 248;

  return (
    <div className="min-h-screen flex eq-display" style={{ background: G.page }}>
      <aside
        className="no-print eq-glass shrink-0 flex flex-col h-screen sticky top-0 z-20 transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]"
        style={{ width: sideW, background: G.sidebar, borderRight: `1px solid ${C.line}` }}
      >
        {/* Brand header */}
        <div
          className={"flex items-center border-b transition-all " + (collapsed ? "justify-center px-2 py-3.5" : "gap-3 px-4 py-3.5")}
          style={{ borderColor: C.line }}
        >
          <img
            src={CDRRMO_LOGO}
            alt="CDRRMO"
            className={`${collapsed ? "h-11 w-11" : "h-12 w-12"} shrink-0 object-contain rounded-full shadow-md border border-black/10 dark:border-white/20`}
          />
          {!collapsed && (
            <div className="leading-tight min-w-0 flex-1 overflow-hidden">
              <div className="font-extrabold text-[13.5px] truncate" style={{ color: C.text }}>CDRRMO</div>
              <div className="text-[11px] truncate font-medium" style={{ color: isDark ? C.textSoft : "#2e7d32" }}>San Pablo City EPCR</div>
            </div>
          )}
          {!collapsed && (
            <button
              onClick={toggle}
              className="eq-focus flex h-7 w-7 shrink-0 items-center justify-center rounded-lg transition-colors cursor-pointer"
              style={{ background: G.brandSoft, color: C.textSoft }}
              title={isDark ? "Switch to light mode" : "Switch to dark mode"}
            >
              {isDark ? <Sun size={14} color={C.gold} /> : <Moon size={14} color={C.textFaint} />}
            </button>
          )}
        </div>

        {/* Sidebar Collapse Toggle */}
        <div className={"pt-2 pb-1 " + (collapsed ? "flex justify-center" : "flex justify-end px-3")}>
          <button
            type="button"
            onClick={() => setCollapsed(!collapsed)}
            className="eq-focus flex h-7 w-7 items-center justify-center rounded-md transition-colors cursor-pointer"
            style={{ color: C.textFaint }}
            title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          >
            {collapsed ? <PanelLeft size={15} /> : <PanelLeftClose size={15} />}
          </button>
        </div>

        {/* Navigation items */}
        <nav className={"flex-1 overflow-y-auto eq-scroll py-2 space-y-1 " + (collapsed ? "px-2" : "px-3")}>
          {NAV.filter((n) => !n.admin || user.role === "Administrator").map((n) => {
            const active = screen === n.key || (screen === "detail" && n.key === "records") || (screen === "edit" && n.key === "records");
            return (
              <button
                key={n.key}
                onClick={() => setScreen(n.key)}
                title={collapsed ? n.label : undefined}
                className={
                  "eq-focus eq-nav-item w-full flex items-center rounded-xl text-[13px] font-semibold cursor-pointer " +
                  (collapsed ? "justify-center px-0 py-2.5" : "gap-3 px-3.5 py-2.5")
                }
                style={{
                  background: active ? G.brand : "transparent",
                  color: active ? "#fff" : C.textSoft,
                  boxShadow: active
                    ? isDark
                      ? "0 4px 18px rgba(2,132,199,0.35)"
                      : "0 4px 14px rgba(60,100,30,0.28)"
                    : "none",
                }}
              >
                <n.icon size={collapsed ? 18 : 16} />
                {!collapsed && <span>{n.label}</span>}
              </button>
            );
          })}
        </nav>

        {/* User profile card */}
        <div className={"border-t " + (collapsed ? "p-2" : "p-3")} style={{ borderColor: C.line }}>
          {collapsed ? (
            <div className="flex flex-col items-center gap-2">
              <div
                className="flex h-9 w-9 items-center justify-center rounded-full text-[11px] font-bold text-white shadow-sm"
                style={{ background: G.brand }}
                title={user.name}
              >
                {initials(user.name)}
              </div>
              <button
                onClick={toggle}
                className="eq-focus flex h-8 w-8 items-center justify-center rounded-lg cursor-pointer"
                style={{ background: G.brandSoft, color: C.textSoft }}
                title={isDark ? "Light mode" : "Dark mode"}
              >
                {isDark ? <Sun size={14} color={C.gold} /> : <Moon size={14} />}
              </button>
              <button
                onClick={onLogout}
                className="eq-focus flex h-8 w-8 items-center justify-center rounded-lg cursor-pointer"
                style={{ color: C.textFaint }}
                title="Sign out"
              >
                <LogOut size={14} />
              </button>
            </div>
          ) : (
            <>
              <div className="flex items-center gap-2.5 rounded-xl px-3 py-2.5 mb-1" style={{ background: G.brandSoft }}>
                <div
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[11px] font-bold text-white shadow-sm"
                  style={{ background: G.brand }}
                >
                  {initials(user.name)}
                </div>
                <div className="leading-tight min-w-0">
                  <div className="text-[12.5px] font-semibold truncate" style={{ color: C.text }}>{user.name}</div>
                  <div className="text-[11px] truncate" style={{ color: C.textFaint }}>{user.role}</div>
                </div>
              </div>
              <button
                onClick={onLogout}
                className="eq-focus w-full flex items-center gap-2 rounded-xl px-3 py-2 text-[12.5px] font-medium transition-colors cursor-pointer"
                style={{ color: C.textFaint }}
              >
                <LogOut size={14} />
                <span>Sign out</span>
              </button>
            </>
          )}
        </div>
      </aside>

      <main className="flex-1 min-w-0 overflow-y-auto eq-scroll transition-[margin] duration-300" style={{ maxHeight: "100vh" }}>
        {children}
      </main>
    </div>
  );
}

export function TopBar({
  title,
  right,
}: {
  eyebrow?: string;
  title: string;
  right?: ReactNode;
}) {
  const { C, isDark } = useColors();
  const topBg = isDark ? "rgba(9,13,22,0.98)" : "rgba(238,242,232,0.98)";

  return (
    <div
      className="no-print eq-glass flex items-center justify-between px-8 py-4 border-b sticky top-0 z-30"
      style={{ borderColor: C.line, background: topBg }}
    >
      <div>
        <h1 className="eq-display text-[19px] font-bold tracking-tight" style={{ color: C.text }}>
          {title}
        </h1>
      </div>
      <div className="flex items-center gap-2.5">{right}</div>
    </div>
  );
}
