"use client";

import { useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Clock,
  Coffee,
  Phone,
  RefreshCw,
  Stethoscope,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { api, ApiError } from "@/lib/api";
import {
  addDaysToDateString,
  DAY_NAMES_SHORT,
  formatClock24To12,
  formatDhakaTime,
  formatReadableDate,
  formatShortMonthDay,
  getDayOfWeekFromDateString,
  getDhakaDateKeyFromIso,
  getTodayDhakaDateString,
  getWeekDateStrings,
  STATUS_META,
} from "@/lib/clinic-date";
import type { Appointment, AppointmentStatus, Dentist } from "@/types/clinic";

type ViewMode = "day" | "week";

const STATUS_OPTIONS: { value: "" | AppointmentStatus; label: string }[] = [
  { value: "", label: "All Statuses" },
  { value: "BOOKED", label: "Booked" },
  { value: "CHECKED_IN", label: "Checked In" },
  { value: "COMPLETED", label: "Completed" },
  { value: "CANCELLED", label: "Cancelled" },
  { value: "NO_SHOW", label: "No-Show" },
];

export function ScheduleView() {
  const { user } = useAuth();
  const isReceptionist = user?.role === "RECEPTIONIST";
  const currentDentistId = user?.dentistId ?? null;

  const todayDate = useMemo(() => getTodayDhakaDateString(), []);

  const [viewMode, setViewMode] = useState<ViewMode>("day");
  const [selectedDate, setSelectedDate] = useState<string>(todayDate);
  const [selectedDentistId, setSelectedDentistId] = useState<string>("");
  const [selectedStatus, setSelectedStatus] = useState<"" | AppointmentStatus>(
    "",
  );
  const [refreshNonce, setRefreshNonce] = useState<number>(0);

  const [dentists, setDentists] = useState<Dentist[]>([]);
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [resolvedKey, setResolvedKey] = useState<string>("");
  const [error, setError] = useState<string | null>(null);

  const weekDates = useMemo(
    () => getWeekDateStrings(selectedDate),
    [selectedDate],
  );

  // ডিরাইভড লোডিং স্টেট — এতে useEffect-এর ভেতর সিঙ্ক্রোনাস setLoading(true) কল করতে হয় না
  const requestKey = `${viewMode}|${selectedDate}|${isReceptionist ? selectedDentistId : ""}|${selectedStatus}|${refreshNonce}`;
  const loading = resolvedKey !== requestKey;

  // ১. ডেন্টিস্টদের তালিকা ও তাদের ওয়ার্কিং আওয়ার একবার লোড করা
  useEffect(() => {
    let active = true;
    api.dentists
      .list()
      .then((list) => {
        if (active) setDentists(list);
      })
      .catch(() => {
        // মূল শিডিউল লোডে এরর হ্যান্ডেল হবে
      });
    return () => {
      active = false;
    };
  }, []);

  // ২. তারিখ, ভিউ বা ফিল্টার বদলালে অ্যাপয়েন্টমেন্ট লোড করা
  useEffect(() => {
    let active = true;

    const params: {
      date?: string;
      startDate?: string;
      endDate?: string;
      dentistId?: string;
      status?: AppointmentStatus;
    } = {};

    if (viewMode === "day") {
      params.date = selectedDate;
    } else {
      params.startDate = weekDates[0];
      params.endDate = weekDates[6];
    }

    if (isReceptionist && selectedDentistId) {
      params.dentistId = selectedDentistId;
    }
    if (selectedStatus) {
      params.status = selectedStatus;
    }

    api.appointments
      .list(params)
      .then((data) => {
        if (!active) return;
        setAppointments(data);
        setError(null);
        setResolvedKey(requestKey);
      })
      .catch((err) => {
        if (!active) return;
        if (err instanceof ApiError) {
          setError(err.message);
        } else {
          setError("Failed to load appointments.");
        }
        setResolvedKey(requestKey);
      });

    return () => {
      active = false;
    };
  }, [
    viewMode,
    selectedDate,
    weekDates,
    isReceptionist,
    selectedDentistId,
    selectedStatus,
    requestKey,
  ]);

  function handleRefresh() {
    setRefreshNonce((n) => n + 1);
  }

  // ডে ভিউতে কোন ডেন্টিস্ট কলামগুলো দেখাবে
  const visibleDentists = useMemo(() => {
    if (!isReceptionist && currentDentistId) {
      return dentists.filter((d) => d.id === currentDentistId);
    }
    if (selectedDentistId) {
      return dentists.filter((d) => d.id === selectedDentistId);
    }
    return dentists;
  }, [dentists, isReceptionist, currentDentistId, selectedDentistId]);

  // সামারি কাউন্টার (বর্তমান ভিউর ওপর ভিত্তি করে)
  const summary = useMemo(() => {
    return {
      total: appointments.length,
      booked: appointments.filter((a) => a.status === "BOOKED").length,
      checkedIn: appointments.filter((a) => a.status === "CHECKED_IN").length,
      completed: appointments.filter((a) => a.status === "COMPLETED").length,
      cancelledOrNoShow: appointments.filter(
        (a) => a.status === "CANCELLED" || a.status === "NO_SHOW",
      ).length,
    };
  }, [appointments]);

  function handleStepDate(direction: -1 | 1) {
    const step = viewMode === "day" ? 1 : 7;
    setSelectedDate((prev) => addDaysToDateString(prev, direction * step));
  }

  const selectedDayOfWeek = getDayOfWeekFromDateString(selectedDate);

  return (
    <div className="space-y-6">
      {/* হেডার */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
            {isReceptionist ? "Clinic Schedule" : "My Schedule"}
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            {isReceptionist
              ? "View and manage appointments across all dentists in Dhaka time (UTC+6)."
              : "Showing only appointments assigned to your schedule (UTC+6)."}
          </p>
        </div>

        <button
          onClick={handleRefresh}
          disabled={loading}
          className="inline-flex items-center gap-2 self-start sm:self-auto rounded-xl border border-slate-200 bg-white hover:bg-slate-50 px-3.5 py-2 text-sm font-medium text-slate-700 transition cursor-pointer disabled:opacity-60"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
          Refresh
        </button>
      </div>

      {/* কুইক স্ট্যাটস কার্ড */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        <StatCard label="Total" value={summary.total} tone="slate" />
        <StatCard label="Booked" value={summary.booked} tone="sky" />
        <StatCard label="Checked In" value={summary.checkedIn} tone="amber" />
        <StatCard label="Completed" value={summary.completed} tone="emerald" />
        <StatCard
          label="Cancelled / No-Show"
          value={summary.cancelledOrNoShow}
          tone="rose"
        />
      </div>

      {/* কন্ট্রোল ও ফিল্টার বার */}
      <div className="bg-white rounded-2xl border border-slate-200/90 p-4 shadow-xs space-y-3">
        <div className="flex flex-col xl:flex-row xl:items-center xl:justify-between gap-3">
          {/* বাম পাশ: Day/Week টগল এবং তারিখ নেভিগেশন */}
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="inline-flex rounded-xl bg-slate-100 p-1">
              <button
                onClick={() => setViewMode("day")}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
                  viewMode === "day"
                    ? "bg-white text-slate-900 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                Day View
              </button>
              <button
                onClick={() => setViewMode("week")}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
                  viewMode === "week"
                    ? "bg-white text-slate-900 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                Week View
              </button>
            </div>

            <div className="inline-flex items-center rounded-xl border border-slate-200 bg-white overflow-hidden">
              <button
                onClick={() => handleStepDate(-1)}
                className="p-2 hover:bg-slate-50 text-slate-600 border-r border-slate-200 cursor-pointer"
                aria-label="Previous"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                onClick={() => setSelectedDate(todayDate)}
                className="px-3 py-1.5 text-xs font-semibold text-teal-700 hover:bg-teal-50/60 cursor-pointer"
              >
                Today
              </button>
              <button
                onClick={() => handleStepDate(1)}
                className="p-2 hover:bg-slate-50 text-slate-600 border-l border-slate-200 cursor-pointer"
                aria-label="Next"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            <input
              type="date"
              value={selectedDate}
              onChange={(e) => {
                if (e.target.value) setSelectedDate(e.target.value);
              }}
              className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 focus:border-teal-600 focus:outline-none"
            />

            <span className="text-sm font-semibold text-slate-800">
              {viewMode === "day"
                ? formatReadableDate(selectedDate)
                : `${formatShortMonthDay(weekDates[0])} – ${formatReadableDate(weekDates[6])}`}
            </span>
          </div>

          {/* ডান পাশ: ডেন্টিস্ট ও স্ট্যাটাস ফিল্টার */}
          <div className="flex flex-wrap items-center gap-2.5">
            {isReceptionist && (
              <select
                value={selectedDentistId}
                onChange={(e) => setSelectedDentistId(e.target.value)}
                className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 focus:border-teal-600 focus:outline-none"
              >
                <option value="">All Dentists</option>
                {dentists.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            )}

            <select
              value={selectedStatus}
              onChange={(e) =>
                setSelectedStatus(e.target.value as "" | AppointmentStatus)
              }
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 focus:border-teal-600 focus:outline-none"
            >
              {STATUS_OPTIONS.map((opt) => (
                <option key={opt.label} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* এরর ব্যানার */}
      {error && (
        <div className="rounded-2xl bg-red-50 border border-red-200 p-4 flex items-center justify-between gap-3 text-sm text-red-700">
          <div className="flex items-center gap-2.5">
            <AlertCircle className="w-5 h-5 shrink-0" />
            <span>{error}</span>
          </div>
          <button
            onClick={handleRefresh}
            className="text-xs font-semibold underline cursor-pointer"
          >
            Retry
          </button>
        </div>
      )}

      {/* মূল ক্যালেন্ডার এরিয়া */}
      {loading ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center text-sm text-slate-500">
          Loading schedule...
        </div>
      ) : viewMode === "day" ? (
        <DayScheduleBoard
          dentists={visibleDentists}
          appointments={appointments}
          dayOfWeek={selectedDayOfWeek}
        />
      ) : (
        <WeekScheduleBoard
          weekDates={weekDates}
          todayDate={todayDate}
          appointments={appointments}
          onSelectDay={(dateStr) => {
            setSelectedDate(dateStr);
            setViewMode("day");
          }}
        />
      )}
    </div>
  );
}

function StatCard({
  label,
  value,
  tone,
}: {
  label: string;
  value: number;
  tone: "slate" | "sky" | "amber" | "emerald" | "rose";
}) {
  const valueColors = {
    slate: "text-slate-900",
    sky: "text-sky-700",
    amber: "text-amber-700",
    emerald: "text-emerald-700",
    rose: "text-rose-700",
  };

  return (
    <div className="bg-white rounded-2xl border border-slate-200/80 px-4 py-3">
      <p className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
        {label}
      </p>
      <p className={`text-2xl font-bold mt-1 ${valueColors[tone]}`}>{value}</p>
    </div>
  );
}

function DayScheduleBoard({
  dentists,
  appointments,
  dayOfWeek,
}: {
  dentists: Dentist[];
  appointments: Appointment[];
  dayOfWeek: number;
}) {
  if (dentists.length === 0) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center text-sm text-slate-500">
        No dentist profiles found.
      </div>
    );
  }

  const gridCols =
    dentists.length === 1
      ? "grid-cols-1 max-w-3xl"
      : dentists.length === 2
        ? "grid-cols-1 lg:grid-cols-2"
        : "grid-cols-1 lg:grid-cols-3";

  return (
    <div className={`grid ${gridCols} gap-4`}>
      {dentists.map((dentist) => {
        const daySchedule = dentist.workingHours.find(
          (w) => w.dayOfWeek === dayOfWeek,
        );
        const dentistAppts = appointments.filter(
          (a) => a.dentistId === dentist.id,
        );

        return (
          <div
            key={dentist.id}
            className="bg-white rounded-2xl border border-slate-200/90 overflow-hidden flex flex-col"
          >
            {/* ডেন্টিস্ট কলাম হেডার */}
            <div className="p-4 border-b border-slate-100 bg-slate-50/70">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span
                    className="w-3 h-3 rounded-full shrink-0"
                    style={{ backgroundColor: dentist.colorCode }}
                  />
                  <div className="min-w-0">
                    <h2 className="text-sm font-bold text-slate-900 truncate">
                      {dentist.name}
                    </h2>
                    <p className="text-xs text-slate-500 truncate">
                      {dentist.specialization}
                    </p>
                  </div>
                </div>
                <span className="text-xs font-semibold text-slate-600 bg-white border border-slate-200 px-2 py-0.5 rounded-full shrink-0">
                  {dentistAppts.length} appt
                  {dentistAppts.length === 1 ? "" : "s"}
                </span>
              </div>

              {/* ওয়ার্কিং আওয়ার ও ব্রেক ইনফো */}
              <div className="mt-3 flex flex-wrap items-center gap-2 text-[11px]">
                {daySchedule && daySchedule.isWorking ? (
                  <>
                    <span className="inline-flex items-center gap-1 rounded-lg bg-teal-50 text-teal-700 px-2 py-0.5 font-medium">
                      <Clock className="w-3 h-3" />
                      {formatClock24To12(daySchedule.startTime)} –{" "}
                      {formatClock24To12(daySchedule.endTime)}
                    </span>
                    {daySchedule.breakStart && daySchedule.breakEnd && (
                      <span className="inline-flex items-center gap-1 rounded-lg bg-amber-50 text-amber-700 px-2 py-0.5 font-medium">
                        <Coffee className="w-3 h-3" />
                        Break: {formatClock24To12(
                          daySchedule.breakStart,
                        )} – {formatClock24To12(daySchedule.breakEnd)}
                      </span>
                    )}
                  </>
                ) : (
                  <span className="inline-flex items-center gap-1 rounded-lg bg-slate-200/80 text-slate-600 px-2 py-0.5 font-medium">
                    Day Off
                  </span>
                )}
              </div>
            </div>

            {/* ডেন্টিস্টের দিনের অ্যাপয়েন্টমেন্ট তালিকা */}
            <div className="p-3.5 space-y-3 flex-1">
              {dentistAppts.length === 0 ? (
                <div className="py-10 text-center">
                  <CalendarDays className="w-7 h-7 text-slate-300 mx-auto mb-2" />
                  <p className="text-xs text-slate-400">
                    {daySchedule && daySchedule.isWorking
                      ? "No appointments scheduled for this day."
                      : "Dentist is not working on this day."}
                  </p>
                </div>
              ) : (
                dentistAppts.map((appt) => (
                  <AppointmentCard key={appt.id} appointment={appt} />
                ))
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function AppointmentCard({ appointment }: { appointment: Appointment }) {
  const statusInfo = STATUS_META[appointment.status];
  const isMuted =
    appointment.status === "CANCELLED" || appointment.status === "NO_SHOW";

  return (
    <div
      className={`rounded-xl border border-slate-200/90 bg-white p-3.5 shadow-2xs transition hover:border-slate-300 ${
        isMuted ? "opacity-70 bg-slate-50/70" : ""
      }`}
      style={{
        borderLeftWidth: "4px",
        borderLeftColor: appointment.dentist.colorCode,
      }}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
          <Clock className="w-3.5 h-3.5 text-slate-400" />
          <span>
            {formatDhakaTime(appointment.startTime)} –{" "}
            {formatDhakaTime(appointment.endTime)}
          </span>
        </div>
        <span
          className={`inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full border ${statusInfo.badgeClass}`}
        >
          <span className={`w-1.5 h-1.5 rounded-full ${statusInfo.dotClass}`} />
          {statusInfo.label}
        </span>
      </div>

      <div className="mt-2.5">
        <p className="text-sm font-semibold text-slate-900">
          {appointment.patient.name}
        </p>
        <p className="text-xs text-slate-500 flex items-center gap-1 mt-0.5">
          <Phone className="w-3 h-3 text-slate-400" />
          {appointment.patient.phone}
        </p>
      </div>

      <div className="mt-2.5 pt-2.5 border-t border-slate-100 flex items-center justify-between text-xs">
        <span className="font-medium text-teal-700 flex items-center gap-1">
          <Stethoscope className="w-3.5 h-3.5" />
          {appointment.treatment.name}
        </span>
        <span className="text-slate-500">
          {appointment.treatment.durationMinutes} min
        </span>
      </div>

      {appointment.notes && (
        <p className="mt-2 text-[11px] text-slate-500 bg-slate-50 rounded-lg px-2.5 py-1.5">
          Note: {appointment.notes}
        </p>
      )}

      {appointment.cancellationReason && (
        <p className="mt-2 text-[11px] text-rose-700 bg-rose-50 rounded-lg px-2.5 py-1.5">
          Cancelled: {appointment.cancellationReason}
        </p>
      )}
    </div>
  );
}

function WeekScheduleBoard({
  weekDates,
  todayDate,
  appointments,
  onSelectDay,
}: {
  weekDates: string[];
  todayDate: string;
  appointments: Appointment[];
  onSelectDay: (dateStr: string) => void;
}) {
  const appointmentsByDate = useMemo(() => {
    const map: Record<string, Appointment[]> = {};
    for (const dateStr of weekDates) {
      map[dateStr] = [];
    }
    for (const appt of appointments) {
      const key = getDhakaDateKeyFromIso(appt.startTime);
      if (map[key]) {
        map[key].push(appt);
      }
    }
    return map;
  }, [weekDates, appointments]);

  return (
    <div className="overflow-x-auto pb-2">
      <div className="grid grid-cols-7 gap-3 min-w-[980px]">
        {weekDates.map((dateStr, idx) => {
          const isToday = dateStr === todayDate;
          const dayAppts = appointmentsByDate[dateStr] || [];

          return (
            <div
              key={dateStr}
              className={`bg-white rounded-2xl border overflow-hidden flex flex-col min-h-[340px] ${
                isToday
                  ? "border-teal-500 ring-1 ring-teal-500/20"
                  : "border-slate-200/90"
              }`}
            >
              {/* দিনের হেডার (ক্লিক করলে ওই দিনের Day View খুলবে) */}
              <button
                onClick={() => onSelectDay(dateStr)}
                className={`p-3 border-b text-left transition cursor-pointer ${
                  isToday
                    ? "bg-teal-50/80 border-teal-100"
                    : "bg-slate-50/70 border-slate-100 hover:bg-slate-100/70"
                }`}
              >
                <div className="flex items-center justify-between">
                  <span
                    className={`text-[11px] font-bold uppercase tracking-wider ${
                      isToday ? "text-teal-700" : "text-slate-500"
                    }`}
                  >
                    {DAY_NAMES_SHORT[idx]}
                  </span>
                  <span className="text-[11px] font-semibold text-slate-500">
                    {dayAppts.length}
                  </span>
                </div>
                <p
                  className={`text-sm font-bold mt-0.5 ${
                    isToday ? "text-teal-900" : "text-slate-800"
                  }`}
                >
                  {formatShortMonthDay(dateStr)}
                </p>
              </button>

              {/* ওই দিনের অ্যাপয়েন্টমেন্ট লিস্ট */}
              <div className="p-2 space-y-2 flex-1">
                {dayAppts.length === 0 ? (
                  <p className="text-[11px] text-slate-400 text-center py-8">
                    No appts
                  </p>
                ) : (
                  dayAppts.map((appt) => {
                    const statusInfo = STATUS_META[appt.status];
                    return (
                      <button
                        key={appt.id}
                        onClick={() => onSelectDay(dateStr)}
                        className="w-full text-left rounded-xl border border-slate-200 bg-white hover:border-slate-300 p-2 space-y-1 transition cursor-pointer"
                        style={{
                          borderLeftWidth: "3px",
                          borderLeftColor: appt.dentist.colorCode,
                        }}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-[11px] font-bold text-slate-800">
                            {formatDhakaTime(appt.startTime)}
                          </span>
                          <span
                            className={`w-2 h-2 rounded-full shrink-0 ${statusInfo.dotClass}`}
                            title={statusInfo.label}
                          />
                        </div>
                        <p className="text-xs font-semibold text-slate-900 truncate">
                          {appt.patient.name}
                        </p>
                        <p className="text-[11px] text-slate-500 truncate">
                          {appt.treatment.name}
                        </p>
                        <p className="text-[10px] font-medium text-slate-400 truncate">
                          {appt.dentist.name}
                        </p>
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
