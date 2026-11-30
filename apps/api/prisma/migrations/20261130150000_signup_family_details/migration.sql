-- AlterTable
ALTER TABLE `ServiceRegistration`
  ADD COLUMN `familyName` VARCHAR(100) NULL,
  ADD COLUMN `deathAnniversary` VARCHAR(5) NULL,
  ADD COLUMN `ancestryOrigin` VARCHAR(255) NULL,
  ADD COLUMN `googleSub` VARCHAR(255) NULL,
  ADD COLUMN `googleEmail` VARCHAR(191) NULL;
