import {
  addDays,
  formatLocalDate,
  localToUtc,
  minutesToTime,
  todayInBrazil,
  weekdayOf,
  type LocalDate,
} from "./schedule.js";

// Funções "puras" do calendário do painel: só fazem contas com o que recebem,
// sem acessar o banco (por isso dá para testar sem banco nenhum).

type TimeOffRow = { id: number; startsAt: Date; endsAt: Date; reason: string | null };
type AppointmentRow = { startsAt: Date; status: "PENDING" | "CONFIRMED" | "DONE" | "CANCELED" };

// Um bloqueio visto de UM dia. Férias de 10 dias aparecem em cada um dos 10 dias.
export type DayBlock = {
  id: number;
  full: boolean; // cobre o dia inteiro
  from: string; // "16:00" (recortado ao dia)
  to: string; // "18:00"; "24:00" quando vai até a meia-noite
  reason: string | null;
};

export type CalendarDay = {
  date: string; // "2026-12-16"
  open: boolean; // tem expediente nesse dia da semana
  confirmed: number; // confirmados + já atendidos
  pending: number; // aguardando a profissional
  blocks: DayBlock[];
};

// Bloqueios que encostam no dia, recortados a ele (da meia-noite à meia-noite em Brasília)
export function blocksOfDay(date: LocalDate, timeOffs: TimeOffRow[]): DayBlock[] {
  const dayStart = localToUtc(date, 0).getTime();
  const dayEnd = localToUtc(addDays(date, 1), 0).getTime();

  return timeOffs
    .filter((t) => t.startsAt.getTime() < dayEnd && t.endsAt.getTime() > dayStart)
    .sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime())
    .map((t) => {
      const start = Math.max(t.startsAt.getTime(), dayStart);
      const end = Math.min(t.endsAt.getTime(), dayEnd);
      return {
        id: t.id,
        full: start === dayStart && end === dayEnd,
        from: minutesToTime(Math.round((start - dayStart) / 60_000)),
        to: minutesToTime(Math.round((end - dayStart) / 60_000)),
        reason: t.reason,
      };
    });
}

// Monta o resumo do mês: um item por dia, com contagens e bloqueios
export function buildCalendarMonth(params: {
  year: number;
  month: number; // 1 = janeiro
  openWeekdays: Set<number>; // dias da semana com expediente (0 = domingo)
  appointments: AppointmentRow[];
  timeOffs: TimeOffRow[];
}): CalendarDay[] {
  const { year, month, openWeekdays, appointments, timeOffs } = params;

  // Conta os agendamentos pelo dia em Brasília (não pelo dia em UTC!)
  const counts = new Map<string, { confirmed: number; pending: number }>();
  for (const a of appointments) {
    if (a.status === "CANCELED") continue;
    const key = formatLocalDate(todayInBrazil(a.startsAt.getTime()));
    const count = counts.get(key) ?? { confirmed: 0, pending: 0 };
    if (a.status === "PENDING") count.pending++;
    else count.confirmed++;
    counts.set(key, count);
  }

  const days: CalendarDay[] = [];
  for (let date: LocalDate = { year, month, day: 1 }; date.month === month; date = addDays(date, 1)) {
    const key = formatLocalDate(date);
    const count = counts.get(key) ?? { confirmed: 0, pending: 0 };
    days.push({
      date: key,
      open: openWeekdays.has(weekdayOf(date)),
      confirmed: count.confirmed,
      pending: count.pending,
      blocks: blocksOfDay(date, timeOffs),
    });
  }
  return days;
}
