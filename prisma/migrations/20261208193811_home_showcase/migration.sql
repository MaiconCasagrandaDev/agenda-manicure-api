-- AlterTable
ALTER TABLE "business_settings" ADD COLUMN     "about" TEXT,
ADD COLUMN     "aboutImageUrl" TEXT,
ADD COLUMN     "tagline" TEXT;

-- AlterTable
ALTER TABLE "services" ADD COLUMN     "featured" BOOLEAN NOT NULL DEFAULT false;
