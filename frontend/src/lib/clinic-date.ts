import type { AppointmentStatus } from '@/types/clinic';

const DHAKA_OFFSET_MS = 6 * 60 * 60 * 1000;

export const DAY_NAMES_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export const DAY_NAMES_FULL = [
    'Sunday',
    'Monday',
    'Tuesday',
    'Wednesday',
    'Thursday',
    'Friday',
    'Saturday',
];

// আজকের তারিখ ঢাকা সময় (UTC+6) অনুযায়ী "YYYY-MM-DD" ফরম্যাটে দেয়
export function getTodayDhakaDateString(): string {
    const shifted = new Date(Date.now() + DHAKA_OFFSET_MS);
    const y = shifted.getUTCFullYear();
    const m = String(shifted.getUTCMonth() + 1).padStart(2, '0');
    const d = String(shifted.getUTCDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
}

// ব্যাকএন্ডের UTC ISO স্ট্রিং থেকে ঢাকা সময়ের "YYYY-MM-DD" তারিখ বের করে
export function getDhakaDateKeyFromIso(isoString: string): string {
    const shifted = new Date(new Date(isoString).getTime() + DHAKA_OFFSET_MS);
    const y = shifted.getUTCFullYear();
    const m = String(shifted.getUTCMonth() + 1).padStart(2, '0');
    const d = String(shifted.getUTCDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
}

// কোনো "YYYY-MM-DD" তারিখের সাথে দিন যোগ বা বিয়োগ করে নতুন "YYYY-MM-DD" দেয়
export function addDaysToDateString(dateStr: string, days: number): string {
    const [y, m, d] = dateStr.split('-').map(Number);
    const next = new Date(Date.UTC(y, m - 1, d + days));
    const ny = next.getUTCFullYear();
    const nm = String(next.getUTCMonth() + 1).padStart(2, '0');
    const nd = String(next.getUTCDate()).padStart(2, '0');
    return `${ny}-${nm}-${nd}`;
}

// "YYYY-MM-DD" তারিখটি সপ্তাহের কোন বার (0 = Sunday ... 6 = Saturday) তা বের করে
export function getDayOfWeekFromDateString(dateStr: string): number {
    const [y, m, d] = dateStr.split('-').map(Number);
    return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

// নির্দিষ্ট তারিখটি যে সপ্তাহে পড়েছে তার ৭ দিনের (Sunday - Saturday) তারিখ লিস্ট দেয়
export function getWeekDateStrings(dateStr: string): string[] {
    const dayOfWeek = getDayOfWeekFromDateString(dateStr);
    const sunday = addDaysToDateString(dateStr, -dayOfWeek);
    return Array.from({ length: 7 }, (_, i) => addDaysToDateString(sunday, i));
}

// UTC ISO সময়কে ঢাকা সময়ে "09:30 AM" ফরম্যাটে দেখায়
export function formatDhakaTime(isoString: string): string {
    const shifted = new Date(new Date(isoString).getTime() + DHAKA_OFFSET_MS);
    const hours24 = shifted.getUTCHours();
    const minutes = String(shifted.getUTCMinutes()).padStart(2, '0');
    const period = hours24 >= 12 ? 'PM' : 'AM';
    const hours12 = hours24 % 12 || 12;
    return `${hours12}:${minutes} ${period}`;
}

// "13:00" স্ট্রিংকে "1:00 PM" ফরম্যাটে রূপান্তর করে
export function formatClock24To12(hhmm: string): string {
    const [h, m] = hhmm.split(':').map(Number);
    const period = h >= 12 ? 'PM' : 'AM';
    const hours12 = h % 12 || 12;
    return `${hours12}:${String(m).padStart(2, '0')} ${period}`;
}

// "2026-12-25" -> "Fri, Dec 25, 2026"
export function formatReadableDate(dateStr: string): string {
    const [y, m, d] = dateStr.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d));
    return dt.toLocaleDateString('en-US', {
        weekday: 'short',
        month: 'short',
        day: 'numeric',
        year: 'numeric',
        timeZone: 'UTC',
    });
}

// "2026-12-25" -> "Dec 25"
export function formatShortMonthDay(dateStr: string): string {
    const [y, m, d] = dateStr.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d));
    return dt.toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
        timeZone: 'UTC',
    });
}

export const STATUS_META: Record<
    AppointmentStatus,
    {
        label: string;
        badgeClass: string;
        dotClass: string;
        borderColor: string;
        cardBgClass: string;
    }
> = {
    BOOKED: {
        label: 'Booked',
        badgeClass: 'bg-sky-50 text-sky-700 border-sky-200',
        dotClass: 'bg-sky-500',
        borderColor: '#0284c7',
        cardBgClass: 'bg-sky-50/25',
    },
    CHECKED_IN: {
        label: 'Checked In',
        badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
        dotClass: 'bg-amber-500',
        borderColor: '#d97706',
        cardBgClass: 'bg-amber-50/40',
    },
    COMPLETED: {
        label: 'Completed',
        badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
        dotClass: 'bg-emerald-500',
        borderColor: '#059669',
        cardBgClass: 'bg-emerald-50/35',
    },
    CANCELLED: {
        label: 'Cancelled',
        badgeClass: 'bg-rose-50 text-rose-700 border-rose-200',
        dotClass: 'bg-rose-500',
        borderColor: '#e11d48',
        cardBgClass: 'bg-rose-50/30',
    },
    NO_SHOW: {
        label: 'No-Show',
        badgeClass: 'bg-slate-100 text-slate-600 border-slate-300',
        dotClass: 'bg-slate-400',
        borderColor: '#64748b',
        cardBgClass: 'bg-slate-50/80',
    },
};
