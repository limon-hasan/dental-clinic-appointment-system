import type {
    Appointment,
    AppointmentStatus,
    AuthUser,
    AvailableSlotsResponse,
    Dentist,
    PatientDetail,
    PatientSummary,
    Treatment,
    WorkingHour,
} from '@/types/clinic';

const API_BASE_URL =
    process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api';

const TOKEN_STORAGE_KEY = 'dental_clinic_access_token';

export class ApiError extends Error {
    status: number;

    constructor(message: string, status: number) {
        super(message);
        this.name = 'ApiError';
        this.status = status;
    }
}

export function getStoredToken(): string | null {
    if (typeof window === 'undefined') return null;
    return localStorage.getItem(TOKEN_STORAGE_KEY);
}

export function setStoredToken(token: string): void {
    if (typeof window === 'undefined') return;
    localStorage.setItem(TOKEN_STORAGE_KEY, token);
}

export function clearStoredToken(): void {
    if (typeof window === 'undefined') return;
    localStorage.removeItem(TOKEN_STORAGE_KEY);
}

async function apiFetch<T>(
    path: string,
    options: RequestInit = {},
): Promise<T> {
    const token = getStoredToken();
    const headers = new Headers(options.headers);

    if (options.body && !headers.has('Content-Type')) {
        headers.set('Content-Type', 'application/json');
    }
    if (token) {
        headers.set('Authorization', `Bearer ${token}`);
    }

    let response: Response;
    try {
        response = await fetch(`${API_BASE_URL}${path}`, {
            ...options,
            headers,
            cache: 'no-store',
        });
    } catch {
        throw new ApiError(
            'Unable to connect to the server. Make sure the backend is running.',
            0,
        );
    }

    const text = await response.text();
    let data: { message?: string | string[] } | null = null;
    if (text) {
        try {
            data = JSON.parse(text);
        } catch {
            data = null;
        }
    }

    if (!response.ok) {
        const rawMessage = data?.message;
        const message = Array.isArray(rawMessage)
            ? rawMessage.join(', ')
            : typeof rawMessage === 'string'
                ? rawMessage
                : `Request failed (HTTP ${response.status})`;
        throw new ApiError(message, response.status);
    }

    return data as T;

}

function buildQuery(params: Record<string, string | undefined>): string {
    const search = new URLSearchParams();
    Object.entries(params).forEach(([key, value]) => {
        if (value !== undefined && value !== '') {
            search.set(key, value);
        }
    });
    const qs = search.toString();
    return qs ? `?${qs}` : '';
}

export const api = {
    auth: {
        login: (email: string, password: string) =>
            apiFetch<{ accessToken: string; user: AuthUser }>('/auth/login', {
                method: 'POST',
                body: JSON.stringify({ email, password }),
            }),
        me: () => apiFetch<{ user: AuthUser }>('/auth/me'),
    },

    dentists: {
        list: () => apiFetch<Dentist[]>('/dentists'),
        get: (id: string) => apiFetch<Dentist>(`/dentists/${id}`),
        updateWorkingHours: (
            id: string,
            workingHours: Omit<WorkingHour, 'id' | 'dentistId'>[],
        ) =>
            apiFetch<Dentist>(`/dentists/${id}/working-hours`, {
                method: 'PATCH',
                body: JSON.stringify({ workingHours }),
            }),
    },

    treatments: {
        list: () => apiFetch<Treatment[]>('/treatments'),
    },

    patients: {
        list: (search?: string) =>
            apiFetch<PatientSummary[]>(`/patients${buildQuery({ search })}`),
        get: (id: string) => apiFetch<PatientDetail>(`/patients/${id}`),
        create: (payload: {
            name: string;
            phone: string;
            email?: string | null;
            notes?: string | null;
        }) =>
            apiFetch<PatientSummary>('/patients', {
                method: 'POST',
                body: JSON.stringify(payload),
            }),
        update: (
            id: string,
            payload: {
                name?: string;
                phone?: string;
                email?: string | null;
                notes?: string | null;
            },
        ) =>
            apiFetch<PatientSummary>(`/patients/${id}`, {
                method: 'PATCH',
                body: JSON.stringify(payload),
            }),
    },

    appointments: {
        list: (params: {
            date?: string;
            startDate?: string;
            endDate?: string;
            dentistId?: string;
            status?: AppointmentStatus;
        }) =>
            apiFetch<Appointment[]>(
                `/appointments${buildQuery({
                    date: params.date,
                    startDate: params.startDate,
                    endDate: params.endDate,
                    dentistId: params.dentistId,
                    status: params.status,
                })}`,
            ),
        availableSlots: (params: {
            dentistId: string;
            treatmentId: string;
            date: string;
            excludeAppointmentId?: string;
        }) =>
            apiFetch<AvailableSlotsResponse>(
                `/appointments/available-slots${buildQuery(params)}`,
            ),
        create: (payload: {
            patientId: string;
            dentistId: string;
            treatmentId: string;
            startTime: string;
            notes?: string | null;
        }) =>
            apiFetch<Appointment>('/appointments', {
                method: 'POST',
                body: JSON.stringify(payload),
            }),
        update: (
            id: string,
            payload: {
                dentistId?: string;
                treatmentId?: string;
                startTime?: string;
                notes?: string | null;
            },
        ) =>
            apiFetch<Appointment>(`/appointments/${id}`, {
                method: 'PATCH',
                body: JSON.stringify(payload),
            }),
        updateStatus: (
            id: string,
            payload: {
                status: AppointmentStatus;
                cancellationReason?: string | null;
            },
        ) =>
            apiFetch<Appointment>(`/appointments/${id}/status`, {
                method: 'PATCH',
                body: JSON.stringify(payload),
            }),
    },
};
