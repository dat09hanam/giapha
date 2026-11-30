-- AlterTable
ALTER TABLE `ServiceRegistration`
  ADD COLUMN `familyOpenedAt` DATETIME(3) NULL,
  ADD COLUMN `openedFamilyId` CHAR(36) NULL;
