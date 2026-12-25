"use client";

import { useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Coffee,
  RefreshCw,
  RotateCcw,
  Save,
  Stethoscope,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { api, ApiError } from "@/lib/api";
import { DAY_NAMES_FULL, formatClock24To12 } from "@/lib/clinic-date";
import type { Dentist, WorkingHour } from "@/types/clinic";

interface EditableDayRow {
  dayOfWeek: number;
  isWorking: boolean;
  startTime: string;
  endTime: string;
  hasBreak: boolean;
  breakStart: string;
  breakEnd: string;
}

function toMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
}

function normalizeWeekRows(hours: WorkingHour[]): EditableDayRow[] {
  const byDay = new Map<number, WorkingHour>();
  for (const h of hours) {
    byDay.set(h.dayOfWeek, h);
  }

  return Array.from({ length: 7 }, (_, dayOfWeek) => {
    const existing = byDay.get(dayOfWeek);
    if (!existing) {
      return {
        dayOfWeek,
        isWorking: false,
        startTime: "09:00",
        endTime: "17:00",
        hasBreak: true,
        breakStart: "13:00",
        breakEnd: "14:00",
      };
    }

    const hasBreak = Boolean(existing.breakStart && existing.breakEnd);
    return {
      dayOfWeek,
      isWorking: existing.isWorking,
      startTime: existing.startTime || "09:00",
      endTime: existing.endTime || "17:00",
      hasBreak,
      breakStart: existing.breakStart || "13:00",
      breakEnd: existing.breakEnd || "14:00",
    };
  });
}

function toApiPayload(
  rows: EditableDayRow[],
): Omit<WorkingHour, "id" | "dentistId">[] {
  return rows.map((row) => ({
    dayOfWeek: row.dayOfWeek,
    isWorking: row.isWorking,
    startTime: row.startTime,
    endTime: row.endTime,
    breakStart: row.isWorking && row.hasBreak ? row.breakStart : null,
    breakEnd: row.isWorking && row.hasBreak ? row.breakEnd : null,
  }));
}

export function AvailabilityView() {
  const { user } = useAuth();
  const isReceptionist = user?.role === "RECEPTIONIST";
  const currentDentistId = user?.dentistId ?? null;

  const [dentists, setDentists] = useState<Dentist[]>([]);
  const [selectedDentistId, setSelectedDentistId] = useState<string>("");
  const [refreshNonce, setRefreshNonce] = useState<number>(0);
  const [editorVersion, setEditorVersion] = useState<number>(0);
  const [resolvedKey, setResolvedKey] = useState<string>("");
  const [error, setError] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const requestKey = `dentists|${refreshNonce}`;
  const loading = resolvedKey !== requestKey;

  useEffect(() => {
    if (!toastMessage) return;
    const timer = setTimeout(() => setToastMessage(null), 4000);
    return () => clearTimeout(timer);
  }, [toastMessage]);

  useEffect(() => {
    let active = true;

    api.dentists
      .list()
      .then((list) => {
        if (!active) return;
        setDentists(list);
        setError(null);
        setResolvedKey(requestKey);
      })
      .catch((err) => {
        if (!active) return;
        setError(
          err instanceof ApiError
            ? err.message
            : "Failed to load dentist schedules.",
        );
        setResolvedKey(requestKey);
      });

    return () => {
      active = false;
    };
  }, [requestKey]);

  const visibleDentists = useMemo(() => {
    if (!isReceptionist && currentDentistId) {
      return dentists.filter((d) => d.id === currentDentistId);
    }
    return dentists;
  }, [dentists, isReceptionist, currentDentistId]);

  const activeDentist = useMemo(() => {
    if (visibleDentists.length === 0) return null;
    if (selectedDentistId) {
      const found = visibleDentists.find((d) => d.id === selectedDentistId);
      if (found) return found;
    }
    return visibleDentists[0];
  }, [visibleDentists, selectedDentistId]);

  function handleSaved(updatedDentist: Dentist) {
    setDentists((prev) =>
      prev.map((d) => (d.id === updatedDentist.id ? updatedDentist : d)),
    );
    setEditorVersion((v) => v + 1);
    setToastMessage(`Saved weekly availability for ${updatedDentist.name}.`);
  }

  return (
    <div className="space-y-6">
      {/* হেডার */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
            {isReceptionist ? "Dentist Availability" : "My Availability"}
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Configure weekly working hours, days off, and lunch breaks in Dhaka
            time (UTC+6). Changes apply immediately to slot availability.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setRefreshNonce((n) => n + 1)}
          disabled={loading}
          className="inline-flex items-center gap-2 self-start sm:self-auto rounded-xl border border-slate-200 bg-white hover:bg-slate-50 px-3.5 py-2 text-sm font-medium text-slate-700 transition cursor-pointer disabled:opacity-60"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
          Refresh
        </button>
      </div>

      {/* সাকসেস টোস্ট */}
      {toastMessage && (
        <div className="rounded-2xl bg-emerald-50 border border-emerald-200 px-4 py-3 flex items-center justify-between gap-3 text-sm text-emerald-800">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span className="font-medium">{toastMessage}</span>
          </div>
          <button
            type="button"
            onClick={() => setToastMessage(null)}
            className="text-xs font-semibold text-emerald-700 hover:underline cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* এরর ব্যানার */}
      {error && (
        <div className="rounded-2xl bg-red-50 border border-red-200 p-4 flex items-center justify-between gap-3 text-sm text-red-700">
          <div className="flex items-center gap-2.5">
            <AlertCircle className="w-5 h-5 shrink-0" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={() => setRefreshNonce((n) => n + 1)}
            className="text-xs font-semibold underline cursor-pointer"
          >
            Retry
          </button>
        </div>
      )}

      {loading ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center text-sm text-slate-500">
          Loading dentist schedules...
        </div>
      ) : !activeDentist ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center text-sm text-slate-500">
          No dentist profiles found.
        </div>
      ) : (
        <div className="space-y-5">
          {/* রিসেপশনিস্টের জন্য ডেন্টিস্ট সিলেক্টর কার্ড */}
          {isReceptionist && visibleDentists.length > 1 && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {visibleDentists.map((dentist) => {
                const isSelected = dentist.id === activeDentist.id;
                const workingDays = dentist.workingHours.filter(
                  (w) => w.isWorking,
                ).length;

                return (
                  <button
                    key={dentist.id}
                    type="button"
                    onClick={() => setSelectedDentistId(dentist.id)}
                    className={`text-left rounded-2xl border p-4 transition cursor-pointer ${
                      isSelected
                        ? "bg-teal-50/70 border-teal-500 ring-1 ring-teal-500/20"
                        : "bg-white border-slate-200 hover:border-slate-300"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className="w-3 h-3 rounded-full shrink-0"
                          style={{ backgroundColor: dentist.colorCode }}
                        />
                        <p className="text-sm font-bold text-slate-900 truncate">
                          {dentist.name}
                        </p>
                      </div>
                      <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-white border border-slate-200 text-slate-600 shrink-0">
                        {workingDays}d / wk
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 mt-1 truncate">
                      {dentist.specialization}
                    </p>
                  </button>
                );
              })}
            </div>
          )}

          {/* ৭ দিনের ওয়ার্কিং আওয়ার এডিটর */}
          <DentistHoursEditor
            key={`${activeDentist.id}-${editorVersion}`}
            dentist={activeDentist}
            onSaved={handleSaved}
          />
        </div>
      )}
    </div>
  );
}

function DentistHoursEditor({
  dentist,
  onSaved,
}: {
  dentist: Dentist;
  onSaved: (updated: Dentist) => void;
}) {
  const initialRows = useMemo(
    () => normalizeWeekRows(dentist.workingHours),
    [dentist.workingHours],
  );

  const [rows, setRows] = useState<EditableDayRow[]>(initialRows);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const hasChanges = useMemo(
    () => JSON.stringify(rows) !== JSON.stringify(initialRows),
    [rows, initialRows],
  );

  const weeklyStats = useMemo(() => {
    let workingDays = 0;
    let totalMinutes = 0;

    for (const row of rows) {
      if (!row.isWorking) continue;
      workingDays += 1;
      const start = toMinutes(row.startTime);
      const end = toMinutes(row.endTime);
      if (end > start) {
        let dayMin = end - start;
        if (row.hasBreak) {
          const bStart = toMinutes(row.breakStart);
          const bEnd = toMinutes(row.breakEnd);
          if (bEnd > bStart) {
            dayMin -= bEnd - bStart;
          }
        }
        totalMinutes += Math.max(0, dayMin);
      }
    }

    return {
      workingDays,
      offDays: 7 - workingDays,
      weeklyHours: (totalMinutes / 60).toFixed(1).replace(/\.0$/, ""),
    };
  }, [rows]);

  function updateRow(dayOfWeek: number, patch: Partial<EditableDayRow>) {
    setFormError(null);
    setRows((prev) =>
      prev.map((row) =>
        row.dayOfWeek === dayOfWeek ? { ...row, ...patch } : row,
      ),
    );
  }

  function validateRows(): string | null {
    for (const row of rows) {
      if (!row.isWorking) continue;
      const dayLabel = DAY_NAMES_FULL[row.dayOfWeek];
      const start = toMinutes(row.startTime);
      const end = toMinutes(row.endTime);

      if (end <= start) {
        return `${dayLabel}: End time must be later than start time.`;
      }

      if (row.hasBreak) {
        const bStart = toMinutes(row.breakStart);
        const bEnd = toMinutes(row.breakEnd);

        if (bEnd <= bStart) {
          return `${dayLabel}: Break end time must be later than break start time.`;
        }
        if (bStart < start || bEnd > end) {
          return `${dayLabel}: Break must stay within working hours (${formatClock24To12(row.startTime)} – ${formatClock24To12(row.endTime)}).`;
        }
      }
    }
    return null;
  }

  async function handleSave() {
    const validationError = validateRows();
    if (validationError) {
      setFormError(validationError);
      return;
    }

    setFormError(null);
    setSaving(true);
    try {
      const updated = await api.dentists.updateWorkingHours(
        dentist.id,
        toApiPayload(rows),
      );
      onSaved(updated);
    } catch (err) {
      if (err instanceof ApiError) {
        setFormError(err.message);
      } else {
        setFormError("Failed to save working hours. Please try again.");
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="bg-white rounded-2xl border border-slate-200/90 overflow-hidden shadow-xs">
      {/* এডিটর হেডার */}
      <div className="p-5 sm:p-6 border-b border-slate-100 bg-slate-50/70 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-start gap-3">
          <div
            className="w-10 h-10 rounded-xl flex items-center justify-center text-white shrink-0"
            style={{ backgroundColor: dentist.colorCode }}
          >
            <Stethoscope className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-900">
              {dentist.name}
            </h2>
            <p className="text-xs text-slate-500">{dentist.specialization}</p>
            <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px]">
              <span className="rounded-lg bg-teal-50 text-teal-700 font-semibold px-2.5 py-0.5">
                {weeklyStats.workingDays} Working Days
              </span>
              <span className="rounded-lg bg-slate-200/70 text-slate-600 font-semibold px-2.5 py-0.5">
                {weeklyStats.offDays} Days Off
              </span>
              <span className="rounded-lg bg-sky-50 text-sky-700 font-semibold px-2.5 py-0.5">
                {weeklyStats.weeklyHours} hrs / week (net)
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto">
          <button
            type="button"
            disabled={!hasChanges || saving}
            onClick={() => {
              setRows(initialRows);
              setFormError(null);
            }}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-45 px-3.5 py-2 text-xs font-semibold text-slate-700 transition cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset
          </button>

          <button
            type="button"
            disabled={!hasChanges || saving}
            onClick={handleSave}
            className="inline-flex items-center gap-1.5 rounded-xl bg-teal-600 hover:bg-teal-700 disabled:bg-teal-300 px-4 py-2 text-xs font-semibold text-white shadow-xs transition cursor-pointer"
          >
            <Save className="w-3.5 h-3.5" />
            {saving ? "Saving..." : "Save Schedule"}
          </button>
        </div>
      </div>

      {/* ফর্ম এরর */}
      {formError && (
        <div className="mx-5 sm:mx-6 mt-5 rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-xs text-red-700 flex items-start gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{formError}</span>
        </div>
      )}

      {/* ৭ দিনের সারি */}
      <div className="divide-y divide-slate-100">
        {rows.map((row) => {
          const dayName = DAY_NAMES_FULL[row.dayOfWeek];

          return (
            <div
              key={row.dayOfWeek}
              className={`px-5 sm:px-6 py-4 flex flex-col xl:flex-row xl:items-center xl:justify-between gap-4 transition ${
                row.isWorking ? "bg-white" : "bg-slate-50/70"
              }`}
            >
              {/* বাম পাশ: বারের নাম ও Working / Day Off টগল */}
              <div className="flex items-center justify-between xl:justify-start gap-4 xl:w-56 shrink-0">
                <span
                  className={`text-sm font-bold ${
                    row.isWorking ? "text-slate-900" : "text-slate-400"
                  }`}
                >
                  {dayName}
                </span>

                <button
                  type="button"
                  onClick={() =>
                    updateRow(row.dayOfWeek, { isWorking: !row.isWorking })
                  }
                  className={`inline-flex items-center gap-2 rounded-full px-3 py-1 text-xs font-semibold border transition cursor-pointer ${
                    row.isWorking
                      ? "bg-teal-50 border-teal-200 text-teal-700 hover:bg-teal-100"
                      : "bg-slate-100 border-slate-200 text-slate-500 hover:bg-slate-200/70"
                  }`}
                >
                  <span
                    className={`w-2 h-2 rounded-full ${
                      row.isWorking ? "bg-teal-500" : "bg-slate-400"
                    }`}
                  />
                  {row.isWorking ? "Working" : "Day Off"}
                </button>
              </div>

              {/* ডান পাশ: ওয়ার্কিং আওয়ার ও ব্রেক ইনপুট */}
              {row.isWorking ? (
                <div className="flex flex-col md:flex-row md:items-center gap-3 xl:gap-6 flex-1 xl:justify-end">
                  {/* কাজের সময় */}
                  <div className="flex items-center gap-2">
                    <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 w-14 shrink-0">
                      <Clock className="w-3.5 h-3.5 text-teal-600" />
                      Hours
                    </span>
                    <input
                      type="time"
                      value={row.startTime}
                      onChange={(e) =>
                        updateRow(row.dayOfWeek, { startTime: e.target.value })
                      }
                      className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-800 focus:border-teal-600 focus:outline-none"
                    />
                    <span className="text-xs text-slate-400">to</span>
                    <input
                      type="time"
                      value={row.endTime}
                      onChange={(e) =>
                        updateRow(row.dayOfWeek, { endTime: e.target.value })
                      }
                      className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-800 focus:border-teal-600 focus:outline-none"
                    />
                  </div>

                  {/* লাঞ্চ ব্রেক */}
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={row.hasBreak}
                        onChange={(e) =>
                          updateRow(row.dayOfWeek, {
                            hasBreak: e.target.checked,
                          })
                        }
                        className="rounded border-slate-300 text-teal-600 focus:ring-teal-500 cursor-pointer"
                      />
                      <Coffee className="w-3.5 h-3.5 text-amber-600" />
                      Break
                    </label>

                    {row.hasBreak ? (
                      <>
                        <input
                          type="time"
                          value={row.breakStart}
                          onChange={(e) =>
                            updateRow(row.dayOfWeek, {
                              breakStart: e.target.value,
                            })
                          }
                          className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-800 focus:border-teal-600 focus:outline-none"
                        />
                        <span className="text-xs text-slate-400">to</span>
                        <input
                          type="time"
                          value={row.breakEnd}
                          onChange={(e) =>
                            updateRow(row.dayOfWeek, {
                              breakEnd: e.target.value,
                            })
                          }
                          className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-800 focus:border-teal-600 focus:outline-none"
                        />
                      </>
                    ) : (
                      <span className="text-xs text-slate-400 italic px-2">
                        No break
                      </span>
                    )}
                  </div>
                </div>
              ) : (
                <div className="flex-1 xl:text-right text-xs text-slate-400 italic">
                  No appointments can be booked on {dayName}.
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
