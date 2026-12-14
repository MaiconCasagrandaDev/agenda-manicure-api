import express from "express";
import cors from "cors";
import cookieParser from "cookie-parser";
import { prisma } from "./lib/prisma.js";
import { tidyUpFirst } from "./lib/housekeeping.js";
import { adminRouter } from "./routes/admin.js";
import { appointmentsRouter } from "./routes/appointments.js";
import { availabilityRouter } from "./routes/availability.js";
import { adminAppointmentsRouter } from "./routes/adminAppointments.js";
import { adminTimeOffRouter } from "./routes/adminTimeOff.js";
import { adminCalendarRouter } from "./routes/adminCalendar.js";
import { adminBusinessRouter, businessRouter } from "./routes/business.js";

const port = 3000;
const app = express();
app.disable("x-powered-by");

// Em produção a API fica atrás do proxy da hospedagem: sem isto, o rate limit
// enxergaria o IP do proxy e trataria todos os visitantes como uma pessoa só.
// TRUST_PROXY = quantos proxies confiáveis há na frente (padrão 1; conferir no deploy).
if (process.env.NODE_ENV === "production") {
  app.set("trust proxy", Number(process.env.TRUST_PROXY ?? 1));
}

app.use(cors({ origin: process.env.WEB_URL, credentials: true }));
app.use(express.json({ limit: "10kb" }));
app.use(cookieParser());

app.get("/health", async (_, res) => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    res.json({ status: "ok", database: "ok" });
  } catch {
    res.status(500).json({ status: "error", database: "unreachable" });
  }
});

app.get("/services", async (_, res) => {
  const services = await prisma.service.findMany({
    where: { active: true },
    orderBy: { name: "asc" },
    select: {
      id: true,
      name: true,
      price: true,
      priceIsStartingAt: true,
      durationMinutes: true,
      imageUrl: true,
      featured: true,
    },
  });
  res.json(services);
});

// Antes das rotas que leem ou mudam horários, atualiza os status vencidos
// (pedidos sem resposta há 24h e atendimentos que já terminaram)
app.use(
  ["/availability", "/appointments", "/admin/appointments", "/admin/time-off", "/admin/calendar"],
  tidyUpFirst,
);

app.use("/business", businessRouter);
app.use("/admin/business", adminBusinessRouter);
app.use("/admin", adminRouter);
app.use("/appointments", appointmentsRouter);
app.use("/availability", availabilityRouter);
app.use("/admin/appointments", adminAppointmentsRouter);
app.use("/admin/time-off", adminTimeOffRouter);
app.use("/admin/calendar", adminCalendarRouter);

app.listen(port, () => {
  console.log(`Servidor rodando na porta ${port}`);
});
