/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useMemo, useEffect } from "react";
import { Search as SearchIcon, X, ChevronDown } from "lucide-react";
import { useColors } from "./ThemeContext";
import { EpcrRecord, UserAccount } from "../types/epcr";
import { BARANGAYS, CATEGORIES } from "../constants/cdrrmo";
import { TopBar } from "./Shell";
import { SectionCard } from "./Primitives";
import { RecordsScreen } from "./RecordsScreen";

function PillSelect({
  value,
  onChange,
  children,
}: {
  value: string;
  onChange: (v: string) => void;
  children: React.ReactNode;
}) {
  const { C, G } = useColors();
  const active = !String(value).startsWith("All") && value !== "";
  return (
    <div className="relative inline-flex items-center max-w-full">
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="eq-focus appearance-none cursor-pointer eq-display text-[13px] font-medium pl-3.5 sm:pl-4 pr-8 py-2 min-h-[38px] rounded-full border transition-colors max-w-full"
        style={{
          background: active ? G.brandSoft : "transparent",
          borderColor: active ? C.brand : C.lineStrong,
          color: active ? C.brand : C.text,
          outline: "none",
        }}
      >
        {children}
      </select>
      <ChevronDown size={13} className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2" style={{ color: active ? C.brand : C.textFaint }} />
    </div>
  );
}

export function SearchScreen({
  records,
  user,
  onNew,
  openRecord,
  editRecord,
  setArchived,
  initialFilters,
}: {
  records: EpcrRecord[];
  user: UserAccount;
  onNew: () => void;
  openRecord: (r: EpcrRecord) => void;
  editRecord: (r: EpcrRecord) => void;
  setArchived: (r: EpcrRecord, archived: boolean) => void;
  initialFilters?: { category?: string };
}) {
  const { C, G } = useColors();
  const [q, setQ] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [barangay, setBarangay] = useState("All barangays");
  const [category, setCategory] = useState(initialFilters?.category || "All categories");
  const [responder, setResponder] = useState("All responders");
  const [mechanismFilter, setMechanismFilter] = useState("All mechanisms");

  useEffect(() => {
    setCategory(initialFilters?.category || "All categories");
  }, [initialFilters]);

  const allResponders = useMemo(
    () => Array.from(new Set(records.map((r) => r.ownerName).filter(Boolean))).sort(),
    [records]
  );

  const allMechanisms = useMemo(() => {
    const s = new Set<string>();
    records.forEach((r) => r.mechanisms.forEach((m) => s.add(m)));
    return Array.from(s).sort();
  }, [records]);

  const filtered = useMemo(() => {
    const kw = q.trim().toLowerCase();
    return records.filter((r) => {
      const matchKw =
        !kw ||
        r.name.toLowerCase().includes(kw) ||
        r.id.toLowerCase().includes(kw) ||
        r.barangay.toLowerCase().includes(kw) ||
        r.location.toLowerCase().includes(kw) ||
        r.mechanismNotes.toLowerCase().includes(kw) ||
        r.mechanisms.some((m) => m.toLowerCase().includes(kw));

      const matchDateFrom = !dateFrom || r.date >= dateFrom;
      const matchDateTo = !dateTo || r.date <= dateTo;
      const matchBarangay = barangay === "All barangays" || r.barangay === barangay;
      const matchCategory = category === "All categories" || r.category === category;
      const matchResponder =
        responder === "All responders" ||
        r.ownerName === responder ||
        r.responders.includes(responder);
      const matchMechanism =
        mechanismFilter === "All mechanisms" ||
        r.mechanisms.includes(mechanismFilter);

      return matchKw && matchDateFrom && matchDateTo && matchBarangay && matchCategory && matchResponder && matchMechanism;
    });
  }, [records, q, dateFrom, dateTo, barangay, category, responder, mechanismFilter]);

  const hasFilters =
    q !== "" ||
    dateFrom !== "" ||
    dateTo !== "" ||
    barangay !== "All barangays" ||
    category !== "All categories" ||
    responder !== "All responders" ||
    mechanismFilter !== "All mechanisms";

  const reset = () => {
    setQ("");
    setDateFrom("");
    setDateTo("");
    setBarangay("All barangays");
    setCategory("All categories");
    setResponder("All responders");
    setMechanismFilter("All mechanisms");
  };

  return (
    <div>
      <TopBar eyebrow="Search & Retrieval" title="Incident Search Engine" />

      <div className="p-4 sm:p-6 lg:p-8 space-y-4 eq-enter">
        {/* Main search bar */}
        <div className="eq-card p-1.5 sm:p-2 shadow-sm">
          <div className="relative flex items-center">
            <SearchIcon size={18} className="absolute left-3.5 sm:left-4 shrink-0" style={{ color: C.textFaint }} />
            <input
              type="text"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search patient, ID, landmark, or notes..."
              className="eq-display w-full bg-transparent text-[14px] pl-10 sm:pl-12 pr-10 py-2.5 sm:py-3 outline-none placeholder:text-slate-400 dark:placeholder:text-slate-500"
              style={{ color: C.text }}
            />
            {q && (
              <button
                onClick={() => setQ("")}
                className="eq-focus absolute right-2.5 rounded-full p-1.5 cursor-pointer"
                style={{ color: C.textFaint }}
                title="Clear input"
              >
                <X size={15} />
              </button>
            )}
          </div>
        </div>

        {/* Filters pills */}
        <div className="flex flex-wrap items-center gap-2.5">
          <PillSelect value={barangay} onChange={setBarangay}>
            <option>All barangays</option>
            {BARANGAYS.map((b) => (
              <option key={b}>{b}</option>
            ))}
          </PillSelect>

          <PillSelect value={category} onChange={setCategory}>
            <option>All categories</option>
            {CATEGORIES.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </PillSelect>

          <PillSelect value={responder} onChange={setResponder}>
            <option>All responders</option>
            {allResponders.map((r) => (
              <option key={r}>{r}</option>
            ))}
          </PillSelect>

          {allMechanisms.length > 0 && (
            <PillSelect value={mechanismFilter} onChange={setMechanismFilter}>
              <option>All mechanisms</option>
              {allMechanisms.map((m) => (
                <option key={m}>{m}</option>
              ))}
            </PillSelect>
          )}

          <div className="flex items-center gap-2 w-full sm:w-auto">
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className="eq-focus eq-display eq-date-pill flex-1 min-w-0 sm:flex-none text-[12px] px-3 sm:px-3.5 py-2 min-h-[38px] rounded-full border cursor-pointer"
              style={{
                borderColor: dateFrom ? C.brand : C.lineStrong,
                background: dateFrom ? G.brandSoft : "transparent",
                color: dateFrom ? C.brand : C.textFaint,
                outline: "none",
              }}
              title="From date"
            />
            <span className="eq-display text-[12px] shrink-0" style={{ color: C.textFaint }}>—</span>
            <input
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className="eq-focus eq-display eq-date-pill flex-1 min-w-0 sm:flex-none text-[12px] px-3 sm:px-3.5 py-2 min-h-[38px] rounded-full border cursor-pointer"
              style={{
                borderColor: dateTo ? C.brand : C.lineStrong,
                background: dateTo ? G.brandSoft : "transparent",
                color: dateTo ? C.brand : C.textFaint,
                outline: "none",
              }}
              title="To date"
            />
          </div>

          {hasFilters && (
            <button
              onClick={reset}
              className="eq-focus flex items-center gap-1.5 eq-display text-[12px] px-3.5 py-2 min-h-[38px] rounded-full border transition-colors cursor-pointer"
              style={{ borderColor: C.lineStrong, color: C.textFaint }}
            >
              <X size={12} />
              <span>Reset</span>
            </button>
          )}

          <span className="ml-auto eq-data text-[12.5px] font-semibold" style={{ color: C.textFaint }}>
            {filtered.length} matching result{filtered.length !== 1 ? "s" : ""}
          </span>
        </div>

        {/* Results */}
        <SectionCard
          title={`${filtered.length} Result${filtered.length === 1 ? "" : "s"}`}
          eyebrow="Direct Record Lookup · Includes Active & Archived"
          noPad
        >
          {filtered.length > 0 ? (
            <RecordsScreen
              records={filtered}
              user={user}
              onNew={onNew}
              openRecord={openRecord}
              editRecord={editRecord}
              setArchived={setArchived}
              embedded
            />
          ) : (
            <div className="py-16 text-center">
              <SearchIcon size={26} className="mx-auto mb-3" style={{ color: C.textFaint }} />
              <p className="eq-display text-[15px] font-semibold mb-1" style={{ color: C.text }}>
                No records match your search criteria
              </p>
              <p className="eq-display text-[13px]" style={{ color: C.textFaint }}>
                Try widening your date range or clearing specific filter pills.
              </p>
            </div>
          )}
        </SectionCard>
      </div>
    </div>
  );
}
