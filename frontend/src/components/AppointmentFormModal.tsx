"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import {
  AlertCircle,
  CalendarDays,
  Clock,
  Coffee,
  Search,
  X,
} from "lucide-react";
import { useToast } from "@/context/ToastContext";
import { api, ApiError } from "@/lib/api";
import {
  formatClock24To12,
  formatDhakaTime,
  formatReadableDate,
  getDhakaDateKeyFromIso,
  getTodayDhakaDateString,
} from "@/lib/clinic-date";
import type {
  Appointment,
  AvailableSlotsResponse,
  Dentist,
  PatientSummary,
  Treatment,
} from "@/types/clinic";

interface AppointmentFormModalProps {
  mode: "create" | "reschedule";
  initialAppointment?: Appointment | null;
  defaultDate: string;
  defaultDentistId?: string;
  dentists: Dentist[];
  treatments: Treatment[];
  patients: PatientSummary[];
  onClose: () => void;
  onSaved: (saved: Appointment) => void;
}

export function AppointmentFormModal({
  mode,
  initialAppointment,
  defaultDate,
  defaultDentistId,
  dentists,
  treatments,
  patients,
  onClose,
  onSaved,
}: AppointmentFormModalProps) {
  const toast = useToast();
  const isReschedule = mode === "reschedule" && Boolean(initialAppointment);
  const todayDate = useMemo(() => getTodayDhakaDateString(), []);

  const [patientSearch, setPatientSearch] = useState("");
  const [patientId, setPatientId] = useState<string>(
    initialAppointment?.patientId ?? patients[0]?.id ?? "",
  );
  const [dentistId, setDentistId] = useState<string>(
    initialAppointment?.dentistId ?? defaultDentistId ?? dentists[0]?.id ?? "",
  );
  const [treatmentId, setTreatmentId] = useState<string>(
    initialAppointment?.treatmentId ?? treatments[0]?.id ?? "",
  );
  const [date, setDate] = useState<string>(
    initialAppointment
      ? getDhakaDateKeyFromIso(initialAppointment.startTime)
      : defaultDate < todayDate
        ? todayDate
        : defaultDate,
  );
  const [selectedStartTime, setSelectedStartTime] = useState<string>(
    initialAppointment?.startTime ?? "",
  );
  const [notes, setNotes] = useState<string>(initialAppointment?.notes ?? "");

  const [slotsData, setSlotsData] = useState<AvailableSlotsResponse | null>(
    null,
  );
  const [slotsError, setSlotsError] = useState<string | null>(null);
  const [resolvedSlotKey, setResolvedSlotKey] = useState<string>("");
  const [slotRefreshNonce, setSlotRefreshNonce] = useState(0);

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const excludeId =
    isReschedule && initialAppointment ? initialAppointment.id : "";
  const slotRequestKey =
    dentistId && treatmentId && date
      ? `${dentistId}|${treatmentId}|${date}|${excludeId}|${slotRefreshNonce}`
      : "";
  const slotsLoading =
    Boolean(slotRequestKey) && resolvedSlotKey !== slotRequestKey;

  // রোগীর নাম বা ফোন দিয়ে দ্রুত ফিল্টার
  const filteredPatients = useMemo(() => {
    const q = patientSearch.trim().toLowerCase();
    if (!q) return patients;
    return patients.filter(
      (p) =>
        p.name.toLowerCase().includes(q) || p.phone.toLowerCase().includes(q),
    );
  }, [patients, patientSearch]);

  // ডেন্টিস্ট, ট্রিটমেন্ট বা তারিখ বদলালে ব্যাকএন্ড থেকে লাইভ ফ্রি স্লট আনা
  useEffect(() => {
    if (!slotRequestKey) return;
    let active = true;

    api.appointments
      .availableSlots({
        dentistId,
        treatmentId,
        date,
        ...(excludeId ? { excludeAppointmentId: excludeId } : {}),
      })
      .then((res) => {
        if (!active) return;
        setSlotsData(res);
        setSlotsError(null);
        setResolvedSlotKey(slotRequestKey);
      })
      .catch((err) => {
        if (!active) return;
        setSlotsData(null);
        setSlotsError(
          err instanceof ApiError
            ? err.message
            : "Failed to load available slots.",
        );
        setResolvedSlotKey(slotRequestKey);
      });

    return () => {
      active = false;
    };
  }, [slotRequestKey, dentistId, treatmentId, date, excludeId]);

  const selectedTreatment = useMemo(
    () => treatments.find((t) => t.id === treatmentId) ?? null,
    [treatments, treatmentId],
  );

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setSubmitError(null);

    if (!isReschedule && !patientId) {
      setSubmitError("Please select a patient.");
      return;
    }
    if (!dentistId || !treatmentId || !date) {
      setSubmitError("Please select dentist, treatment, and date.");
      return;
    }

    const scheduleChanged =
      !isReschedule ||
      !initialAppointment ||
      dentistId !== initialAppointment.dentistId ||
      treatmentId !== initialAppointment.treatmentId ||
      date !== getDhakaDateKeyFromIso(initialAppointment.startTime) ||
      selectedStartTime !== initialAppointment.startTime;

    if (scheduleChanged && !selectedStartTime) {
      setSubmitError("Please select an available time slot.");
      return;
    }

    setSubmitting(true);
    try {
      let saved: Appointment;
      if (isReschedule && initialAppointment) {
        const payload: {
          dentistId?: string;
          treatmentId?: string;
          startTime?: string;
          notes?: string | null;
        } = {
          notes: notes.trim() || null,
        };

        if (scheduleChanged) {
          payload.dentistId = dentistId;
          payload.treatmentId = treatmentId;
          payload.startTime = selectedStartTime;
        }

        saved = await api.appointments.update(initialAppointment.id, payload);
      } else {
        saved = await api.appointments.create({
          patientId,
          dentistId,
          treatmentId,
          startTime: selectedStartTime,
          notes: notes.trim() || null,
        });
      }

      toast.success(
        isReschedule
          ? "Appointment rescheduled successfully."
          : "Appointment booked successfully.",
      );
      onSaved(saved);
    } catch (err) {
      if (err instanceof ApiError) {
        setSubmitError(err.message);
        toast.error(err.message);
        // 409 Conflict হলে (যেমন concurrent double booking) স্লট লিস্ট রিফ্রেশ করা
        if (err.status === 409) {
          setSelectedStartTime("");
          setSlotRefreshNonce((n) => n + 1);
        }
      } else {
        const fallback = "Could not save appointment. Please try again.";
        setSubmitError(fallback);
        toast.error(fallback);
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-[1px] flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* মডাল হেডার */}
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
          <div>
            <h2 className="text-lg font-bold text-slate-900">
              {isReschedule
                ? "Reschedule / Edit Appointment"
                : "Book New Appointment"}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {isReschedule && initialAppointment
                ? `Current: ${formatReadableDate(getDhakaDateKeyFromIso(initialAppointment.startTime))} at ${formatDhakaTime(initialAppointment.startTime)}`
                : "Select patient, dentist, treatment, and an available time slot (Dhaka UTC+6)."}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition cursor-pointer"
            aria-label="Close modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* মডাল ফর্ম */}
        <form
          onSubmit={handleSubmit}
          className="flex-1 overflow-y-auto p-6 space-y-5"
        >
          {submitError && (
            <div className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700 flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{submitError}</span>
            </div>
          )}

          {/* ১. রোগী নির্বাচন */}
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1.5">
              Patient
            </label>
            {isReschedule && initialAppointment ? (
              <div className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm font-medium text-slate-800">
                {initialAppointment.patient.name}{" "}
                <span className="text-slate-500 font-normal">
                  ({initialAppointment.patient.phone})
                </span>
              </div>
            ) : (
              <div className="space-y-2">
                <div className="relative">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={patientSearch}
                    onChange={(e) => setPatientSearch(e.target.value)}
                    placeholder="Filter patients by name or phone..."
                    className="w-full rounded-xl border border-slate-200 bg-slate-50/70 pl-9 pr-3 py-2 text-xs text-slate-800 placeholder:text-slate-400 focus:border-teal-600 focus:bg-white focus:outline-none"
                  />
                </div>
                <select
                  value={patientId}
                  onChange={(e) => setPatientId(e.target.value)}
                  required
                  className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/15"
                >
                  <option value="">-- Select Patient --</option>
                  {filteredPatients.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} — {p.phone}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {/* ২. ডেন্টিস্ট ও ট্রিটমেন্ট */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1.5">
                Dentist
              </label>
              <select
                value={dentistId}
                onChange={(e) => {
                  setDentistId(e.target.value);
                  setSelectedStartTime("");
                  setSubmitError(null);
                }}
                required
                className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/15"
              >
                <option value="">-- Select Dentist --</option>
                {dentists.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1.5">
                Treatment
              </label>
              <select
                value={treatmentId}
                onChange={(e) => {
                  setTreatmentId(e.target.value);
                  setSelectedStartTime("");
                  setSubmitError(null);
                }}
                required
                className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/15"
              >
                <option value="">-- Select Treatment --</option>
                {treatments.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name} ({t.durationMinutes} min
                    {t.price ? ` · ৳${t.price}` : ""})
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* ৩. তারিখ */}
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1.5">
              Appointment Date
            </label>
            <div className="flex flex-wrap items-center gap-3">
              <input
                type="date"
                min={todayDate}
                value={date}
                onChange={(e) => {
                  if (e.target.value) {
                    setDate(e.target.value);
                    setSelectedStartTime("");
                    setSubmitError(null);
                  }
                }}
                required
                className="rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/15"
              />
              {date && (
                <span className="text-xs font-medium text-slate-600 inline-flex items-center gap-1.5">
                  <CalendarDays className="w-4 h-4 text-teal-600" />
                  {formatReadableDate(date)}
                </span>
              )}
            </div>
          </div>

          {/* ৪. লাইভ ফ্রি টাইম স্লট পিকার */}
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
              <label className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Available Time Slots
                {selectedTreatment
                  ? ` (${selectedTreatment.durationMinutes} min)`
                  : ""}
              </label>

              {slotsData?.isWorking && slotsData.workingHours && (
                <div className="flex flex-wrap items-center gap-2 text-[11px]">
                  <span className="inline-flex items-center gap-1 rounded-lg bg-teal-50 text-teal-700 px-2 py-0.5 font-medium">
                    <Clock className="w-3 h-3" />
                    {formatClock24To12(slotsData.workingHours.startTime)} –{" "}
                    {formatClock24To12(slotsData.workingHours.endTime)}
                  </span>
                  {slotsData.workingHours.breakStart &&
                    slotsData.workingHours.breakEnd && (
                      <span className="inline-flex items-center gap-1 rounded-lg bg-amber-50 text-amber-700 px-2 py-0.5 font-medium">
                        <Coffee className="w-3 h-3" />
                        Break:{" "}
                        {formatClock24To12(
                          slotsData.workingHours.breakStart,
                        )} –{" "}
                        {formatClock24To12(slotsData.workingHours.breakEnd)}
                      </span>
                    )}
                </div>
              )}
            </div>

            {slotsLoading ? (
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-6 text-center text-xs text-slate-500">
                Checking dentist availability...
              </div>
            ) : slotsError ? (
              <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-xs text-red-700">
                {slotsError}
              </div>
            ) : !slotsData ? (
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-5 text-center text-xs text-slate-500">
                Select dentist, treatment, and date to load available slots.
              </div>
            ) : !slotsData.isWorking ? (
              <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-4 text-xs font-medium text-amber-800">
                This dentist has a day off on {formatReadableDate(date)}. Please
                pick another date or dentist.
              </div>
            ) : slotsData.slots.length === 0 ? (
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-600">
                No conflict-free slots left for a {slotsData.durationMinutes}
                -minute treatment on this date. Try another date or dentist.
              </div>
            ) : (
              <div className="grid grid-cols-3 sm:grid-cols-4 gap-2 max-h-48 overflow-y-auto pr-1">
                {slotsData.slots.map((slot) => {
                  const isSelected = selectedStartTime === slot.startTime;
                  return (
                    <button
                      key={slot.startTime}
                      type="button"
                      onClick={() => {
                        setSelectedStartTime(slot.startTime);
                        setSubmitError(null);
                      }}
                      className={`rounded-xl border px-2.5 py-2 text-center transition cursor-pointer ${
                        isSelected
                          ? "bg-teal-600 border-teal-600 text-white shadow-xs"
                          : "bg-white border-slate-200 text-slate-700 hover:border-teal-400 hover:bg-teal-50/50"
                      }`}
                    >
                      <p className="text-xs font-bold">
                        {formatClock24To12(slot.startLabel)}
                      </p>
                      <p
                        className={`text-[10px] ${
                          isSelected ? "text-teal-100" : "text-slate-400"
                        }`}
                      >
                        to {formatClock24To12(slot.endLabel)}
                      </p>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* ৫. নোট */}
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1.5">
              Notes (Optional)
            </label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g., Patient has tooth sensitivity on upper left molar..."
              className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/15"
            />
          </div>

          {/* ফুটার বাটন */}
          <div className="pt-3 border-t border-slate-100 flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-200 hover:bg-slate-50 px-4 py-2 text-sm font-medium text-slate-700 transition cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-xl bg-teal-600 hover:bg-teal-700 disabled:bg-teal-400 px-5 py-2 text-sm font-semibold text-white transition cursor-pointer"
            >
              {submitting
                ? "Saving..."
                : isReschedule
                  ? "Save Changes"
                  : "Confirm Booking"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
