-- CreateEnum
CREATE TYPE "Theme" AS ENUM ('NUDE', 'ROSE', 'PEACH', 'SAGE', 'GRAPHITE');

-- CreateTable
CREATE TABLE "business_settings" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "name" TEXT NOT NULL,
    "professionalName" TEXT NOT NULL,
    "whatsapp" TEXT NOT NULL,
    "instagram" TEXT,
    "address" TEXT,
    "coverImageUrl" TEXT,
    "theme" "Theme" NOT NULL DEFAULT 'NUDE',
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "business_settings_pkey" PRIMARY KEY ("id")
);

-- Escrito à mão (o Prisma não gera CHECK):
-- uma instalação atende um estabelecimento, então só pode existir a linha 1
ALTER TABLE "business_settings"
    ADD CONSTRAINT "business_settings_single_row" CHECK ("id" = 1);
