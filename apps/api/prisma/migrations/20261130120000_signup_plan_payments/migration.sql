-- AlterTable
ALTER TABLE `PlanPayment` ADD COLUMN `registrationId` CHAR(36) NULL,
    MODIFY `familyId` CHAR(36) NULL,
    MODIFY `kind` ENUM('RENEW', 'CHANGE', 'SIGNUP') NOT NULL DEFAULT 'RENEW';

-- CreateIndex
CREATE INDEX `PlanPayment_registrationId_idx` ON `PlanPayment`(`registrationId`);

-- AddForeignKey
ALTER TABLE `PlanPayment` ADD CONSTRAINT `PlanPayment_registrationId_fkey` FOREIGN KEY (`registrationId`) REFERENCES `ServiceRegistration`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

