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
  pending: "linear-gradient(135deg, rgba(239, 68, 68, 0.28) 0%, rgba(249, 115, 22, 0.24) 52%, rgba(251, 146, 60, 0.28) 100%)",
  loginLeft: "radial-gradient(900px circle at 12% 28%, rgba(90,150,45,0.42), transparent 58%), radial-gradient(600px circle at 88% 78%, rgba(40,90,20,0.25), transparent 50%), linear-gradient(165deg, #1a2e0c 0%, #0c1406 100%)",
};

export const DC = {
  text: "#eff5ef",
  textSoft: "#a6b8a8",
  textFaint: "#7c917e",
  line: "rgba(182, 214, 186, 0.11)",
  lineStrong: "rgba(182, 214, 186, 0.22)",
  brand: "#229252",
  brandBright: "#4ade80",
  brandDeep: "#0e1b12",
  gold: "#fbbf24",
  goldDeep: "rgba(251, 191, 36, 0.16)",
  stable: "#4ade80",
  unstable: "#fbbf24",
  critical: "#f87171",
  fieldBg: "#19221c",
};

export const DG = {
  page: "#0b0f0c",
  sidebar: "rgba(13, 19, 15, 0.96)",
  panel: "#131a15",
  brand: "linear-gradient(145deg, #279c59 0%, #166534 100%)",
  brandSoft: "rgba(74, 222, 128, 0.11)",
  ink: "rgba(255, 255, 255, 0.035)",
  crash: "linear-gradient(145deg, #d97706 0%, #9a3412 100%)",
  fire: "linear-gradient(145deg, #dc2626 0%, #7f1d1d 100%)",
  medical: "linear-gradient(145deg, #16a34a 0%, #14532d 100%)",
  reports: "linear-gradient(135deg, rgba(250, 204, 21, 0.16) 0%, rgba(248, 113, 113, 0.13) 50%, rgba(74, 222, 128, 0.16) 100%)",
  pending: "linear-gradient(135deg, rgba(248, 113, 113, 0.26) 0%, rgba(249, 115, 22, 0.22) 52%, rgba(251, 146, 60, 0.24) 100%)",
  loginLeft: "radial-gradient(900px circle at 12% 28%, rgba(52, 211, 153, 0.22), transparent 58%), radial-gradient(600px circle at 88% 78%, rgba(22, 101, 52, 0.30), transparent 50%), linear-gradient(165deg, #0d1710 0%, #060a07 100%)",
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
