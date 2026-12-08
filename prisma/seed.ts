import "dotenv/config"; // precisa vir antes do prisma.ts, que lê o DATABASE_URL
import { prisma } from "../src/lib/prisma.js";
import { hashPassword } from "../src/lib/password.js";

// 09:00 -> 540 (minutos desde a meia-noite)
const toMinutes = (hours: number, minutes = 0) => hours * 60 + minutes;

// Catálogo de demonstração (Studio Carol): o que uma manicure costuma oferecer.
// Preço em texto para não perder centavos no Decimal.
// priceIsStartingAt: o valor final depende do tamanho/quantidade ("a partir de").
const SERVICES = [
    // Mãos
    { name: "Mão", price: "35.00", durationMinutes: 40 },
    { name: "Esmaltação em gel", price: "70.00", durationMinutes: 60 },
    { name: "Blindagem", price: "80.00", durationMinutes: 60 },
    // Pés
    { name: "Pé", price: "40.00", durationMinutes: 50 },
    { name: "Spa dos pés", price: "75.00", durationMinutes: 60 },
    // Combos
    { name: "Pé e mão", price: "70.00", durationMinutes: 90 },
    // Alongamento
    { name: "Alongamento em fibra de vidro", price: "180.00", priceIsStartingAt: true, durationMinutes: 150 },
    { name: "Alongamento em gel", price: "160.00", priceIsStartingAt: true, durationMinutes: 120 },
    { name: "Manutenção do alongamento", price: "110.00", durationMinutes: 90 },
    { name: "Remoção de gel ou alongamento", price: "40.00", durationMinutes: 30 },
    // Extras
    { name: "Francesinha", price: "15.00", durationMinutes: 15 },
    { name: "Nail art", price: "10.00", priceIsStartingAt: true, durationMinutes: 20 },
];

// Domingo (0) fica sem linha = fechado
const WORKING_HOURS = [
    ...[1, 2, 3, 4, 5].flatMap((weekday) => [
        { weekday, startMinute: toMinutes(9), endMinute: toMinutes(12) },
        { weekday, startMinute: toMinutes(13), endMinute: toMinutes(18) },
    ]),
    { weekday: 6, startMinute: toMinutes(9), endMinute: toMinutes(12) },
    { weekday: 6, startMinute: toMinutes(13), endMinute: toMinutes(16) },
];

// Regra de senha (OWASP/NIST, sem verificação em duas etapas): mínimo 15, máximo 128
const PASSWORD_MIN = 15;
const PASSWORD_MAX = 128;

function readAdminCredentials() {
    const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
    const password = process.env.ADMIN_PASSWORD;

    if (!email || !password) {
        throw new Error("Defina ADMIN_EMAIL e ADMIN_PASSWORD no .env");
    }
    if (password.length < PASSWORD_MIN || password.length > PASSWORD_MAX) {
        throw new Error(`ADMIN_PASSWORD precisa ter entre ${PASSWORD_MIN} e ${PASSWORD_MAX} caracteres`);
    }

    return { email, password };
}

async function main() {
    const admin = readAdminCredentials();
    const passwordHash = await hashPassword(admin.password);

    // Tudo ou nada. Regra: só preenche o que está vazio, nunca sobrescreve
    const result = await prisma.$transaction(async (tx) => {
        // Cria só os serviços que faltam (compara pelo nome, sem diferenciar
        // maiúsculas). Os que já existem ficam como estão: preço e foto
        // editados pela profissional nunca são sobrescritos.
        const existing = await tx.service.findMany({ select: { name: true } });
        const existingNames = new Set(existing.map((s) => s.name.toLowerCase()));
        const missing = SERVICES.filter((s) => !existingNames.has(s.name.toLowerCase()));
        const servicesCreated =
        missing.length > 0 ? (await tx.service.createMany({ data: missing })).count : 0;

        const hoursExist = (await tx.workingHours.count()) > 0;
        const hoursCreated = hoursExist
        ? 0
        : (await tx.workingHours.createMany({ data: WORKING_HOURS })).count;

        // Se o login já existe, a senha atual é mantida
        const existingAdmin = await tx.adminUser.findUnique({
        where: { email: admin.email },
        });
        if (!existingAdmin) {
        await tx.adminUser.create({ data: { email: admin.email, passwordHash } });
        }

        return { servicesCreated, hoursCreated, adminCreated: !existingAdmin };
    });

    console.log(
        result.servicesCreated > 0
        ? `Serviços: ${result.servicesCreated} criados`
        : "Serviços: todos já existiam, nada alterado",
    );
    console.log(
        result.hoursCreated > 0
        ? `Expediente: ${result.hoursCreated} faixas de horário criadas`
        : "Expediente: já existia, nada alterado",
    );
    console.log(
        result.adminCreated
        ? `Login: ${admin.email} criado`
        : `Login: ${admin.email} já existia, senha mantida`,
    );
}

main()
    .catch((error: unknown) => {
        console.error(
        "Seed falhou:",
        error instanceof Error ? error.message : error,
        );
        process.exitCode = 1; // sinaliza erro sem interromper o $disconnect
    })
    .finally(async () => {
        await prisma.$disconnect();
    });
