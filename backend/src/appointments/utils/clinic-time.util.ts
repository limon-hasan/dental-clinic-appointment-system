export const DHAKA_OFFSET_MINUTES = 6 * 60;
export const DHAKA_OFFSET_MS = DHAKA_OFFSET_MINUTES * 60 * 1000;

// "09:30" -> 570 মিনিট
export function parseTimeToMinutes(time: string): number {
    const [hours, minutes] = time.split(':').map(Number);
    return hours * 60 + minutes;
}

// 570 -> "09:30"
export function formatMinutesToTime(totalMinutes: number): string {
    const hours = Math.floor(totalMinutes / 60);
    const minutes = totalMinutes % 60;
    return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
}

export function getDhakaDateParts(date: Date) {
    const shifted = new Date(date.getTime() + DHAKA_OFFSET_MS);
    const year = shifted.getUTCFullYear();
    const month = shifted.getUTCMonth() + 1;
    const day = shifted.getUTCDate();
    const dayOfWeek = shifted.getUTCDay(); // 0 = Sunday ... 6 = Saturday
    const hours = shifted.getUTCHours();
    const minutes = shifted.getUTCMinutes();
    const minutesFromMidnight = hours * 60 + minutes;
    const dateString = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;

    return {
        year,
        month,
        day,
        dayOfWeek,
        hours,
        minutes,
        minutesFromMidnight,
        dateString,
    };
}

export function dhakaDateStringToUtcRange(dateStr: string) {
    const [year, month, day] = dateStr.split('-').map(Number);
    const startOfDayDhakaAsUtc = Date.UTC(year, month - 1, day, 0, 0, 0, 0);
    const endOfDayDhakaAsUtc = Date.UTC(year, month - 1, day, 23, 59, 59, 999);

    return {
        startUtc: new Date(startOfDayDhakaAsUtc - DHAKA_OFFSET_MS),
        endUtc: new Date(endOfDayDhakaAsUtc - DHAKA_OFFSET_MS),
        dayOfWeek: new Date(startOfDayDhakaAsUtc).getUTCDay(),
    };
}

export function dhakaDateTimeToUtc(
    dateStr: string,
    minutesFromMidnight: number,
): Date {
    const [year, month, day] = dateStr.split('-').map(Number);
    const midnightDhakaAsUtc = Date.UTC(year, month - 1, day, 0, 0, 0, 0);
    return new Date(
        midnightDhakaAsUtc + minutesFromMidnight * 60 * 1000 - DHAKA_OFFSET_MS,
    );
}

// দুটি টাইম রেঞ্জ ওভারল্যাপ করে কি না চেক করে (একদম লাগোয়া যেমন 10:00-10:30 ও 10:30-11:00 ওভারল্যাপ নয়)
export function rangesOverlap(
    startA: number,
    endA: number,
    startB: number,
    endB: number,
): boolean {
    return startA < endB && startB < endA;
}
