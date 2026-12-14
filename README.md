# Agenda Manicure · API

API do sistema de agendamento online para profissionais de beleza. As clientes escolhem serviços, dia e horário pelo site, e a profissional aprova, gerencia a agenda e bloqueia horários por um painel.

**🔗 Demonstração:** [agenda-manicure-web-blond.vercel.app](https://agenda-manicure-web-blond.vercel.app) (site) · API em `https://agenda-manicure-api.vercel.app` (teste em [`/health`](https://agenda-manicure-api.vercel.app/health))

O front-end está em [agenda-manicure-web](https://github.com/MaiconCasagrandaDev/agenda-manicure-web).

## O que ela faz

**Para as clientes**
- Dados públicos do estabelecimento (nome, contatos, textos, imagens e tema)
- Lista os serviços com preço e duração
- Calcula os horários livres (expediente, bloqueios, agendamentos e antecedência mínima)
- Recebe pedidos de agendamento, que ficam pendentes até a profissional aprovar

**Para a profissional (painel)**
- Login com sessão segura
- Pedidos pendentes: confirmar ou recusar
- Agenda do dia: lembrete e cancelamento
- Bloqueios: dia inteiro, manhã, tarde, horário específico ou férias, com opção de cancelar as clientes marcadas no período
- Dados do estabelecimento ("Meu negócio")

**Automação (sem servidor sempre ligado)**
- Antes de responder, a API faz uma arrumação rápida (no máximo 1 vez por minuto): agendamentos confirmados que já passaram viram "atendidos" e pedidos sem resposta em 24 horas são cancelados

## Regras de negócio

- Horários em grade de 30 minutos, no fuso de Brasília (`America/Sao_Paulo`)
- Antecedência mínima de 2 horas e agenda aberta para os próximos 30 dias
- Até 3 serviços por agendamento
- Dois agendamentos nunca se sobrepõem: garantido pelo próprio PostgreSQL com uma *exclusion constraint*, não só pelo código
- Preço e nome dos serviços são copiados para o agendamento, para o histórico não mudar se o catálogo mudar

## Segurança

- Sessão guardada no banco (só o hash do token), em cookie `HttpOnly` e `SameSite=Strict` (com prefixo `__Host-` em produção)
- Senha com hash scrypt, resposta de erro genérica e tempo constante no login
- Bloqueio progressivo da conta após tentativas erradas e *rate limit* no login, nos agendamentos e na disponibilidade
- Validação de todos os dados recebidos e limite de tamanho no corpo das requisições

## Tecnologias

- Node.js + Express 5
- TypeScript
- Prisma 7 + PostgreSQL
- express-rate-limit, cookie-parser, cors
- Hospedagem: Vercel + banco Neon (planos grátis, região São Paulo)

## Como rodar

Pré-requisitos: Node.js e um PostgreSQL rodando.

```bash
npm install                # também gera o client do Prisma
```

Copie o `.env.example` para `.env` e preencha (banco, endereço do site e login do painel usado pelo seed). **Nunca suba o `.env` para o GitHub.**

Prepare o banco e rode:

```bash
npx prisma migrate dev --config prisma7.config.ts   # cria as tabelas
npx prisma db seed --config prisma7.config.ts       # cria o admin, o estabelecimento, os serviços e o expediente
npm run dev                                          # sobe a API na porta 3000
```

Teste em `GET /health`.

## Rotas principais

| Método | Rota | Descrição |
| --- | --- | --- |
| GET | `/health` | Verifica se a API e o banco estão no ar |
| GET | `/business` | Dados públicos do estabelecimento |
| GET | `/services` | Lista os serviços |
| GET | `/availability?serviceIds=1,3` | Dias e horários livres para os serviços escolhidos |
| POST | `/appointments` | Cria um pedido de agendamento |
| POST | `/admin/login` | Login da profissional |
| GET | `/admin/me` | Dados da sessão atual |
| POST | `/admin/logout` | Encerra a sessão |
| GET | `/admin/appointments` | Pedidos pendentes (`?view=pending`) ou o dia inteiro (`?date=`: pendentes, confirmados e bloqueios) |
| GET | `/admin/calendar?month=AAAA-MM` | Resumo do mês: por dia, aberto/fechado, confirmadas, pendentes e bloqueios |
| PATCH | `/admin/appointments/:id` | Confirmar, recusar ou cancelar |
| POST | `/admin/appointments/:id/reminder` | Registra o envio do lembrete |
| GET | `/admin/time-off` | Lista os bloqueios |
| POST | `/admin/time-off` | Cria um bloqueio |
| DELETE | `/admin/time-off/:id` | Remove um bloqueio |
| GET / PUT | `/admin/business` | Lê e salva os dados do estabelecimento |

As rotas `/admin/*` (exceto o login) exigem sessão.

## Publicação (Vercel + Neon)

Variáveis de ambiente na Vercel (os nomes estão no [.env.example](.env.example)):

| Variável | Valor |
| --- | --- |
| `DATABASE_URL` | URL do Neon **com** `-pooler` e `sslmode=verify-full` |
| `WEB_URL` | Endereço do site, sem barra no final |
| `NODE_ENV` | `production` |
| `DEMO_MODE` | `true` **só** na demonstração: apaga todo dia os pedidos e clientes de teste |

Migrations e seed rodam do computador, com um `.env.production` (fora do Git) que usa a URL **direta** do Neon (sem `-pooler`):

```powershell
$env:DOTENV_CONFIG_PATH=".env.production"
npx prisma migrate deploy --config prisma7.config.ts
npx prisma db seed --config prisma7.config.ts
Remove-Item Env:DOTENV_CONFIG_PATH
```

## Próximos passos

- Cadastro de serviços e do horário de atendimento pelo painel
- Calendário do mês no painel
- Área "Meus horários" para a cliente, com cancelamento
- Clientes de manutenção (retorno a cada X dias)

---

Desenvolvido por [Maicon Casagranda](https://github.com/MaiconCasagrandaDev) · estudante de Análise e Desenvolvimento de Sistemas · [portfólio](https://portifolio-maicon-sepia.vercel.app/)
