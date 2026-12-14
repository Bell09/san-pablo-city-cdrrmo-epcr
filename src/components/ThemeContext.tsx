/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { createContext, useContext } from "react";

export const LC = {
  text: "#152110",
  textSoft: "#3d5230",
  textFaint: "#556e3f",
  line: "rgba(55, 85, 28, 0.25)",
  lineStrong: "rgba(45, 75, 20, 0.50)",
  brand: "#3d6b1e",
  brandBright: "#4f8a28",
  brandDeep: "#e8f0d8",
  gold: "#9a7810",
  goldDeep: "#f7ebb0",
  stable: "#1f7a3a",
  unstable: "#c07818",
  critical: "#c02828",
  fieldBg: "#ffffff",
};

export const LG = {
  page: "#eef2e8",
  sidebar: "rgba(255,255,255,0.92)",
  panel: "#ffffff",
  brand: "linear-gradient(145deg, #4a8a2a 0%, #2f5a18 55%, #264812 100%)",
  brandSoft: "rgba(61,107,30,0.08)",
  ink: "#f5f8ef",
  crash: "linear-gradient(145deg, #e89838 0%, #c06814 100%)",
  fire: "linear-gradient(145deg, #d04040 0%, #8a1c1c 100%)",
  medical: "linear-gradient(145deg, #3a8850 0%, #1e5a30 100%)",
  reports: "linear-gradient(145deg, rgba(234,179,8,0.10) 0%, rgba(239,68,68,0.07) 50%, rgba(22,163,74,0.10) 100%)",
  loginLeft: "radial-gradient(900px circle at 12% 28%, rgba(90,150,45,0.42), transparent 58%), radial-gradient(600px circle at 88% 78%, rgba(40,90,20,0.25), transparent 50%), linear-gradient(165deg, #1a2e0c 0%, #0c1406 100%)",
};

export const DC = {
  text: "#f8fafc",
  textSoft: "#94a3b8",
  textFaint: "#64748b",
  line: "rgba(255, 255, 255, 0.10)",
  lineStrong: "rgba(255, 255, 255, 0.18)",
  brand: "#38bdf8",
  brandBright: "#7dd3fc",
  brandDeep: "#0f172a",
  gold: "#facc15",
  goldDeep: "#422006",
  stable: "#22c55e",
  unstable: "#f59e0b",
  critical: "#ef4444",
  fieldBg: "#1e293b",
};

export const DG = {
  page: "#090d16",
  sidebar: "rgba(15, 23, 42, 0.96)",
  panel: "rgba(255, 255, 255, 0.04)",
  brand: "linear-gradient(145deg, #0284c7 0%, #0369a1 100%)",
  brandSoft: "rgba(56, 189, 248, 0.12)",
  ink: "rgba(255, 255, 255, 0.03)",
  crash: "linear-gradient(145deg, #ea580c 0%, #c2410c 100%)",
  fire: "linear-gradient(145deg, #dc2626 0%, #991b1b 100%)",
  medical: "linear-gradient(145deg, #16a34a 0%, #15803d 100%)",
  reports: "linear-gradient(145deg, rgba(250,204,21,0.10) 0%, rgba(239,68,68,0.08) 50%, rgba(34,197,94,0.10) 100%)",
  loginLeft: "radial-gradient(900px circle at 12% 28%, rgba(56,189,248,0.20), transparent 58%), radial-gradient(600px circle at 88% 78%, rgba(30,58,138,0.30), transparent 50%), linear-gradient(165deg, #0f172a 0%, #020617 100%)",
};

export interface ThemeContextType {
  isDark: boolean;
  toggle: () => void;
}

export const ThemeCtx = createContext<ThemeContextType>({ isDark: false, toggle: () => {} });

export function useColors() {
  const { isDark } = useContext(ThemeCtx);
  return { C: isDark ? DC : LC, G: isDark ? DG : LG, isDark };
}
