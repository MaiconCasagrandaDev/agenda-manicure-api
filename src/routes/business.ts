import { Router } from "express";
import { prisma } from "../lib/prisma.js";
import { requireAdmin } from "../lib/session.js";
import { Theme } from "../generated/prisma/enums.js";

// O que o site da cliente pode ver (são dados feitos para serem públicos)
const PUBLIC_SELECT = {
  name: true,
  professionalName: true,
  whatsapp: true,
  instagram: true,
  address: true,
  coverImageUrl: true,
  tagline: true,
  about: true,
  aboutImageUrl: true,
  theme: true,
} as const;

// Mesmas regras do agendamento
const NAME_PATTERN = /^\p{L}[\p{L}' -]*$/u;
const PHONE_PATTERN = /^\+55[1-9]{2}9\d{8}$/;
// Regras do próprio Instagram: até 30 caracteres, letras, números, ponto e _
const INSTAGRAM_PATTERN = /^[A-Za-z0-9._]{1,30}$/;
// Imagem guardada no próprio site (pasta public/images do front)
const LOCAL_IMAGE_PATTERN = /^\/images\/[a-z0-9/_-]+\.(webp|jpe?g|png)$/;

type BusinessInput = {
  name: string;
  professionalName: string;
  whatsapp: string;
  instagram: string | null;
  address: string | null;
  coverImageUrl: string | null;
  tagline: string | null;
  about: string | null;
  aboutImageUrl: string | null;
  theme: Theme;
};
type FieldErrors = Partial<Record<keyof BusinessInput, string>>;

// Tira espaços das pontas e os duplicados do meio ("Studio   Carol" → "Studio Carol")
function clean(value: unknown): string {
  return typeof value === "string" ? value.trim().replace(/\s+/g, " ") : "";
}

// Igual ao clean, mas mantém os parágrafos (linha em branco entre eles)
function cleanParagraphs(value: unknown): string {
  if (typeof value !== "string") return "";
  return value
    .replace(/\r\n?/g, "\n")
    .split(/\n\s*\n/) // separa nos parágrafos
    .map((paragraph) => paragraph.trim().replace(/\s+/g, " "))
    .filter(Boolean)
    .join("\n\n");
}

function isValidImage(value: string): boolean {
  if (value.length > 500) return false;
  if (LOCAL_IMAGE_PATTERN.test(value)) return true;
  try {
    return new URL(value).protocol === "https:"; // só links seguros
  } catch {
    return false;
  }
}

// Valida tudo de uma vez e devolve o erro de cada campo (o painel mostra embaixo de cada um)
export function parseBusiness(
  body: unknown,
): { data: BusinessInput } | { errors: FieldErrors } {
  const b = (typeof body === "object" && body !== null ? body : {}) as Record<string, unknown>;
  const errors: FieldErrors = {};

  const name = clean(b.name);
  if (name.length < 2 || name.length > 60) errors.name = "Use de 2 a 60 caracteres.";

  const professionalName = clean(b.professionalName);
  if (professionalName.length < 2 || professionalName.length > 40) {
    errors.professionalName = "Use de 2 a 40 caracteres.";
  } else if (!NAME_PATTERN.test(professionalName)) {
    errors.professionalName = "Use só letras.";
  }

  const whatsapp = clean(b.whatsapp);
  if (!PHONE_PATTERN.test(whatsapp)) {
    errors.whatsapp = "Informe um celular com DDD. Ex.: (54) 99999-1234";
  }

  // Aceita "@studiocarol" ou "studiocarol"; guarda sem o @
  const instagram = clean(b.instagram).replace(/^@/, "");
  if (instagram && !INSTAGRAM_PATTERN.test(instagram)) {
    errors.instagram = "Use só letras, números, ponto e _ (até 30).";
  }

  const address = clean(b.address);
  if (address.length > 150) errors.address = "Use no máximo 150 caracteres.";

  const coverImageUrl = clean(b.coverImageUrl);
  if (coverImageUrl && !isValidImage(coverImageUrl)) {
    errors.coverImageUrl = "Use um link que comece com https://";
  }

  const tagline = clean(b.tagline);
  if (tagline.length > 80) errors.tagline = "Use no máximo 80 caracteres.";

  const about = cleanParagraphs(b.about);
  if (about.length > 500) errors.about = "Use no máximo 500 caracteres.";

  const aboutImageUrl = clean(b.aboutImageUrl);
  if (aboutImageUrl && !isValidImage(aboutImageUrl)) {
    errors.aboutImageUrl = "Use um link que comece com https://";
  }

  const theme = b.theme;
  const validTheme = typeof theme === "string" && Object.values(Theme).includes(theme as Theme);
  if (!validTheme) errors.theme = "Escolha um dos temas.";

  if (Object.keys(errors).length > 0) return { errors };

  return {
    data: {
      name,
      professionalName,
      whatsapp,
      instagram: instagram || null, // campo vazio vira "sem Instagram"
      address: address || null,
      coverImageUrl: coverImageUrl || null,
      tagline: tagline || null,
      about: about || null,
      aboutImageUrl: aboutImageUrl || null,
      theme: theme as Theme,
    },
  };
}

// ---------- Público: GET /business ----------

export const businessRouter = Router();

businessRouter.get("/", async (_req, res) => {
  const now = new Date();
  const [business, hours, activeBlock] = await Promise.all([
    prisma.businessSettings.findUnique({ where: { id: 1 }, select: PUBLIC_SELECT }),
    // Horário de atendimento da semana (para "Aberto agora" e a lista de horários)
    prisma.workingHours.findMany({
      select: { weekday: true, startMinute: true, endMinute: true },
      orderBy: [{ weekday: "asc" }, { startMinute: "asc" }],
    }),
    // Bloqueio (férias, folga) valendo agora: só até quando vale, o motivo é privado
    prisma.timeOff.findFirst({
      where: { startsAt: { lte: now }, endsAt: { gt: now } },
      orderBy: { endsAt: "desc" },
      select: { endsAt: true },
    }),
  ]);

  if (!business) {
    // Instalação nova sem seed: o front mostra um aviso neutro
    res.status(404).json({ error: "Estabelecimento ainda não configurado." });
    return;
  }
  res.json({ ...business, hours, closedUntil: activeBlock?.endsAt ?? null });
});

// ---------- Painel: GET/PUT /admin/business ----------

export const adminBusinessRouter = Router();

adminBusinessRouter.use(requireAdmin);
adminBusinessRouter.use((_req, res, next) => {
  res.set("Cache-Control", "no-store");
  next();
});

adminBusinessRouter.get("/", async (_req, res) => {
  const business = await prisma.businessSettings.findUnique({
    where: { id: 1 },
    select: { ...PUBLIC_SELECT, updatedAt: true },
  });
  // Sem cadastro ainda: o formulário abre vazio
  res.json(business);
});

adminBusinessRouter.put("/", async (req, res) => {
  const parsed = parseBusiness(req.body);
  if ("errors" in parsed) {
    res.status(400).json({ error: "Confira os campos destacados.", fields: parsed.errors });
    return;
  }

  // upsert: atualiza a linha 1, ou cria se a instalação ainda não tinha
  const business = await prisma.businessSettings.upsert({
    where: { id: 1 },
    create: { id: 1, ...parsed.data },
    update: parsed.data,
    select: { ...PUBLIC_SELECT, updatedAt: true },
  });
  res.json(business);
});
