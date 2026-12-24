import { PrismaClient, Role, AppointmentStatus } from '@prisma/client';
import * as bcrypt from 'bcrypt';

const prisma = new PrismaClient();

// ঢাকা টাইমজোন (UTC+6) অনুযায়ী নির্দিষ্ট দিনের নির্দিষ্ট সময়ের Date অবজেক্ট বানানোর হেল্পার
function dhakaDate(dayOffset: number, hour: number, minute: number): Date {
    const now = new Date();
    const dhakaNow = new Date(now.getTime() + 6 * 60 * 60 * 1000);
    return new Date(
        Date.UTC(
            dhakaNow.getUTCFullYear(),
            dhakaNow.getUTCMonth(),
            dhakaNow.getUTCDate() + dayOffset,
            hour - 6,
            minute,
            0,
            0,
        ),
    );
}

// ঢাকা টাইমজোন অনুযায়ী ওই দিনটা সপ্তাহের কোন বার (0 = Sunday ... 6 = Saturday) তা বের করার হেল্পার
function getDhakaDayOfWeek(dayOffset: number): number {
    const now = new Date();
    const dhakaNow = new Date(now.getTime() + 6 * 60 * 60 * 1000);
    return new Date(
        Date.UTC(
            dhakaNow.getUTCFullYear(),
            dhakaNow.getUTCMonth(),
            dhakaNow.getUTCDate() + dayOffset,
        ),
    ).getUTCDay();
}

async function main() {
    console.log('Seeding Dental Clinic database...');

    const passwordHash = await bcrypt.hash('Password123!', 10);

    // ১. রিসেপশনিস্ট ইউজার তৈরি (upsert ব্যবহার করেছি যেন বারবার চালালেও এরর না দেয়)
    await prisma.user.upsert({
        where: { email: 'reception@dentalclinic.com' },
        update: {},
        create: {
            name: 'Farhana Akter',
            email: 'reception@dentalclinic.com',
            passwordHash,
            role: Role.RECEPTIONIST,
        },
    });

    // ২. ৩ জন ডেন্টিস্ট এবং তাদের কাজের সময় ও ব্রেক তৈরি
    const dentistConfigs = [
        {
            name: 'Dr. Sarah Rahman',
            email: 'sarah@dentalclinic.com',
            specialization: 'General & Cosmetic Dentistry',
            phone: '01711-000101',
            colorCode: '#2563EB', // নীল
            offDay: 5, // শুক্রবার বন্ধ
            startTime: '09:00',
            endTime: '17:00',
            breakStart: '13:00',
            breakEnd: '14:00',
        },
        {
            name: 'Dr. Tanvir Ahmed',
            email: 'tanvir@dentalclinic.com',
            specialization: 'Endodontics (Root Canal Specialist)',
            phone: '01711-000102',
            colorCode: '#059669', // সবুজ
            offDay: 6, // শনিবার বন্ধ
            startTime: '10:00',
            endTime: '18:00',
            breakStart: '14:00',
            breakEnd: '15:00',
        },
        {
            name: 'Dr. Nusrat Jahan',
            email: 'nusrat@dentalclinic.com',
            specialization: 'Orthodontics & Oral Surgery',
            phone: '01711-000103',
            colorCode: '#7C3AED', // বেগুনি
            offDay: 0, // রবিবার বন্ধ
            startTime: '09:30',
            endTime: '17:30',
            breakStart: '13:30',
            breakEnd: '14:30',
        },
    ];

    const dentists: { id: string; email: string; offDay: number }[] = [];

    for (const cfg of dentistConfigs) {
        const user = await prisma.user.upsert({
            where: { email: cfg.email },
            update: {},
            create: {
                name: cfg.name,
                email: cfg.email,
                passwordHash,
                role: Role.DENTIST,
            },
        });

        const dentist = await prisma.dentist.upsert({
            where: { userId: user.id },
            update: {},
            create: {
                userId: user.id,
                specialization: cfg.specialization,
                phone: cfg.phone,
                colorCode: cfg.colorCode,
            },
        });

        // সপ্তাহের ৭ দিনের (0-6) ওয়ার্কিং আওয়ার সেট করা
        for (let day = 0; day <= 6; day++) {
            const isWorking = day !== cfg.offDay;
            await prisma.workingHours.upsert({
                where: {
                    dentistId_dayOfWeek: { dentistId: dentist.id, dayOfWeek: day },
                },
                update: {},
                create: {
                    dentistId: dentist.id,
                    dayOfWeek: day,
                    isWorking,
                    startTime: cfg.startTime,
                    endTime: cfg.endTime,
                    breakStart: isWorking ? cfg.breakStart : null,
                    breakEnd: isWorking ? cfg.breakEnd : null,
                },
            });
        }

        dentists.push({ id: dentist.id, email: cfg.email, offDay: cfg.offDay });
    }

    // ৩. ট্রিটমেন্টগুলো তৈরি (ডিউরেশন অনুযায়ী স্লট নির্ধারিত হবে)
    const treatmentData = [
        { name: 'Dental Checkup', durationMinutes: 20, price: 800 },
        { name: 'Teeth Cleaning', durationMinutes: 30, price: 1500 },
        { name: 'Tooth Filling', durationMinutes: 45, price: 2500 },
        { name: 'Tooth Extraction', durationMinutes: 60, price: 3500 },
        { name: 'Root Canal', durationMinutes: 90, price: 7500 },
    ];

    const treatments: Record<string, { id: string; durationMinutes: number }> = {};
    for (const t of treatmentData) {
        const record = await prisma.treatment.upsert({
            where: { name: t.name },
            update: {},
            create: t,
        });
        treatments[t.name] = { id: record.id, durationMinutes: record.durationMinutes };
    }

    // ৪. রোগী ও স্যাম্পল অ্যাপয়েন্টমেন্ট তৈরি (শুধু ডাটাবেসে আগে থেকে রোগী না থাকলে)
    const existingPatients = await prisma.patient.count();
    if (existingPatients === 0) {
        const patients = await Promise.all([
            prisma.patient.create({
                data: {
                    name: 'Rafiqul Islam',
                    phone: '01812-111001',
                    email: 'rafiq.demo@example.com',
                    notes: 'Sensitive upper molars',
                },
            }),
            prisma.patient.create({
                data: {
                    name: 'Tasnim Sultana',
                    phone: '01812-111002',
                    email: 'tasnim.demo@example.com',
                    notes: 'Prefers morning slots',
                },
            }),
            prisma.patient.create({
                data: {
                    name: 'Kamrul Hasan',
                    phone: '01812-111003',
                    notes: 'Allergic to penicillin',
                },
            }),
            prisma.patient.create({
                data: {
                    name: 'Nadia Chowdhury',
                    phone: '01812-111004',
                    email: 'nadia.demo@example.com',
                },
            }),
            prisma.patient.create({
                data: {
                    name: 'Mahmudul Karim',
                    phone: '01812-111005',
                    notes: 'Follow-up after root canal',
                },
            }),
            prisma.patient.create({
                data: {
                    name: 'Sabina Yasmin',
                    phone: '01812-111006',
                    email: 'sabina.demo@example.com',
                },
            }),
        ]);

        const [drSarah, drTanvir, drNusrat] = dentists;

        const sampleAppointments = [
            // অতীতের অ্যাপয়েন্টমেন্ট (গতকাল ও ২ দিন আগে — পেশেন্ট হিস্ট্রি দেখানোর জন্য)
            {
                dentist: drSarah,
                patientId: patients[0].id,
                treatment: treatments['Teeth Cleaning'],
                dayOffset: -2,
                hour: 10,
                minute: 0,
                status: AppointmentStatus.COMPLETED,
                notes: 'Routine scaling completed smoothly.',
            },
            {
                dentist: drTanvir,
                patientId: patients[1].id,
                treatment: treatments['Dental Checkup'],
                dayOffset: -1,
                hour: 11,
                minute: 0,
                status: AppointmentStatus.NO_SHOW,
                notes: 'Patient did not arrive.',
            },
            {
                dentist: drNusrat,
                patientId: patients[2].id,
                treatment: treatments['Tooth Filling'],
                dayOffset: -1,
                hour: 15,
                minute: 0,
                status: AppointmentStatus.COMPLETED,
            },
            // আজকের অ্যাপয়েন্টমেন্ট (Day View দেখানোর জন্য)
            {
                dentist: drSarah,
                patientId: patients[0].id,
                treatment: treatments['Tooth Filling'],
                dayOffset: 0,
                hour: 10,
                minute: 0,
                status: AppointmentStatus.CHECKED_IN,
                notes: 'Arrived 10 minutes early.',
            },
            {
                dentist: drSarah,
                patientId: patients[3].id,
                treatment: treatments['Teeth Cleaning'],
                dayOffset: 0,
                hour: 14,
                minute: 30,
                status: AppointmentStatus.BOOKED,
            },
            {
                dentist: drTanvir,
                patientId: patients[4].id,
                treatment: treatments['Root Canal'],
                dayOffset: 0,
                hour: 11,
                minute: 0,
                status: AppointmentStatus.BOOKED,
                notes: 'Second sitting for lower molar.',
            },
            {
                dentist: drNusrat,
                patientId: patients[5].id,
                treatment: treatments['Tooth Extraction'],
                dayOffset: 0,
                hour: 15,
                minute: 0,
                status: AppointmentStatus.BOOKED,
            },
            // আগামীকালের অ্যাপয়েন্টমেন্ট
            {
                dentist: drSarah,
                patientId: patients[1].id,
                treatment: treatments['Teeth Cleaning'],
                dayOffset: 1,
                hour: 10,
                minute: 0,
                status: AppointmentStatus.BOOKED,
            },
            {
                dentist: drTanvir,
                patientId: patients[2].id,
                treatment: treatments['Root Canal'],
                dayOffset: 1,
                hour: 10,
                minute: 30,
                status: AppointmentStatus.BOOKED,
            },
            {
                dentist: drNusrat,
                patientId: patients[3].id,
                treatment: treatments['Dental Checkup'],
                dayOffset: 1,
                hour: 11,
                minute: 0,
                status: AppointmentStatus.BOOKED,
            },
            // ২ দিন পরের অ্যাপয়েন্টমেন্ট
            {
                dentist: drSarah,
                patientId: patients[4].id,
                treatment: treatments['Dental Checkup'],
                dayOffset: 2,
                hour: 11,
                minute: 0,
                status: AppointmentStatus.BOOKED,
            },
            {
                dentist: drNusrat,
                patientId: patients[5].id,
                treatment: treatments['Tooth Filling'],
                dayOffset: 2,
                hour: 10,
                minute: 0,
                status: AppointmentStatus.BOOKED,
            },
        ];

        for (const appt of sampleAppointments) {
            // ডেন্টিস্টের ছুটির দিন পড়লে সেই অ্যাপয়েন্টমেন্ট স্কিপ করবে
            const dayOfWeek = getDhakaDayOfWeek(appt.dayOffset);
            if (dayOfWeek === appt.dentist.offDay) continue;

            const startTime = dhakaDate(appt.dayOffset, appt.hour, appt.minute);
            const endTime = new Date(
                startTime.getTime() + appt.treatment.durationMinutes * 60 * 1000,
            );

            await prisma.appointment.create({
                data: {
                    dentistId: appt.dentist.id,
                    patientId: appt.patientId,
                    treatmentId: appt.treatment.id,
                    startTime,
                    endTime,
                    status: appt.status,
                    notes: appt.notes,
                },
            });
        }
    }

    console.log('Seed completed successfully!');
    console.log('--- Test Logins (Password: Password123!) ---');
    console.log('Receptionist: reception@dentalclinic.com');
    console.log('Dentist 1:    sarah@dentalclinic.com');
    console.log('Dentist 2:    tanvir@dentalclinic.com');
    console.log('Dentist 3:    nusrat@dentalclinic.com');
}

main()
    .catch((e) => {
        console.error('Seed failed:', e);
        process.exit(1);
    })
    .finally(async () => {
        await prisma.$disconnect();
    });
