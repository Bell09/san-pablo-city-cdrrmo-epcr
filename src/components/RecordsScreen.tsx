/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useMemo, useEffect } from "react";
import { Trash2,
  FilePlus2,
  Search as SearchIcon,
  X,
  Eye,
  Pencil,
  RotateCcw,
  Archive,
  ArrowUp,
  ArrowDown,
  ChevronLeft,
  ChevronRight,
  Filter,
} from "lucide-react";
import { useColors } from "./ThemeContext";
import { EpcrRecord, UserAccount } from "../types/epcr";
import { CATEGORIES } from "../constants/cdrrmo";
import { fmtDate, fmtStamp, initials, canEditRecord, canManageRecord } from "../utils/epcr";
import { TopBar } from "./Shell";
import {
  PrimaryButton,
  GhostButton,
  TextInput,
  SelectInput,
  Badge,
  SectionCard,
  severityTone,
  statusTone,
} from "./Primitives";

const SEV_ORDER: Record<string, number> = { Stable: 0, Unstable: 1, Critical: 2 };

export function RecordsScreen({
  records,
  user,
  onNew,
  openRecord,
  editRecord,
  setArchived,
  onDelete,
  initialFilters,
  onClearInitialFilters,
}: {
  records: EpcrRecord[];
  user: UserAccount;
  onNew: () => void;
  openRecord: (r: EpcrRecord) => void;
  editRecord: (r: EpcrRecord) => void;
  setArchived: (r: EpcrRecord, archived: boolean) => void;
  /** Administrators only; omit to hide the delete action. */
  onDelete?: (r: EpcrRecord) => void;
  initialFilters?: {
    category?: string;
    status?: string;
    severity?: string;
    search?: string;
  };
  onClearInitialFilters?: () => void;
}) {
  const { C, G, isDark } = useColors();
  const [filterSeverity, setFilterSeverity] = useState(initialFilters?.severity ?? "All");
  const [filterStatus, setFilterStatus] = useState(initialFilters?.status ?? "Active");
  const [filterCategory, setFilterCategory] = useState(initialFilters?.category ?? "All");
  const [search, setSearch] = useState(initialFilters?.search ?? "");
  const [sort, setSort] = useState<{ key: string; dir: number }>({ key: "date", dir: -1 });
  const [page, setPage] = useState(0);

  useEffect(() => {
    if (initialFilters) {
      if (initialFilters.severity !== undefined) setFilterSeverity(initialFilters.severity);
      if (initialFilters.status !== undefined) setFilterStatus(initialFilters.status);
      if (initialFilters.category !== undefined) setFilterCategory(initialFilters.category);
      if (initialFilters.search !== undefined) setSearch(initialFilters.search);
      setPage(0);
    }
  }, [initialFilters]);

  const handleResetFilters = () => {
    setFilterSeverity("All");
    setFilterStatus("Active");
    setFilterCategory("All");
    setSearch("");
    setPage(0);
    onClearInitialFilters?.();
  };

  const pageSize = 8;
  const headerBg = isDark ? "rgba(255,255,255,0.03)" : "#f6f8f2";
  const rowHover = isDark ? "rgba(255,255,255,0.04)" : "#f6f8f2";

  const filtered = useMemo(() => {
    return records.filter((r) => {
      const matchSev = filterSeverity === "All" || r.severity === filterSeverity;
      const matchStat =
        filterStatus === "All"
          ? true
          : filterStatus === "Active"
          ? r.status !== "Archived"
          : r.status === filterStatus;
      const matchCat = filterCategory === "All" || r.category === filterCategory;
      const matchSearch =
        search === "" ||
        r.name.toLowerCase().includes(search.toLowerCase()) ||
        r.id.toLowerCase().includes(search.toLowerCase()) ||
        r.barangay.toLowerCase().includes(search.toLowerCase());

      return matchSev && matchStat && matchCat && matchSearch;
    });
  }, [records, filterSeverity, filterStatus, filterCategory, search]);

  const sorted = useMemo(() => {
    const getVal = (r: EpcrRecord) => {
      switch (sort.key) {
        case "severity":
          return SEV_ORDER[r.severity] ?? 0;
        case "name":
          return r.name.toLowerCase();
        case "date":
          return (r.lastEditedAt || r.createdAt || r.date) + String(r.controlNo).padStart(6, "0");
        default:
          return (r as unknown as Record<string, string | number>)[sort.key];
      }
    };
    return [...filtered].sort(
      (a, b) => (getVal(a) > getVal(b) ? 1 : getVal(a) < getVal(b) ? -1 : 0) * sort.dir
    );
  }, [filtered, sort]);

  const pages = Math.max(1, Math.ceil(sorted.length / pageSize));
  const pg = Math.min(page, pages - 1);
  const slice = sorted.slice(pg * pageSize, pg * pageSize + pageSize);

  const hasFilters =
    filterSeverity !== "All" || filterStatus !== "Active" || filterCategory !== "All" || search !== "";

  const cols = [
    { label: "Incident ID", key: "controlNo" },
    { label: "Patient", key: "name" },
    { label: "Barangay", key: "barangay" },
    { label: "Category", key: "category" },
    { label: "Timestamp", key: "date" },
    { label: "Severity", key: "severity" },
    { label: "Status", key: "status" },
    { label: "Actions" },
  ];

  return (
    <div>
      <TopBar
        eyebrow={
          filterCategory !== "All"
            ? `Patient Records Management · Filtered by ${filterCategory}`
            : filterStatus === "Draft"
            ? "Patient Records Management · Filtered by Drafts"
            : filterSeverity !== "All"
            ? `Patient Records Management · Filtered by ${filterSeverity} Severity`
            : "Patient Records Management"
        }
        title="EPCR Registry"
        right={
          <PrimaryButton icon={FilePlus2} onClick={onNew}>
            New EPCR
          </PrimaryButton>
        }
      />

      <div className="p-4 sm:p-8 space-y-4 eq-enter">
        {/* Filters bar */}
        <div className="eq-card px-4 sm:px-5 py-4 flex items-center gap-3 flex-wrap">
          <div className="relative w-full sm:flex-1 sm:min-w-[200px] sm:max-w-[280px]">
            <SearchIcon size={14} className="absolute left-3.5 top-1/2 -translate-y-1/2" style={{ color: C.textFaint }} />
            <TextInput
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(0);
              }}
              placeholder="Search name, ID, or barangay…"
              className="pl-9"
            />
          </div>

          <div className="w-full sm:w-40">
            <SelectInput
              value={filterSeverity}
              onChange={(e) => {
                setFilterSeverity(e.target.value);
                setPage(0);
              }}
            >
              <option value="All">All Severities</option>
              <option value="Stable">Stable</option>
              <option value="Unstable">Unstable</option>
              <option value="Critical">Critical</option>
            </SelectInput>
          </div>

          <div className="w-full sm:w-40">
            <SelectInput
              value={filterStatus}
              onChange={(e) => {
                setFilterStatus(e.target.value);
                setPage(0);
              }}
            >
              <option value="Active">Active Records</option>
              <option value="Draft">Drafts</option>
              <option value="Submitted">Submitted</option>
              <option value="Archived">Archived</option>
              <option value="All">All Statuses</option>
            </SelectInput>
          </div>

          <div className="w-full sm:w-48">
            <SelectInput
              value={filterCategory}
              onChange={(e) => {
                setFilterCategory(e.target.value);
                setPage(0);
              }}
            >
              <option value="All">All Categories</option>
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </SelectInput>
          </div>

          {hasFilters && (
            <button
              onClick={handleResetFilters}
              className="eq-display eq-focus text-[12.5px] font-semibold flex items-center gap-1 cursor-pointer"
              style={{ color: C.critical }}
            >
              <X size={13} /> Clear
            </button>
          )}

          <span className="ml-auto eq-data text-[12px] font-medium" style={{ color: C.textFaint }}>
            {filtered.length} record{filtered.length !== 1 ? "s" : ""}
          </span>
        </div>

        {/* Active Filter Chips Strip */}
        {hasFilters && (
          <div className="flex items-center gap-2 flex-wrap px-1 text-[12px]">
            <span className="font-semibold" style={{ color: C.textFaint }}>Filtered by:</span>
            {filterCategory !== "All" && (
              <span
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full font-bold border transition-colors shadow-xs"
                style={{
                  background: isDark ? "rgba(224, 80, 80, 0.15)" : "#fee2e2",
                  borderColor: isDark ? "rgba(224, 80, 80, 0.4)" : "#fca5a5",
                  color: isDark ? "#fca5a5" : "#b91c1c",
                }}
              >
                Category: {filterCategory} ({filtered.length})
                <button
                  type="button"
                  onClick={() => {
                    setFilterCategory("All");
                    setPage(0);
                    onClearInitialFilters?.();
                  }}
                  className="hover:opacity-75 cursor-pointer ml-0.5"
                  title="Remove category filter"
                >
                  <X size={12} strokeWidth={2.5} />
                </button>
              </span>
            )}
            {filterStatus !== "Active" && (
              <span
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full font-bold border transition-colors shadow-xs"
                style={{
                  background: isDark ? "rgba(80, 140, 240, 0.15)" : "#e0e7ff",
                  borderColor: isDark ? "rgba(80, 140, 240, 0.4)" : "#a5b4fc",
                  color: isDark ? "#93c5fd" : "#1d4ed8",
                }}
              >
                Status: {filterStatus}
                <button
                  type="button"
                  onClick={() => {
                    setFilterStatus("Active");
                    setPage(0);
                    onClearInitialFilters?.();
                  }}
                  className="hover:opacity-75 cursor-pointer ml-0.5"
                  title="Remove status filter"
                >
                  <X size={12} strokeWidth={2.5} />
                </button>
              </span>
            )}
            {filterSeverity !== "All" && (
              <span
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full font-bold border transition-colors shadow-xs"
                style={{
                  background: isDark ? "rgba(230, 130, 30, 0.15)" : "#ffedd5",
                  borderColor: isDark ? "rgba(230, 130, 30, 0.4)" : "#fdba74",
                  color: isDark ? "#fdba74" : "#c2410c",
                }}
              >
                Severity: {filterSeverity}
                <button
                  type="button"
                  onClick={() => {
                    setFilterSeverity("All");
                    setPage(0);
                    onClearInitialFilters?.();
                  }}
                  className="hover:opacity-75 cursor-pointer ml-0.5"
                  title="Remove severity filter"
                >
                  <X size={12} strokeWidth={2.5} />
                </button>
              </span>
            )}
            {search && (
              <span
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full font-bold border transition-colors shadow-xs"
                style={{
                  background: isDark ? "rgba(120, 160, 70, 0.15)" : "#ecfccb",
                  borderColor: isDark ? "rgba(120, 160, 70, 0.4)" : "#bef264",
                  color: isDark ? "#bef264" : "#3f6212",
                }}
              >
                Query: &ldquo;{search}&rdquo;
                <button
                  type="button"
                  onClick={() => {
                    setSearch("");
                    setPage(0);
                    onClearInitialFilters?.();
                  }}
                  className="hover:opacity-75 cursor-pointer ml-0.5"
                  title="Clear search query"
                >
                  <X size={12} strokeWidth={2.5} />
                </button>
              </span>
            )}
            <button
              type="button"
              onClick={handleResetFilters}
              className="text-[12px] font-semibold underline cursor-pointer ml-1"
              style={{ color: C.brand }}
            >
              Reset all filters
            </button>
          </div>
        )}

        {/* Records table */}
        <SectionCard noPad>
          {filtered.length > 0 ? (
            <div>
              {/* Mobile card layout */}
              <div className="md:hidden">
                {slice.map((r, idx) => {
                  const editable = canEditRecord(r, user);
                  const manage = canManageRecord(r, user);
                  const isDraft = r.status === "Draft";
                  const draftBg = isDark ? "rgba(251, 146, 60, 0.10)" : "rgba(251, 146, 60, 0.11)";
                  return (
                    <div
                      key={r.id}
                      onClick={() => openRecord(r)}
                      className="p-4 space-y-3 cursor-pointer transition-colors active:bg-black/[0.03] dark:active:bg-white/[0.03]"
                      style={{
                        borderBottom: idx < slice.length - 1 ? `1px solid ${C.line}` : "none",
                        background: isDraft ? draftBg : undefined,
                        boxShadow: isDraft ? "inset 3px 0 0 #f97316" : undefined,
                        opacity: r.status === "Archived" ? 0.78 : 1,
                      }}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="eq-data text-[12.5px] font-bold" style={{ color: isDark ? C.brandBright : C.brand }}>
                          {r.id}
                        </span>
                        <div className="flex items-center gap-1.5 flex-wrap justify-end">
                          <Badge tone={severityTone(r.severity)}>{r.severity}</Badge>
                          <Badge tone={statusTone(r.status)}>{r.status}</Badge>
                        </div>
                      </div>

                      <div className="flex items-center gap-3 min-w-0">
                        <div
                          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-[11px] font-bold text-white shadow-sm"
                          style={{ background: G.brand }}
                        >
                          {initials(r.name || "?")}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="eq-display text-[14px] font-semibold truncate" style={{ color: C.text }}>
                            {r.name || "Unnamed patient"}
                          </div>
                          <div className="eq-display text-[12px] truncate" style={{ color: C.textSoft }}>
                            {r.category} · {r.barangay || "San Pablo City"}
                          </div>
                          <div className="eq-data text-[11px] mt-0.5 truncate" style={{ color: C.textFaint }}>
                            {fmtStamp(r.lastEditedAt || r.createdAt || r.date)}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 pt-0.5" onClick={(e) => e.stopPropagation()}>
                        <button
                          type="button"
                          onClick={() => openRecord(r)}
                          className="eq-focus eq-btn flex-1 inline-flex items-center justify-center gap-1.5 min-h-[38px] rounded-xl px-3 text-[12.5px] font-semibold cursor-pointer"
                          style={{ background: G.brandSoft, color: C.text }}
                        >
                          <Eye size={14} /> View
                        </button>
                        <button
                          type="button"
                          disabled={!editable}
                          onClick={() => editRecord(r)}
                          className="eq-focus eq-btn flex-1 inline-flex items-center justify-center gap-1.5 min-h-[38px] rounded-xl px-3 text-[12.5px] font-semibold disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
                          style={{ background: G.brandSoft, color: C.textSoft }}
                        >
                          <Pencil size={14} /> {r.status === "Draft" ? "Continue" : "Edit"}
                        </button>
                        {r.status !== "Draft" && (
                          <button
                            type="button"
                            disabled={!manage}
                            aria-label={r.status === "Archived" ? `Restore ${r.id}` : `Archive ${r.id}`}
                            title={r.status === "Archived" ? "Restore" : "Archive"}
                            onClick={() => setArchived(r, r.status !== "Archived")}
                            className="eq-focus eq-btn flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-xl disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
                            style={{ background: G.brandSoft, color: C.textSoft }}
                          >
                            {r.status === "Archived" ? <RotateCcw size={14} /> : <Archive size={14} />}
                          </button>
                        )}
                        {onDelete && user.role === "Administrator" && (
                          <button
                            type="button"
                            onClick={() => onDelete(r)}
                            aria-label={`Delete ${r.id}`}
                            title="Delete permanently"
                            className="eq-focus eq-btn flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-xl cursor-pointer"
                            style={{ background: "rgba(184,48,48,0.10)", color: C.critical }}
                          >
                            <Trash2 size={14} />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="hidden md:block">
              <div className="overflow-x-auto eq-scroll">
                <table className="w-full">
                  <thead>
                    <tr style={{ background: headerBg, borderBottom: `1px solid ${C.line}` }}>
                      {cols.map((c) => (
                        <th
                          key={c.label}
                          className="eq-data py-3.5 px-4 text-left text-[10.5px] uppercase tracking-wider font-semibold"
                          style={{ color: C.textFaint }}
                        >
                          {c.key ? (
                            <button
                              type="button"
                              className="eq-focus inline-flex items-center gap-1 uppercase tracking-wider cursor-pointer"
                              onClick={() =>
                                setSort((s) =>
                                  s.key === c.key ? { key: c.key, dir: s.dir * -1 } : { key: c.key, dir: 1 }
                                )
                              }
                            >
                              <span>{c.label}</span>
                              {sort.key === c.key &&
                                (sort.dir === 1 ? <ArrowUp size={11} /> : <ArrowDown size={11} />)}
                            </button>
                          ) : (
                            c.label
                          )}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {slice.map((r) => {
                      const editable = canEditRecord(r, user);
                      const manage = canManageRecord(r, user);
                      const isDraft = r.status === "Draft";
                      const draftBg = isDark ? "rgba(251, 146, 60, 0.10)" : "rgba(251, 146, 60, 0.11)";
                      const draftHover = isDark ? "rgba(251, 146, 60, 0.17)" : "rgba(251, 146, 60, 0.18)";
                      return (
                        <tr
                          key={r.id}
                          className="eq-row group cursor-pointer"
                          style={{
                            borderBottom: `1px solid ${C.line}`,
                            background: isDraft ? draftBg : undefined,
                            boxShadow: isDraft ? "inset 3px 0 0 #f97316" : undefined,
                            opacity: r.status === "Archived" ? 0.75 : 1,
                          }}
                          onClick={() => openRecord(r)}
                          onMouseEnter={(e) => (e.currentTarget.style.background = isDraft ? draftHover : rowHover)}
                          onMouseLeave={(e) => (e.currentTarget.style.background = isDraft ? draftBg : "")}
                        >
                          <td className="py-3.5 px-4 eq-data text-[12.5px] font-bold" style={{ color: C.brand }}>
                            {r.id}
                          </td>
                          <td className="py-3.5 px-4">
                            <div className="flex items-center gap-2.5">
                              <div
                                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[10px] font-bold text-white shadow-sm"
                                style={{ background: G.brand }}
                              >
                                {initials(r.name || "?")}
                              </div>
                              <span className="eq-display text-[13px] font-semibold" style={{ color: C.text }}>
                                {r.name || "Unnamed patient"}
                              </span>
                            </div>
                          </td>
                          <td className="py-3.5 px-4 eq-display text-[13px]" style={{ color: C.textSoft }}>
                            {r.barangay || "—"}
                          </td>
                          <td className="py-3.5 px-4 eq-display text-[13px]" style={{ color: C.textSoft }}>
                            {r.category}
                          </td>
                          <td
                            className="py-3.5 px-4 eq-data text-[12px] whitespace-nowrap"
                            style={{ color: C.textFaint }}
                            title={`Incident: ${fmtDate(r.date)} · Created: ${fmtStamp(r.createdAt)} · Updated: ${fmtStamp(r.lastEditedAt)}`}
                          >
                            <div>{fmtStamp(r.lastEditedAt || r.createdAt || r.date)}</div>
                            {r.lastEditedAt && r.createdAt && r.lastEditedAt !== r.createdAt && (
                              <div className="text-[10.5px] opacity-75 mt-0.5">
                                Created {fmtStamp(r.createdAt)}
                              </div>
                            )}
                          </td>
                          <td className="py-3.5 px-4">
                            <Badge tone={severityTone(r.severity)}>{r.severity}</Badge>
                          </td>
                          <td className="py-3.5 px-4">
                            <Badge tone={statusTone(r.status)}>{r.status}</Badge>
                          </td>
                          <td className="py-3.5 px-4">
                            <div className="flex items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
                              <button
                                type="button"
                                title="View"
                                onClick={() => openRecord(r)}
                                className="eq-focus eq-btn flex h-8 w-8 items-center justify-center rounded-lg cursor-pointer"
                                style={{ background: G.brandSoft, color: C.textSoft }}
                              >
                                <Eye size={14} />
                              </button>
                              <button
                                type="button"
                                title={
                                  editable
                                    ? r.status === "Draft"
                                      ? "Continue draft"
                                      : "Edit"
                                    : "You can only edit your own records"
                                }
                                disabled={!editable}
                                onClick={() => editRecord(r)}
                                className="eq-focus eq-btn flex h-8 w-8 items-center justify-center rounded-lg disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer"
                                style={{ background: G.brandSoft, color: C.textSoft }}
                              >
                                <Pencil size={14} />
                              </button>
                              {r.status !== "Draft" && (
                                <button
                                  type="button"
                                  title={r.status === "Archived" ? "Restore" : "Archive"}
                                  disabled={!manage}
                                  onClick={() => setArchived(r, r.status !== "Archived")}
                                  className="eq-focus eq-btn flex h-8 w-8 items-center justify-center rounded-lg disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer"
                                  style={{ background: G.brandSoft, color: C.textSoft }}
                                >
                                  {r.status === "Archived" ? <RotateCcw size={14} /> : <Archive size={14} />}
                                </button>
                              )}
                              {onDelete && user.role === "Administrator" && (
                                <button
                                  type="button"
                                  title="Delete permanently"
                                  aria-label={`Delete ${r.id}`}
                                  onClick={() => onDelete(r)}
                                  className="eq-focus eq-btn flex h-8 w-8 items-center justify-center rounded-lg cursor-pointer"
                                  style={{ background: "rgba(184,48,48,0.10)", color: C.critical }}
                                >
                                  <Trash2 size={14} />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {pages > 1 && (
                <div className="hidden md:flex items-center justify-between px-5 py-3 border-t" style={{ borderColor: C.line }}>
                  <span className="eq-data text-[12px]" style={{ color: C.textFaint }}>
                    {pg * pageSize + 1}–{Math.min(sorted.length, pg * pageSize + pageSize)} of {sorted.length}
                  </span>
                  <div className="flex items-center gap-2">
                    <GhostButton
                      icon={ChevronLeft}
                      disabled={pg === 0}
                      onClick={() => setPage(pg - 1)}
                      style={{ padding: "6px 12px" }}
                    >
                      Prev
                    </GhostButton>
                    <span className="eq-data text-[12px] font-semibold" style={{ color: C.textSoft }}>
                      Page {pg + 1} / {pages}
                    </span>
                    <GhostButton
                      disabled={pg >= pages - 1}
                      onClick={() => setPage(pg + 1)}
                      style={{ padding: "6px 12px" }}
                    >
                      Next <ChevronRight size={14} />
                    </GhostButton>
                  </div>
                </div>
              )}
              </div>

              {pages > 1 && (
                <div className="flex md:hidden items-center justify-between px-4 py-3 border-t" style={{ borderColor: C.line }}>
                  <span className="eq-data text-[12px]" style={{ color: C.textFaint }}>
                    {pg * pageSize + 1}–{Math.min(sorted.length, pg * pageSize + pageSize)} of {sorted.length}
                  </span>
                  <div className="flex items-center gap-2">
                    <GhostButton
                      icon={ChevronLeft}
                      disabled={pg === 0}
                      onClick={() => setPage(pg - 1)}
                      style={{ padding: "6px 12px" }}
                    >
                      Prev
                    </GhostButton>
                    <span className="eq-data text-[12px] font-semibold" style={{ color: C.textSoft }}>
                      {pg + 1} / {pages}
                    </span>
                    <GhostButton
                      disabled={pg >= pages - 1}
                      onClick={() => setPage(pg + 1)}
                      style={{ padding: "6px 12px" }}
                    >
                      Next <ChevronRight size={14} />
                    </GhostButton>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="py-16 text-center">
              <Filter size={24} className="mx-auto mb-3" style={{ color: C.textFaint }} />
              <p className="eq-display text-[15px] font-semibold" style={{ color: C.text }}>
                No matching reports found
              </p>
              <p className="eq-display text-[13px] mt-1" style={{ color: C.textFaint }}>
                Try adjusting your search criteria or resetting filters.
              </p>
            </div>
          )}
        </SectionCard>
      </div>
    </div>
  );
}
