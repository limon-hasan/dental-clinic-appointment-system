"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { CalendarCheck2, Lock, Mail, Stethoscope, UserCog } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { ApiError } from "@/lib/api";

const DEMO_ACCOUNTS = [
  {
    label: "Receptionist (Farhana Akter)",
    role: "Full clinic access",
    email: "reception@dentalclinic.com",
    password: "Password123!",
    isReceptionist: true,
  },
  {
    label: "Dr. Sarah Rahman",
    role: "General & Cosmetic",
    email: "sarah@dentalclinic.com",
    password: "Password123!",
    isReceptionist: false,
  },
  {
    label: "Dr. Tanvir Ahmed",
    role: "Endodontics",
    email: "tanvir@dentalclinic.com",
    password: "Password123!",
    isReceptionist: false,
  },
];

export default function LoginPage() {
  const router = useRouter();
  const { user, loading, login } = useAuth();

  const [email, setEmail] = useState("reception@dentalclinic.com");
  const [password, setPassword] = useState("Password123!");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!loading && user) {
      router.replace("/");
    }
  }, [loading, user, router]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      await login(email, password);
      router.replace("/");
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError("Login failed. Please try again.");
      }
    } finally {
      setSubmitting(false);
    }
  }

  function fillDemoAccount(demoEmail: string, demoPassword: string) {
    setEmail(demoEmail);
    setPassword(demoPassword);
    setError(null);
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 via-teal-50/40 to-slate-100 flex items-center justify-center p-4">
      <div className="w-full max-w-md">
        {/* ব্র্যান্ড হেডার */}
        <div className="text-center mb-6">
          <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-teal-600 text-white shadow-md shadow-teal-600/20 mb-3">
            <CalendarCheck2 className="w-7 h-7" />
          </div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
            SmileCare Dental Clinic
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Staff Scheduling & Appointment Portal
          </p>
        </div>

        {/* লগইন কার্ড */}
        <div className="bg-white rounded-2xl shadow-sm border border-slate-200/80 p-6 sm:p-8">
          <h2 className="text-lg font-semibold text-slate-900 mb-5">
            Sign in to your account
          </h2>

          {error && (
            <div className="mb-4 rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label
                htmlFor="email"
                className="block text-sm font-medium text-slate-700 mb-1.5"
              >
                Email Address
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  id="email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@dentalclinic.com"
                  className="w-full rounded-xl border border-slate-300 bg-white pl-10 pr-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/15"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="password"
                className="block text-sm font-medium text-slate-700 mb-1.5"
              >
                Password
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  id="password"
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full rounded-xl border border-slate-300 bg-white pl-10 pr-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/15"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full rounded-xl bg-teal-600 hover:bg-teal-700 disabled:bg-teal-400 text-white font-medium py-2.5 text-sm transition cursor-pointer"
            >
              {submitting ? "Signing in..." : "Sign In"}
            </button>
          </form>

          {/* কুইক ফিল ডেমো অ্যাকাউন্ট */}
          <div className="mt-6 pt-5 border-t border-slate-100">
            <p className="text-xs font-medium uppercase tracking-wider text-slate-400 mb-2.5">
              Quick-Fill Demo Accounts
            </p>
            <div className="space-y-2">
              {DEMO_ACCOUNTS.map((acc) => (
                <button
                  key={acc.email}
                  type="button"
                  onClick={() => fillDemoAccount(acc.email, acc.password)}
                  className="w-full flex items-center justify-between rounded-xl border border-slate-200 hover:border-teal-300 hover:bg-teal-50/50 px-3 py-2 text-left transition cursor-pointer"
                >
                  <div className="flex items-center gap-2.5">
                    {acc.isReceptionist ? (
                      <UserCog className="w-4 h-4 text-teal-600 shrink-0" />
                    ) : (
                      <Stethoscope className="w-4 h-4 text-sky-600 shrink-0" />
                    )}
                    <div>
                      <p className="text-xs font-semibold text-slate-800">
                        {acc.label}
                      </p>
                      <p className="text-[11px] text-slate-500">{acc.email}</p>
                    </div>
                  </div>
                  <span className="text-[11px] font-medium text-teal-700 bg-teal-50 px-2 py-0.5 rounded-full">
                    {acc.role}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
