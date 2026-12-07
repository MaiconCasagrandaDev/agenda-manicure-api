import type { RequestHandler } from "express";
import { prisma } from "./prisma.js";

// Prazo para a profissional responder um pedido (mesma regra do Airbnb)
export const PENDING_EXPIRES_HOURS = 24;

// Roda no máximo 1 vez por minuto, mesmo com muitas requisições
const MIN_INTERVAL_MS = 60 * 1000;

let lastRunAt = 0;
let running: Promise<void> | null = null;

// Arruma os status que dependem do relógio:
// - CONFIRMED que já terminou → DONE
// - PENDING sem resposta há 24h, ou cujo horário já chegou → CANCELED (libera a vaga)
// Pode rodar quantas vezes quiser: se já está tudo certo, não muda nada.
async function run() {
  const now = new Date();
  const expiresBefore = new Date(now.getTime() - PENDING_EXPIRES_HOURS * 60 * 60 * 1000);

  await prisma.$transaction([
    prisma.appointment.updateMany({
      where: { status: "CONFIRMED", endsAt: { lte: now } },
      data: { status: "DONE" },
    }),
    prisma.appointment.updateMany({
      where: {
        status: "PENDING",
        OR: [{ createdAt: { lte: expiresBefore } }, { startsAt: { lte: now } }],
      },
      data: { status: "CANCELED", canceledAt: now },
    }),
  ]);

  lastRunAt = Date.now();
}

export async function tidyUp() {
  if (Date.now() - lastRunAt < MIN_INTERVAL_MS) return;
  // Se duas requisições chegam juntas, as duas esperam a MESMA arrumação
  running ??= run().finally(() => {
    running = null;
  });
  await running;
}

// Middleware: arruma antes de a rota responder
export const tidyUpFirst: RequestHandler = async (_req, _res, next) => {
  await tidyUp();
  next();
};
