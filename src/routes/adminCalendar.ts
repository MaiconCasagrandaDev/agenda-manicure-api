import { Router } from "express";
import { prisma } from "../lib/prisma.js";
import { requireAdmin } from "../lib/session.js";
import { buildCalendarMonth } from "../lib/calendar.js";
import { formatLocalDate, localToUtc, todayInBrazil } from "../lib/schedule.js";

export const adminCalendarRouter = Router();

adminCalendarRouter.use(requireAdmin);
adminCalendarRouter.use((_req, res, next) => {
  res.set("Cache-Control", "no-store");
  next();
});

const MONTH_PATTERN = /^(\d{4})-(\d{2})$/; // "2026-12"
const MAX_MONTHS_AWAY = 12; // de 12 meses atrás a 12 meses à frente

// GET /admin/calendar?month=2026-12 → resumo do mês (sem nomes nem telefones:
// os detalhes de um dia vêm de GET /admin/appointments?date=)
adminCalendarRouter.get("/", async (req, res) => {
  const today = todayInBrazil();
  const match = typeof req.query.month === "string" ? MONTH_PATTERN.exec(req.query.month) : null;
  const year = Number(match?.[1]);
  const month = Number(match?.[2]);
  const monthsAway = (year - today.year) * 12 + (month - today.month);

  if (!match || month < 1 || month > 12 || Math.abs(monthsAway) > MAX_MONTHS_AWAY) {
    res.status(400).json({ error: "Mês inválido." });
    return;
  }

  // O mês em Brasília: do dia 1 à meia-noite até o dia 1 do mês seguinte
  const monthStart = localToUtc({ year, month, day: 1 }, 0);
  const next = month === 12 ? { year: year + 1, month: 1 } : { year, month: month + 1 };
  const monthEnd = localToUtc({ ...next, day: 1 }, 0);

  // Três consultas ao mesmo tempo (uma não depende da outra)
  const [hours, appointments, timeOffs] = await Promise.all([
    prisma.workingHours.findMany({ select: { weekday: true } }),
    prisma.appointment.findMany({
      where: {
        status: { in: ["PENDING", "CONFIRMED", "DONE"] },
        startsAt: { gte: monthStart, lt: monthEnd },
      },
      select: { startsAt: true, status: true },
    }),
    // Bloqueios que encostam no mês (inclui férias que começaram no mês anterior)
    prisma.timeOff.findMany({
      where: { startsAt: { lt: monthEnd }, endsAt: { gt: monthStart } },
      select: { id: true, startsAt: true, endsAt: true, reason: true },
    }),
  ]);

  const days = buildCalendarMonth({
    year,
    month,
    openWeekdays: new Set(hours.map((h) => h.weekday)),
    appointments,
    timeOffs,
  });

  res.json({
    month: `${year}-${String(month).padStart(2, "0")}`,
    today: formatLocalDate(today),
    days,
  });
});
