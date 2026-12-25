export type Role = 'RECEPTIONIST' | 'DENTIST';

export type AppointmentStatus =
    | 'BOOKED'
    | 'CHECKED_IN'
    | 'COMPLETED'
    | 'CANCELLED'
    | 'NO_SHOW';

export interface AuthUser {
    id: string;
    name: string;
    email: string;
    role: Role;
    dentistId: string | null;
}

export interface WorkingHour {
    id?: string;
    dentistId?: string;
    dayOfWeek: number; // 0 = Sunday ... 6 = Saturday
    isWorking: boolean;
    startTime: string; // "09:00"
    endTime: string;   // "17:00"
    breakStart: string | null;
    breakEnd: string | null;
}

export interface Dentist {
    id: string;
    userId: string;
    name: string;
    email: string;
    specialization: string;
    phone: string | null;
    colorCode: string;
    workingHours: WorkingHour[];
}

export interface Treatment {
    id: string;
    name: string;
    durationMinutes: number;
    price: number | null;
    description?: string | null;
}

export interface PatientSummary {
    id: string;
    name: string;
    phone: string;
    email: string | null;
    notes: string | null;
    appointmentCount: number;
    createdAt: string;
    updatedAt: string;
}

export interface PatientAppointmentItem {
    id: string;
    startTime: string;
    endTime: string;
    status: AppointmentStatus;
    notes: string | null;
    cancellationReason: string | null;
    cancelledAt: string | null;
    treatment: {
        id: string;
        name: string;
        durationMinutes: number;
        price: number | null;
    };
    dentist: {
        id: string;
        name: string;
        specialization: string;
        colorCode: string;
    };
}

export interface PatientDetail {
    id: string;
    name: string;
    phone: string;
    email: string | null;
    notes: string | null;
    createdAt: string;
    updatedAt: string;
    appointments: PatientAppointmentItem[];
}

export interface Appointment {
    id: string;
    patientId: string;
    dentistId: string;
    treatmentId: string;
    startTime: string;
    endTime: string;
    status: AppointmentStatus;
    notes: string | null;
    cancellationReason: string | null;
    cancelledAt: string | null;
    createdAt: string;
    updatedAt: string;
    patient: {
        id: string;
        name: string;
        phone: string;
        email: string | null;
    };
    treatment: {
        id: string;
        name: string;
        durationMinutes: number;
        price: number | null;
    };
    dentist: {
        id: string;
        name: string;
        specialization: string;
        colorCode: string;
    };
}

export interface AvailableSlot {
    startTime: string;
    endTime: string;
    startLabel: string;
    endLabel: string;
}

export interface AvailableSlotsResponse {
    date: string;
    dentistId: string;
    treatmentId: string;
    durationMinutes: number;
    isWorking: boolean;
    workingHours: {
        startTime: string;
        endTime: string;
        breakStart: string | null;
        breakEnd: string | null;
    } | null;
    slots: AvailableSlot[];
}
