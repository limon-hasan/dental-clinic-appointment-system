"use client";

import { useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  CalendarDays,
  CheckCircle2,
  Clock,
  FileText,
  Mail,
  Pencil,
  Phone,
  Plus,
  RefreshCw,
  Search,
  Stethoscope,
  Users,
  X,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { api, ApiError } from "@/lib/api";
import {
  formatDhakaTime,
  formatReadableDate,
  getDhakaDateKeyFromIso,
  STATUS_META,
} from "@/lib/clinic-date";
import type { PatientDetail, PatientSummary } from "@/types/clinic";
import { PatientFormModal } from "./PatientFormModal";

type PatientModalState =
  | { open: false }
  | { open: true; mode: "create" }
  | { open: true; mode: "edit"; patient: PatientDetail };

export function PatientsView() {
  const { user } = useAuth();
  const isReceptionist = user?.role === "RECEPTIONIST";

  const [searchInput, setSearchInput] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [listNonce, setListNonce] = useState(0);
  const [detailNonce, setDetailNonce] = useState(0);

  const [patients, setPatients] = useState<PatientSummary[]>([]);
  const [resolvedListKey, setResolvedListKey] = useState("");
  const [listError, setListError] = useState<string | null>(null);

  const [selectedPatientId, setSelectedPatientId] = useState<string | null>(
    null,
  );
  const [selectedDetail, setSelectedDetail] = useState<PatientDetail | null>(
    null,
  );
  const [resolvedDetailKey, setResolvedDetailKey] = useState("");
  const [detailError, setDetailError] = useState<string | null>(null);

  const [modalState, setModalState] = useState<PatientModalState>({
    open: false,
  });
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // সার্চ ইনপুট ৩০০ms ডিবাউন্স
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  // টোস্ট ৪ সেকেন্ড পর অটো সরানো
  useEffect(() => {
    if (!toastMessage) return;
    const timer = setTimeout(() => setToastMessage(null), 4000);
    return () => clearTimeout(timer);
  }, [toastMessage]);

  const listKey = `${debouncedSearch}|${listNonce}`;
  const listLoading = resolvedListKey !== listKey;

  const detailKey = selectedPatientId
    ? `${selectedPatientId}|${detailNonce}`
    : "";
  const detailLoading = Boolean(detailKey) && resolvedDetailKey !== detailKey;

  // ১. রোগীর তালিকা লোড করা
  useEffect(() => {
    let active = true;

    api.patients
      .list(debouncedSearch || undefined)
      .then((data) => {
        if (!active) return;
        setPatients(data);
        setListError(null);
        setResolvedListKey(listKey);
      })
      .catch((err) => {
        if (!active) return;
        setListError(
          err instanceof ApiError ? err.message : "Failed to load patients.",
        );
        setResolvedListKey(listKey);
      });

    return () => {
      active = false;
    };
  }, [debouncedSearch, listKey]);

  // ২. সিলেক্ট করা রোগীর ডিটেইল ও অ্যাপয়েন্টমেন্ট হিস্ট্রি লোড করা
  useEffect(() => {
    if (!selectedPatientId || !detailKey) return;
    let active = true;

    api.patients
      .get(selectedPatientId)
      .then((data) => {
        if (!active) return;
        setSelectedDetail(data);
        setDetailError(null);
        setResolvedDetailKey(detailKey);
      })
      .catch((err) => {
        if (!active) return;
        setSelectedDetail(null);
        setDetailError(
          err instanceof ApiError
            ? err.message
            : "Failed to load patient details.",
        );
        setResolvedDetailKey(detailKey);
      });

    return () => {
      active = false;
    };
  }, [selectedPatientId, detailKey]);

  function handleRefresh() {
    setListNonce((n) => n + 1);
    if (selectedPatientId) {
      setDetailNonce((n) => n + 1);
    }
  }

  function handlePatientSaved(saved: PatientSummary, isEdit: boolean) {
    setModalState({ open: false });
    setSelectedPatientId(saved.id);
    setListNonce((n) => n + 1);
    setDetailNonce((n) => n + 1);
    setToastMessage(
      isEdit
        ? `Updated profile for ${saved.name}.`
        : `Registered new patient: ${saved.name}.`,
    );
  }

  const historySummary = useMemo(() => {
    const items = selectedDetail?.appointments ?? [];
    return {
      total: items.length,
      upcoming: items.filter(
        (a) => a.status === "BOOKED" || a.status === "CHECKED_IN",
      ).length,
      completed: items.filter((a) => a.status === "COMPLETED").length,
      cancelled: items.filter(
        (a) => a.status === "CANCELLED" || a.status === "NO_SHOW",
      ).length,
    };
  }, [selectedDetail]);

  return (
    <div className="space-y-6">
      {/* হেডার */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
            Patient Directory
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Search patients by name or phone number and inspect their full visit
            history.
          </p>
        </div>

        <div className="flex items-center gap-2.5 self-start sm:self-auto">
          <button
            onClick={handleRefresh}
            disabled={listLoading}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 px-3.5 py-2 text-sm font-medium text-slate-700 transition cursor-pointer disabled:opacity-60"
          >
            <RefreshCw
              className={`w-4 h-4 ${listLoading ? "animate-spin" : ""}`}
            />
            Refresh
          </button>

          {isReceptionist && (
            <button
              onClick={() => setModalState({ open: true, mode: "create" })}
              className="inline-flex items-center gap-2 rounded-xl bg-teal-600 hover:bg-teal-700 px-4 py-2 text-sm font-semibold text-white shadow-xs transition cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              New Patient
            </button>
          )}
        </div>
      </div>

      {/* সাকসেস টোস্ট */}
      {toastMessage && (
        <div className="rounded-2xl bg-emerald-50 border border-emerald-200 px-4 py-3 flex items-center justify-between gap-3 text-sm text-emerald-800">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span className="font-medium">{toastMessage}</span>
          </div>
          <button
            onClick={() => setToastMessage(null)}
            className="text-xs font-semibold text-emerald-700 hover:underline cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* সার্চ বার */}
      <div className="bg-white rounded-2xl border border-slate-200/90 p-4 shadow-xs flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Search by patient name or phone number..."
            className="w-full rounded-xl border border-slate-200 bg-slate-50/70 pl-10 pr-9 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-600 focus:bg-white focus:outline-none focus:ring-2 focus:ring-teal-600/15"
          />
          {searchInput && (
            <button
              type="button"
              onClick={() => setSearchInput("")}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-lg text-slate-400 hover:text-slate-600 cursor-pointer"
              aria-label="Clear search"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <div className="text-xs font-medium text-slate-500">
          Showing <strong className="text-slate-800">{patients.length}</strong>{" "}
          patient{patients.length === 1 ? "" : "s"}
          {debouncedSearch ? ` matching "${debouncedSearch}"` : ""}
        </div>
      </div>

      {/* এরর ব্যানার */}
      {listError && (
        <div className="rounded-2xl bg-red-50 border border-red-200 p-4 flex items-center justify-between gap-3 text-sm text-red-700">
          <div className="flex items-center gap-2.5">
            <AlertCircle className="w-5 h-5 shrink-0" />
            <span>{listError}</span>
          </div>
          <button
            onClick={handleRefresh}
            className="text-xs font-semibold underline cursor-pointer"
          >
            Retry
          </button>
        </div>
      )}

      {/* মূল ২-কলাম লেআউট: বামে ডিরেক্টরি, ডানে সিলেক্টেড রোগীর প্রোফাইল ও হিস্ট্রি */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* বাম কলাম: রোগীর তালিকা */}
        <div className="lg:col-span-5 bg-white rounded-2xl border border-slate-200/90 overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-100 bg-slate-50/70 flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Patients
            </span>
            <span className="text-xs font-semibold text-slate-500">
              {patients.length} total
            </span>
          </div>

          {listLoading ? (
            <div className="p-10 text-center text-sm text-slate-500">
              Loading patients...
            </div>
          ) : patients.length === 0 ? (
            <div className="p-10 text-center space-y-2">
              <Users className="w-8 h-8 text-slate-300 mx-auto" />
              <p className="text-sm font-medium text-slate-600">
                No patients found
              </p>
              <p className="text-xs text-slate-400">
                {debouncedSearch
                  ? "Try a different name or phone number."
                  : "Register a patient to get started."}
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100 max-h-[640px] overflow-y-auto">
              {patients.map((patient) => {
                const isSelected = selectedPatientId === patient.id;
                return (
                  <button
                    key={patient.id}
                    type="button"
                    onClick={() => setSelectedPatientId(patient.id)}
                    className={`w-full text-left px-4 py-3.5 transition cursor-pointer flex items-start justify-between gap-3 ${
                      isSelected
                        ? "bg-teal-50/80 border-l-4 border-l-teal-600"
                        : "hover:bg-slate-50 border-l-4 border-l-transparent"
                    }`}
                  >
                    <div className="min-w-0 space-y-0.5">
                      <p className="text-sm font-semibold text-slate-900 truncate">
                        {patient.name}
                      </p>
                      <p className="text-xs text-slate-500 flex items-center gap-1.5">
                        <Phone className="w-3 h-3 text-slate-400 shrink-0" />
                        <span>{patient.phone}</span>
                      </p>
                      {patient.email && (
                        <p className="text-[11px] text-slate-400 truncate flex items-center gap-1.5">
                          <Mail className="w-3 h-3 text-slate-400 shrink-0" />
                          <span className="truncate">{patient.email}</span>
                        </p>
                      )}
                    </div>

                    <span
                      className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-full shrink-0 ${
                        isSelected
                          ? "bg-teal-100 text-teal-800"
                          : "bg-slate-100 text-slate-600"
                      }`}
                    >
                      {patient.appointmentCount} visit
                      {patient.appointmentCount === 1 ? "" : "s"}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* ডান কলাম: সিলেক্ট করা রোগীর প্রোফাইল ও অ্যাপয়েন্টমেন্ট হিস্ট্রি */}
        <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200/90 overflow-hidden">
          {!selectedPatientId ? (
            <div className="p-14 text-center space-y-2.5">
              <div className="w-12 h-12 rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center mx-auto">
                <Users className="w-6 h-6" />
              </div>
              <p className="text-sm font-semibold text-slate-700">
                Select a patient to view profile & history
              </p>
              <p className="text-xs text-slate-400 max-w-xs mx-auto">
                Click any patient from the directory on the left to inspect
                their contact details, notes, and past or upcoming appointments.
              </p>
            </div>
          ) : detailLoading ? (
            <div className="p-14 text-center text-sm text-slate-500">
              Loading patient history...
            </div>
          ) : detailError || !selectedDetail ? (
            <div className="p-10 text-center space-y-2 text-sm text-red-600">
              <AlertCircle className="w-6 h-6 mx-auto" />
              <p>{detailError || "Could not load patient record."}</p>
            </div>
          ) : (
            <div>
              {/* প্রোফাইল হেডার */}
              <div className="p-6 border-b border-slate-100 bg-slate-50/60">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-bold text-slate-900">
                      {selectedDetail.name}
                    </h2>
                    <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
                      <span className="inline-flex items-center gap-1.5">
                        <Phone className="w-3.5 h-3.5 text-slate-400" />
                        {selectedDetail.phone}
                      </span>
                      {selectedDetail.email && (
                        <span className="inline-flex items-center gap-1.5">
                          <Mail className="w-3.5 h-3.5 text-slate-400" />
                          {selectedDetail.email}
                        </span>
                      )}
                    </div>
                  </div>

                  {isReceptionist && (
                    <button
                      type="button"
                      onClick={() =>
                        setModalState({
                          open: true,
                          mode: "edit",
                          patient: selectedDetail,
                        })
                      }
                      className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 transition cursor-pointer"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                      Edit Profile
                    </button>
                  )}
                </div>

                {selectedDetail.notes && (
                  <div className="mt-4 rounded-xl bg-white border border-slate-200/80 px-3.5 py-2.5">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 flex items-center gap-1 mb-1">
                      <FileText className="w-3 h-3" />
                      Clinical Notes
                    </p>
                    <p className="text-xs text-slate-700">
                      {selectedDetail.notes}
                    </p>
                  </div>
                )}

                {/* ভিজিট সামারি */}
                <div className="mt-4 grid grid-cols-4 gap-2.5">
                  <MiniStat
                    label="Total"
                    value={historySummary.total}
                    color="text-slate-900"
                  />
                  <MiniStat
                    label="Active"
                    value={historySummary.upcoming}
                    color="text-sky-700"
                  />
                  <MiniStat
                    label="Completed"
                    value={historySummary.completed}
                    color="text-emerald-700"
                  />
                  <MiniStat
                    label="Cancel/No-Show"
                    value={historySummary.cancelled}
                    color="text-rose-700"
                  />
                </div>
              </div>

              {/* অ্যাপয়েন্টমেন্ট হিস্ট্রি লিস্ট */}
              <div className="p-6 space-y-3">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Appointment History
                </h3>

                {selectedDetail.appointments.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-slate-200 p-8 text-center">
                    <CalendarDays className="w-7 h-7 text-slate-300 mx-auto mb-2" />
                    <p className="text-xs text-slate-500">
                      No appointments recorded for this patient yet.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-3 max-h-[460px] overflow-y-auto pr-1">
                    {selectedDetail.appointments.map((appt) => {
                      const statusInfo = STATUS_META[appt.status];
                      const dateStr = getDhakaDateKeyFromIso(appt.startTime);
                      const isMuted =
                        appt.status === "CANCELLED" ||
                        appt.status === "NO_SHOW";

                      return (
                        <div
                          key={appt.id}
                          className={`rounded-xl border border-slate-200/90 p-4 space-y-2 ${
                            isMuted ? "bg-slate-50/70 opacity-75" : "bg-white"
                          }`}
                          style={{
                            borderLeftWidth: "4px",
                            borderLeftColor: appt.dentist.colorCode,
                          }}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2 text-xs font-bold text-slate-800">
                              <CalendarDays className="w-3.5 h-3.5 text-teal-600" />
                              <span>{formatReadableDate(dateStr)}</span>
                              <span className="text-slate-300">·</span>
                              <span className="inline-flex items-center gap-1 font-semibold text-slate-700">
                                <Clock className="w-3 h-3 text-slate-400" />
                                {formatDhakaTime(appt.startTime)} –{" "}
                                {formatDhakaTime(appt.endTime)}
                              </span>
                            </div>

                            <span
                              className={`inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full border ${statusInfo.badgeClass}`}
                            >
                              <span
                                className={`w-1.5 h-1.5 rounded-full ${statusInfo.dotClass}`}
                              />
                              {statusInfo.label}
                            </span>
                          </div>

                          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                            <span className="font-semibold text-teal-700 inline-flex items-center gap-1.5">
                              <Stethoscope className="w-3.5 h-3.5" />
                              {appt.treatment.name} (
                              {appt.treatment.durationMinutes} min)
                            </span>
                            <span className="text-slate-600 font-medium">
                              {appt.dentist.name}
                              {appt.treatment.price !== null
                                ? ` · ৳${appt.treatment.price}`
                                : ""}
                            </span>
                          </div>

                          {appt.notes && (
                            <p className="text-[11px] text-slate-500 bg-slate-50 rounded-lg px-2.5 py-1.5">
                              Note: {appt.notes}
                            </p>
                          )}

                          {appt.cancellationReason && (
                            <p className="text-[11px] text-rose-700 bg-rose-50 rounded-lg px-2.5 py-1.5">
                              Cancelled: {appt.cancellationReason}
                            </p>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Add / Edit Patient Modal */}
      {modalState.open && (
        <PatientFormModal
          key={
            modalState.mode === "edit"
              ? `edit-${modalState.patient.id}`
              : "create-patient"
          }
          mode={modalState.mode}
          initialPatient={
            modalState.mode === "edit" ? modalState.patient : null
          }
          onClose={() => setModalState({ open: false })}
          onSaved={(saved) =>
            handlePatientSaved(saved, modalState.mode === "edit")
          }
        />
      )}
    </div>
  );
}

function MiniStat({
  label,
  value,
  color,
}: {
  label: string;
  value: number;
  color: string;
}) {
  return (
    <div className="rounded-xl bg-white border border-slate-200/80 px-3 py-2 text-center">
      <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 truncate">
        {label}
      </p>
      <p className={`text-lg font-bold mt-0.5 ${color}`}>{value}</p>
    </div>
  );
}
