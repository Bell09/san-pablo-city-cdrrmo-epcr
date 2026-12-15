/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useRef, useEffect, ReactNode, ButtonHTMLAttributes, InputHTMLAttributes, SelectHTMLAttributes, TextareaHTMLAttributes } from "react";
import { Check, ChevronDown, PenLine, Camera, X, AlertTriangle, LucideIcon } from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import { useColors } from "./ThemeContext";
import { InjuryMark, PhotoAttachment } from "../types/epcr";

export function Badge({ children, tone = "neutral" }: { children: ReactNode; tone?: "neutral" | "brand" | "stable" | "unstable" | "critical" | "gold" | "orange" }) {
  const { C, isDark } = useColors();
  const map = isDark
    ? {
        neutral: { bg: "rgba(255,255,255,0.08)", fg: C.textSoft },
        brand: { bg: "rgba(74,222,128,0.14)", fg: C.stable },
        stable: { bg: "rgba(74,222,128,0.14)", fg: C.stable },
        unstable: { bg: "rgba(251,191,36,0.16)", fg: C.unstable },
        critical: { bg: "rgba(248,113,113,0.16)", fg: C.critical },
        gold: { bg: "rgba(251,191,36,0.16)", fg: C.gold },
        orange: { bg: "rgba(251,146,60,0.18)", fg: "#fb923c" },
      }
    : {
        neutral: { bg: "rgba(77,107,34,0.09)", fg: C.textSoft },
        brand: { bg: "rgba(42,122,66,0.14)", fg: C.stable },
        stable: { bg: "rgba(42,122,66,0.14)", fg: C.stable },
        unstable: { bg: "rgba(192,120,32,0.15)", fg: C.unstable },
        critical: { bg: "rgba(184,48,48,0.14)", fg: C.critical },
        gold: { bg: "rgba(138,108,20,0.14)", fg: C.gold },
        orange: { bg: "rgba(249,115,22,0.15)", fg: "#ea580c" },
      };
  const t = map[tone] || map.neutral;
  return (
    <span
      className="eq-display inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold tracking-wide"
      style={{ background: t.bg, color: t.fg }}
    >
      {children}
    </span>
  );
}

export function SectionCard({
  title = "",
  eyebrow = "",
  action = null,
  children,
  noPad = false,
}: {
  title?: string;
  eyebrow?: string;
  action?: ReactNode;
  children: ReactNode;
  noPad?: boolean;
}) {
  const { C } = useColors();
  return (
    <div className="eq-card overflow-hidden">
      {(title || action) && (
        <div className="flex items-center justify-between px-6 py-4 border-b" style={{ borderColor: C.line }}>
          <div>
            {eyebrow && <p className="eq-data text-[10px] tracking-[0.12em] uppercase mb-0.5 font-medium" style={{ color: C.textFaint }}>{eyebrow}</p>}
            {title && <h3 className="eq-display text-[15px] font-semibold tracking-tight" style={{ color: C.text }}>{title}</h3>}
          </div>
          {action}
        </div>
      )}
      <div className={noPad ? "" : "p-6"}>{children}</div>
    </div>
  );
}

export function Field({ label, children, hint = "" }: { label: string; children: ReactNode; hint?: string }) {
  const { C } = useColors();
  return (
    <div className="flex flex-col gap-1.5">
      <span className="eq-display text-[12.5px] font-semibold" style={{ color: C.textSoft }}>{label}</span>
      {children}
      {hint && <span className="eq-display text-[11px]" style={{ color: C.textFaint }}>{hint}</span>}
    </div>
  );
}

export function TextInput({ className = "", ...props }: InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} className={"eq-display eq-input w-full px-3 py-2 text-[13.5px] transition-shadow " + className} />;
}

export function TextArea({ className = "", ...props }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea {...props} className={"eq-display eq-input w-full px-3 py-2 text-[13.5px] leading-relaxed resize-y transition-shadow " + className} />;
}

export function SelectInput({ children, ...props }: SelectHTMLAttributes<HTMLSelectElement>) {
  const { C } = useColors();
  return (
    <div className="relative">
      <select {...props} className="eq-display eq-input w-full appearance-none px-3 py-2 text-[13.5px] pr-8 transition-shadow">
        {children}
      </select>
      <ChevronDown size={13} className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2" style={{ color: C.textFaint }} />
    </div>
  );
}

export function SubLabel({ children }: { children: ReactNode }) {
  const { C } = useColors();
  return <p className="eq-data text-[10.5px] tracking-widest uppercase mb-3 font-semibold" style={{ color: C.textFaint }}>{children}</p>;
}

export function Segmented({
  options,
  value,
  onChange,
  tones,
  activeTextColor = "#fff",
}: {
  options: string[];
  value: string;
  onChange: (v: string) => void;
  tones?: Record<string, string>;
  activeTextColor?: string;
}) {
  const { C } = useColors();
  return (
    <div className="inline-flex rounded-xl border overflow-hidden p-0.5" style={{ borderColor: C.lineStrong, background: C.fieldBg }}>
      {options.map((o) => {
        const active = value === o;
        const bg = tones?.[o] ?? C.brand;
        return (
          <button
            key={o}
            type="button"
            onClick={() => onChange(o)}
            className="eq-display eq-focus eq-btn px-3.5 py-1.5 text-[12.5px] font-semibold rounded-lg"
            style={{
              background: active ? bg : "transparent",
              color: active ? activeTextColor : C.textSoft,
              boxShadow: active ? "0 1px 4px rgba(0,0,0,0.12)" : "none",
            }}
          >
            {o}
          </button>
        );
      })}
    </div>
  );
}

export function Toggle({ active, onClick, label }: { active: boolean; onClick: () => void; label: string }) {
  const { C, G, isDark } = useColors();
  return (
    <button
      onClick={onClick}
      type="button"
      className="eq-display eq-focus eq-btn inline-flex items-center gap-2 rounded-xl px-3 py-2 text-[12.5px] font-medium"
      style={{
        border: `1.5px solid ${active ? (isDark ? C.brandBright : C.brand) : C.lineStrong}`,
        background: active ? G.brandSoft : C.fieldBg,
        color: active ? (isDark ? C.brandBright : C.brand) : C.textSoft,
        boxShadow: active ? `0 0 0 3px ${isDark ? "rgba(74, 222, 128, 0.14)" : C.brand + "18"}` : "none",
      }}
    >
      <span
        className="flex h-4 w-4 shrink-0 items-center justify-center rounded-md transition-all duration-200"
        style={{
          background: active ? C.brand : "transparent",
          border: `1.5px solid ${active ? C.brand : C.lineStrong}`,
          transform: active ? "scale(1.05)" : "scale(1)",
        }}
      >
        {active && <Check size={10} color="#fff" strokeWidth={3} />}
      </span>
      {label}
    </button>
  );
}

export function PrimaryButton({
  children,
  onClick,
  icon: Icon,
  disabled = false,
  style: s,
  ...props
}: {
  children: ReactNode;
  onClick?: () => void;
  icon?: LucideIcon;
  disabled?: boolean;
} & ButtonHTMLAttributes<HTMLButtonElement>) {
  const { G } = useColors();
  return (
    <button
      onClick={onClick}
      type="button"
      disabled={disabled}
      className="eq-display eq-focus eq-btn eq-glow-brand inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-[13px] font-semibold disabled:opacity-40 disabled:transform-none cursor-pointer"
      style={{ background: G.brand, color: "#fff", ...s }}
      {...props}
    >
      {Icon && <Icon size={14} />}
      {children}
    </button>
  );
}

export function GhostButton({
  children,
  onClick,
  icon: Icon,
  disabled = false,
  style: s,
  ...props
}: {
  children: ReactNode;
  onClick?: () => void;
  icon?: LucideIcon;
  disabled?: boolean;
} & ButtonHTMLAttributes<HTMLButtonElement>) {
  const { C } = useColors();
  return (
    <button
      onClick={onClick}
      type="button"
      disabled={disabled}
      className="eq-display eq-focus eq-btn inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-[13px] font-semibold disabled:opacity-40 disabled:transform-none cursor-pointer"
      style={{ border: `1px solid ${C.lineStrong}`, background: C.fieldBg, color: C.text, ...s }}
      {...props}
    >
      {Icon && <Icon size={14} />}
      {children}
    </button>
  );
}

export function SignaturePad({
  value,
  onChange,
  label,
}: {
  value: string;
  onChange: (v: string) => void;
  label: string;
}) {
  const { C } = useColors();
  const ref = useRef<HTMLCanvasElement | null>(null);
  const drawing = useRef(false);
  const last = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const ctx = c.getContext("2d");
    if (!ctx) return;
    ctx.clearRect(0, 0, c.width, c.height);
    if (value) {
      const img = new Image();
      img.onload = () => ctx.drawImage(img, 0, 0, c.width, c.height);
      img.src = value;
    }
  }, [value]);

  const pos = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const c = ref.current!;
    const r = c.getBoundingClientRect();
    return {
      x: ((e.clientX - r.left) * c.width) / r.width,
      y: ((e.clientY - r.top) * c.height) / r.height,
    };
  };

  const stroke = (a: { x: number; y: number }, b: { x: number; y: number }) => {
    const ctx = ref.current?.getContext("2d");
    if (!ctx) return;
    ctx.strokeStyle = "#1c2914";
    ctx.lineWidth = 2.4;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  };

  return (
    <div>
      <div className="relative rounded-lg border overflow-hidden" style={{ borderColor: C.lineStrong, background: "#fbfcf7" }}>
        <canvas
          ref={ref}
          width={560}
          height={140}
          aria-label={label}
          className="block w-full h-[120px] cursor-crosshair"
          style={{ touchAction: "none" }}
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            drawing.current = true;
            const p = pos(e);
            last.current = p;
            stroke(p, { x: p.x + 0.1, y: p.y + 0.1 });
          }}
          onPointerMove={(e) => {
            if (!drawing.current || !last.current) return;
            const p = pos(e);
            stroke(last.current, p);
            last.current = p;
          }}
          onPointerUp={() => {
            if (!drawing.current) return;
            drawing.current = false;
            last.current = null;
            if (ref.current) onChange(ref.current.toDataURL("image/png"));
          }}
          onPointerCancel={() => {
            drawing.current = false;
          }}
        />
        {!value && (
          <span className="eq-display pointer-events-none absolute inset-0 flex items-center justify-center gap-2 text-[13px] italic" style={{ color: "#a4b087" }}>
            <PenLine size={14} /> Sign with finger, stylus, or mouse
          </span>
        )}
        <div className="pointer-events-none absolute left-4 right-4 bottom-5 border-b border-dashed" style={{ borderColor: "#c8d3ae" }} />
      </div>
      <div className="flex items-center justify-between mt-1.5">
        <span className="eq-display text-[11px]" style={{ color: C.textFaint }}>{label}</span>
        {value && (
          <button type="button" onClick={() => onChange("")} className="eq-display eq-focus text-[11.5px] font-semibold cursor-pointer" style={{ color: C.critical }}>
            Clear signature
          </button>
        )}
      </div>
    </div>
  );
}

export function SignatureImage({ value }: { value: string }) {
  const { C } = useColors();
  if (!value) return <span className="eq-display text-[13px] italic" style={{ color: C.textFaint }}>Not signed</span>;
  return <img src={value} alt="Signature" className="h-14 rounded border bg-[#fbfcf7] px-2 object-contain" style={{ borderColor: C.line }} />;
}

export { BodyDiagram3D as BodyDiagram } from "./BodyDiagram3D";

function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onerror = () => reject(new Error("read"));
    r.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error("decode"));
      img.onload = () => {
        const s = Math.min(1, 900 / Math.max(img.width, img.height));
        const c = document.createElement("canvas");
        c.width = Math.round(img.width * s);
        c.height = Math.round(img.height * s);
        c.getContext("2d")?.drawImage(img, 0, 0, c.width, c.height);
        resolve(c.toDataURL("image/jpeg", 0.72));
      };
      img.src = r.result as string;
    };
    r.readAsDataURL(file);
  });
}

export function PhotoUploader({
  photos,
  setPhotos,
  toast,
}: {
  photos: PhotoAttachment[];
  setPhotos: (p: PhotoAttachment[]) => void;
  toast: (msg: string, t?: "success" | "warn" | "info") => void;
}) {
  const { C } = useColors();
  const input = useRef<HTMLInputElement | null>(null);

  const onFiles = async (files: FileList | null) => {
    if (!files) return;
    const next = [...photos];
    for (const f of Array.from(files)) {
      if (next.length >= 6) {
        toast("Maximum of 6 photos per report.", "warn");
        break;
      }
      try {
        next.push({ id: Date.now() + next.length, name: f.name, url: await fileToDataUrl(f) });
      } catch {
        toast(`Could not process ${f.name}.`, "warn");
      }
    }
    setPhotos(next);
    if (input.current) input.current.value = "";
  };

  return (
    <div>
      <input
        ref={input}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={(e) => onFiles(e.target.files)}
      />
      <GhostButton icon={Camera} onClick={() => input.current?.click()}>
        Attach photo
      </GhostButton>
      {photos.length > 0 && (
        <div className="grid grid-cols-3 gap-2 mt-3">
          {photos.map((p) => (
            <div key={p.id} className="relative rounded-lg overflow-hidden border" style={{ borderColor: C.line }}>
              <img src={p.url} alt={p.name} className="h-20 w-full object-cover" />
              <button
                type="button"
                aria-label={`Remove ${p.name}`}
                onClick={() => setPhotos(photos.filter((x) => x.id !== p.id))}
                className="absolute top-1 right-1 flex h-5 w-5 items-center justify-center rounded-full bg-black/60 text-white cursor-pointer"
              >
                <X size={11} />
              </button>
            </div>
          ))}
        </div>
      )}
      <p className="eq-display text-[11px] mt-2" style={{ color: C.textFaint }}>
        {photos.length} / 6 photos · resized locally
      </p>
    </div>
  );
}

export function ErrorBox({ items }: { items: string[] }) {
  const { C } = useColors();
  if (!items.length) return null;
  return (
    <div
      className="rounded-xl border p-3.5 mb-5"
      role="alert"
      style={{ borderColor: "rgba(184,48,48,0.28)", background: "rgba(184,48,48,0.07)" }}
    >
      <div className="flex items-center gap-2 text-[13px] font-semibold mb-1" style={{ color: C.critical }}>
        <AlertTriangle size={14} /> Please resolve required fields:
      </div>
      <ul className="eq-display text-[12.5px] list-disc pl-6 space-y-0.5" style={{ color: C.critical }}>
        {items.map((i) => <li key={i}>{i}</li>)}
      </ul>
    </div>
  );
}

export function useToast() {
  const [toasts, setToasts] = useState<Array<{ id: number; msg: string; type: "success" | "warn" | "info" }>>([]);
  const { C } = useColors();

  const show = (msg: string, type: "success" | "warn" | "info" = "success") => {
    const id = Date.now();
    setToasts((t) => [...t, { id, msg, type }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 3500);
  };

  const iconColor = { success: C.stable, warn: C.unstable, info: C.brand };
  const borderColor = { success: C.stable, warn: C.unstable, info: C.brand };

  const ToastContainer = () => (
    <div className="fixed bottom-6 right-6 z-50 flex flex-col gap-2.5 pointer-events-none">
      <AnimatePresence mode="popLayout">
        {toasts.map((t) => (
          <motion.div
            key={t.id}
            layout
            initial={{ opacity: 0, y: 20, scale: 0.92 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -10, scale: 0.92 }}
            transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
            className="eq-display pointer-events-auto flex items-center gap-3 rounded-xl px-4 py-3 text-[13px] font-medium shadow-2xl eq-card"
            style={{ borderColor: borderColor[t.type], color: C.text, minWidth: 320 }}
          >
            <span
              className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-white text-[11px] font-bold shadow-sm"
              style={{ background: iconColor[t.type] }}
            >
              {t.type === "success" ? "✓" : t.type === "warn" ? "!" : "i"}
            </span>
            <span className="flex-1 eq-toast-msg">{t.msg}</span>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );

  return { show, ToastContainer };
}

export function severityTone(s: string): "critical" | "unstable" | "stable" {
  if (s === "Critical") return "critical";
  if (s === "Unstable") return "unstable";
  return "stable";
}

export function statusTone(s: string): "orange" | "neutral" | "brand" {
  return s === "Draft" ? "orange" : s === "Archived" ? "neutral" : "brand";
}
