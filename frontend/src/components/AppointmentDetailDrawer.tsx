"use client";

import { useState } from "react";
import {
  AlertCircle,
  CalendarClock,
  CalendarDays,
  CheckCircle2,
  Clock,
  FileText,
  Mail,
  Phone,
  Stethoscope,
  UserCheck,
  UserX,
  X,
  XCircle,
} from "lucide-react";
import { useToast } from "@/context/ToastContext";
import { api, ApiError } from "@/lib/api";
import {
  formatDhakaTime,
  formatReadableDate,
  getDhakaDateKeyFromIso,
  STATUS_META,
} from "@/lib/clinic-date";
import type { Appointment, AppointmentStatus } from "@/types/clinic";

const QUICK_CANCEL_REASONS = [
  "Patient requested reschedule",
  "Patient unavailable",
  "Clinic schedule adjustment",
];

interface AppointmentDetailDrawerProps {
  appointment: Appointment;
  isReceptionist: boolean;
  onClose: () => void;
  onReschedule: (appointment: Appointment) => void;
  onUpdated: (updated: Appointment) => void;
}

export function AppointmentDetailDrawer({
  appointment,
  isReceptionist,
  onClose,
  onReschedule,
  onUpdated,
}: AppointmentDetailDrawerProps) {
  const toast = useToast();
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showCancelBox, setShowCancelBox] = useState(false);
  const [cancellationReason, setCancellationReason] = useState("");

  const statusInfo = STATUS_META[appointment.status];
  const dateStr = getDhakaDateKeyFromIso(appointment.startTime);

  const canCheckIn = appointment.status === "BOOKED";
  const canComplete = appointment.status === "CHECKED_IN";
  const canMarkNoShow = appointment.status === "BOOKED";
  const canCancel = appointment.status === "BOOKED";
  const canReschedule = isReceptionist && appointment.status === "BOOKED";
  const isFinalized =
    appointment.status === "COMPLETED" ||
    appointment.status === "CANCELLED" ||
    appointment.status === "NO_SHOW";

  async function handleStatusChange(
    nextStatus: AppointmentStatus,
    reason?: string,
  ) {
    setError(null);

    if (nextStatus === "CANCELLED") {
      const trimmed = (reason ?? "").trim();
      if (trimmed.length < 3) {
        setError(
          "Please provide a cancellation reason (at least 3 characters).",
        );
        return;
      }
    }

    setSubmitting(true);
    try {
      const updated = await api.appointments.updateStatus(appointment.id, {
        status: nextStatus,
        ...(nextStatus === "CANCELLED"
          ? { cancellationReason: reason?.trim() }
          : {}),
      });
      const label = STATUS_META[nextStatus].label;
      toast.success(
        nextStatus === "CANCELLED"
          ? "Appointment cancelled and time slot freed."
          : `Appointment marked as ${label}.`,
      );
      onUpdated(updated);
    } catch (err) {
      const message =
        err instanceof ApiError
          ? err.message
          : "Failed to update appointment status.";
      setError(message);
      toast.error(message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-[1px] flex justify-end"
      onClick={onClose}
    >
      <div
        className="bg-white w-full max-w-md h-full shadow-2xl border-l border-slate-200 flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* ড্রয়ার হেডার */}
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <h2 className="text-base font-bold text-slate-900">
              Appointment Details
            </h2>
            <span
              className={`inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-0.5 rounded-full border ${statusInfo.badgeClass}`}
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${statusInfo.dotClass}`}
              />
              {statusInfo.label}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition cursor-pointer"
            aria-label="Close drawer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* ড্রয়ার বডি */}
        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {error && (
            <div className="rounded-xl bg-red-50 border border-red-200 px-3.5 py-3 text-xs text-red-700 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {/* সময় ও তারিখ */}
          <div className="rounded-2xl bg-slate-50 border border-slate-200/80 p-4 space-y-2">
            <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <CalendarDays className="w-4 h-4 text-teal-600" />
              <span>{formatReadableDate(dateStr)}</span>
            </div>
            <div className="flex items-center justify-between text-xs text-slate-600">
              <span className="inline-flex items-center gap-1.5 font-semibold text-slate-800">
                <Clock className="w-3.5 h-3.5 text-slate-400" />
                {formatDhakaTime(appointment.startTime)} –{" "}
                {formatDhakaTime(appointment.endTime)} (UTC+6)
              </span>
              <span className="font-medium text-teal-700">
                {appointment.treatment.durationMinutes} min
              </span>
            </div>
          </div>

          {/* রোগীর তথ্য */}
          <div className="space-y-1.5">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Patient
            </p>
            <div className="rounded-2xl border border-slate-200/80 p-4 space-y-1.5">
              <p className="text-sm font-bold text-slate-900">
                {appointment.patient.name}
              </p>
              <p className="text-xs text-slate-600 flex items-center gap-1.5">
                <Phone className="w-3.5 h-3.5 text-slate-400" />
                {appointment.patient.phone}
              </p>
              {appointment.patient.email && (
                <p className="text-xs text-slate-600 flex items-center gap-1.5">
                  <Mail className="w-3.5 h-3.5 text-slate-400" />
                  {appointment.patient.email}
                </p>
              )}
            </div>
          </div>

          {/* ডেন্টিস্ট ও ট্রিটমেন্ট */}
          <div className="space-y-1.5">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Dentist & Treatment
            </p>
            <div className="rounded-2xl border border-slate-200/80 p-4 space-y-3">
              <div className="flex items-center gap-2.5">
                <span
                  className="w-3 h-3 rounded-full shrink-0"
                  style={{ backgroundColor: appointment.dentist.colorCode }}
                />
                <div>
                  <p className="text-sm font-bold text-slate-900">
                    {appointment.dentist.name}
                  </p>
                  <p className="text-xs text-slate-500">
                    {appointment.dentist.specialization}
                  </p>
                </div>
              </div>

              <div className="pt-2.5 border-t border-slate-100 flex items-center justify-between text-xs">
                <span className="font-semibold text-teal-700 flex items-center gap-1.5">
                  <Stethoscope className="w-3.5 h-3.5" />
                  {appointment.treatment.name}
                </span>
                {appointment.treatment.price !== null && (
                  <span className="font-semibold text-slate-700">
                    ৳{appointment.treatment.price}
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* নোট ও ক্যানসেলেশন রিজন */}
          {appointment.notes && (
            <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-3.5">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 flex items-center gap-1 mb-1">
                <FileText className="w-3.5 h-3.5" />
                Notes
              </p>
              <p className="text-xs text-slate-700">{appointment.notes}</p>
            </div>
          )}

          {appointment.cancellationReason && (
            <div className="rounded-xl bg-rose-50 border border-rose-200 p-3.5">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-rose-600 mb-1">
                Cancellation Reason
              </p>
              <p className="text-xs text-rose-800">
                {appointment.cancellationReason}
              </p>
            </div>
          )}

          {/* অ্যাকশন বাটনগুলো */}
          <div className="pt-2 border-t border-slate-100 space-y-3">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Actions
            </p>

            {isFinalized ? (
              <div className="rounded-xl bg-slate-50 border border-slate-200 px-3.5 py-3 text-xs text-slate-500">
                This appointment is marked as{" "}
                <strong className="text-slate-700">{statusInfo.label}</strong>{" "}
                and can no longer be edited or transitioned.
              </div>
            ) : (
              <div className="space-y-2.5">
                {canCheckIn && (
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => handleStatusChange("CHECKED_IN")}
                    className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-amber-500 hover:bg-amber-600 disabled:opacity-60 text-white font-semibold py-2.5 text-sm transition cursor-pointer"
                  >
                    <UserCheck className="w-4 h-4" />
                    Check In Patient
                  </button>
                )}

                {canComplete && (
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => handleStatusChange("COMPLETED")}
                    className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white font-semibold py-2.5 text-sm transition cursor-pointer"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    Mark Completed
                  </button>
                )}

                {canReschedule && (
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => onReschedule(appointment)}
                    className="w-full inline-flex items-center justify-center gap-2 rounded-xl border border-teal-600 text-teal-700 hover:bg-teal-50 font-semibold py-2.5 text-sm transition cursor-pointer"
                  >
                    <CalendarClock className="w-4 h-4" />
                    Reschedule / Edit Notes
                  </button>
                )}

                {(canMarkNoShow || canCancel) && (
                  <div className="grid grid-cols-2 gap-2.5 pt-1">
                    {canMarkNoShow && (
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={() => handleStatusChange("NO_SHOW")}
                        className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-300 hover:bg-slate-100 text-slate-700 font-medium py-2 text-xs transition cursor-pointer disabled:opacity-60"
                      >
                        <UserX className="w-3.5 h-3.5" />
                        Mark No-Show
                      </button>
                    )}

                    {canCancel && (
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={() => {
                          setShowCancelBox((prev) => !prev);
                          setError(null);
                        }}
                        className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50/70 hover:bg-rose-100 text-rose-700 font-medium py-2 text-xs transition cursor-pointer disabled:opacity-60"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        Cancel Appt
                      </button>
                    )}
                  </div>
                )}

                {/* কারণসহ ক্যানসেল বক্স */}
                {showCancelBox && canCancel && (
                  <div className="rounded-2xl border border-rose-200 bg-rose-50/50 p-4 space-y-3 mt-2">
                    <p className="text-xs font-semibold text-rose-800">
                      Cancellation Reason (Required)
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {QUICK_CANCEL_REASONS.map((reason) => (
                        <button
                          key={reason}
                          type="button"
                          onClick={() => setCancellationReason(reason)}
                          className="text-[11px] rounded-full bg-white border border-rose-200 hover:border-rose-400 px-2.5 py-1 text-rose-700 transition cursor-pointer"
                        >
                          {reason}
                        </button>
                      ))}
                    </div>
                    <textarea
                      rows={2}
                      value={cancellationReason}
                      onChange={(e) => setCancellationReason(e.target.value)}
                      placeholder="Enter reason for cancellation..."
                      className="w-full rounded-xl border border-rose-300 bg-white px-3 py-2 text-xs text-slate-800 placeholder:text-slate-400 focus:border-rose-500 focus:outline-none"
                    />
                    <p className="text-[11px] text-rose-600">
                      Cancelling immediately frees this time slot for other
                      patients.
                    </p>
                    <div className="flex items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setShowCancelBox(false)}
                        className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 cursor-pointer"
                      >
                        Back
                      </button>
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={() =>
                          handleStatusChange("CANCELLED", cancellationReason)
                        }
                        className="rounded-lg bg-rose-600 hover:bg-rose-700 disabled:bg-rose-400 px-3.5 py-1.5 text-xs font-semibold text-white cursor-pointer"
                      >
                        {submitting ? "Cancelling..." : "Confirm Cancel"}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
