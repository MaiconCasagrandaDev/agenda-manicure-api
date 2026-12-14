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

// Fotos que já existem no front (agenda-manicure-web/public/images/servicos).
// As que faltam estão listadas em agenda-manicure-web/docs/imagens-ia.md
const SERVICE_IMAGES: Record<string, string> = {
    "Mão": "/images/servicos/mao.webp",
    "Pé": "/images/servicos/pe.webp",
    "Pé e mão": "/images/servicos/pe-e-mao.webp",
    "Esmaltação em gel": "/images/servicos/esmaltacao-gel.webp",
    "Blindagem": "/images/servicos/blindagem.webp",
    "Spa dos pés": "/images/servicos/spa-dos-pes.webp",
    "Alongamento em fibra de vidro": "/images/servicos/alongamento-fibra.webp",
    "Alongamento em gel": "/images/servicos/alongamento-gel.webp",
    "Manutenção do alongamento": "/images/servicos/manutencao-alongamento.webp",
    "Remoção de gel ou alongamento": "/images/servicos/remocao.webp",
    "Francesinha": "/images/servicos/francesinha.webp",
};

// Estabelecimento de demonstração. O WhatsApp é FICTÍCIO (formato válido,
// número inexistente): a profissional troca pelo real no painel.
const BUSINESS = {
    name: "Studio Carol",
    professionalName: "Carol",
    whatsapp: "+5554900000000",
    coverImageUrl: "/images/capa.webp",
    theme: "NUDE" as const,
};

// Textos da tela Início (exemplo; a profissional reescreve no painel).
// Sem números inventados ("10 anos", "500 clientes"): só o que vale para qualquer estúdio.
const SHOWCASE = {
    tagline: "Unhas bem-feitas, com hora marcada e sem pressa",
    about: [
        "Aqui cada atendimento tem hora marcada e tempo de sobra: nada de correria nem de fila de espera.",
        "O material é esterilizado a cada cliente e os esmaltes são de boa fixação, para as unhas ficarem bonitas por mais tempo.",
        "É só escolher o serviço e o melhor horário. A confirmação chega pelo WhatsApp.",
    ].join("\n\n"),
};

// Serviços que aparecem em "Serviços em destaque" (só se nenhum estiver marcado)
const FEATURED = ["Mão", "Pé", "Francesinha", "Esmaltação em gel", "Alongamento em gel", "Blindagem"];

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
        const missing = SERVICES.filter((s) => !existingNames.has(s.name.toLowerCase()))
        .map((s) => ({ ...s, imageUrl: SERVICE_IMAGES[s.name] ?? null }));
        const servicesCreated =
        missing.length > 0 ? (await tx.service.createMany({ data: missing })).count : 0;

        // Serviços que já existiam: coloca a foto só se ainda não tiverem uma
        let imagesSet = 0;
        for (const [name, imageUrl] of Object.entries(SERVICE_IMAGES)) {
        const { count } = await tx.service.updateMany({
            where: { name, imageUrl: null },
            data: { imageUrl },
        });
        imagesSet += count;
        }

        // Estabelecimento: cria a linha única só se ainda não existir
        const businessExists = (await tx.businessSettings.count()) > 0;
        if (!businessExists) {
        await tx.businessSettings.create({ data: { id: 1, ...BUSINESS, ...SHOWCASE } });
        }

        // Estabelecimento que já existia: preenche só os textos que ainda estão vazios
        let showcaseSet = 0;
        for (const field of ["tagline", "about"] as const) {
        const { count } = await tx.businessSettings.updateMany({
            where: { id: 1, [field]: null },
            data: { [field]: SHOWCASE[field] },
        });
        showcaseSet += count;
        }

        // Destaques: só marca se a profissional ainda não escolheu nenhum
        const hasFeatured = (await tx.service.count({ where: { featured: true } })) > 0;
        const featuredSet = hasFeatured
        ? 0
        : (await tx.service.updateMany({
            where: { name: { in: FEATURED } },
            data: { featured: true },
            })).count;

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

        return {
        servicesCreated,
        imagesSet,
        businessCreated: !businessExists,
        showcaseSet,
        featuredSet,
        hoursCreated,
        adminCreated: !existingAdmin,
        };
    });

    console.log(
        result.businessCreated
        ? `Estabelecimento: "${BUSINESS.name}" criado`
        : "Estabelecimento: já existia, nada alterado",
    );
    if (result.showcaseSet > 0) {
        console.log(`Tela Início: ${result.showcaseSet} textos de exemplo preenchidos`);
    }
    console.log(
        result.featuredSet > 0
        ? `Destaques: ${result.featuredSet} serviços marcados`
        : "Destaques: já escolhidos, nada alterado",
    );
    console.log(
        result.servicesCreated > 0
        ? `Serviços: ${result.servicesCreated} criados`
        : "Serviços: todos já existiam, nada alterado",
    );
    console.log(
        result.imagesSet > 0
        ? `Fotos: ${result.imagesSet} serviços receberam foto`
        : "Fotos: nada alterado",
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
