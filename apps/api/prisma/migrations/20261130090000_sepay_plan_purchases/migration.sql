-- SePay payments as in the wedding app: a clan head can buy another plan (CHANGE) as well as
-- renew (RENEW), report a transfer the webhook missed, and the admin confirms or rejects by hand.
ALTER TABLE `PlanPayment` ADD COLUMN `adminNote` VARCHAR(255) NULL,
    ADD COLUMN `bankReference` VARCHAR(100) NULL,
    ADD COLUMN `fromPlanId` CHAR(36) NULL,
    ADD COLUMN `kind` ENUM('RENEW', 'CHANGE') NOT NULL DEFAULT 'RENEW',
    ADD COLUMN `reportedAt` DATETIME(3) NULL,
    ADD COLUMN `resolvedById` CHAR(36) NULL,
    MODIFY `durationMonths` SMALLINT UNSIGNED NULL,
    MODIFY `status` ENUM('PENDING', 'PAID', 'REVIEW', 'REJECTED') NOT NULL DEFAULT 'PENDING';

CREATE UNIQUE INDEX `PlanPayment_bankReference_key` ON `PlanPayment`(`bankReference`);
CREATE INDEX `PlanPayment_resolvedById_idx` ON `PlanPayment`(`resolvedById`);

-- Every incoming transfer that carries one of our payment codes, for reconciliation.
CREATE TABLE `SepayTransaction` (
    `id` CHAR(36) NOT NULL,
    `sepayId` VARCHAR(32) NOT NULL,
    `gateway` VARCHAR(100) NULL,
    `accountNumber` VARCHAR(40) NULL,
    `transactionDate` VARCHAR(40) NULL,
    `amount` INTEGER NOT NULL,
    `content` VARCHAR(500) NULL,
    `referenceCode` VARCHAR(100) NULL,
    `code` VARCHAR(24) NOT NULL,
    `status` ENUM('APPLIED', 'REVIEW', 'RESOLVED') NOT NULL,
    `note` VARCHAR(255) NULL,
    `paymentId` CHAR(36) NULL,
    `resolvedAt` DATETIME(3) NULL,
    `resolvedById` CHAR(36) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `SepayTransaction_sepayId_key`(`sepayId`),
    INDEX `SepayTransaction_status_createdAt_idx`(`status`, `createdAt`),
    INDEX `SepayTransaction_paymentId_idx`(`paymentId`),
    INDEX `SepayTransaction_resolvedById_idx`(`resolvedById`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- The receiving bank account, set by the admin; the SEPAY_BANK / SEPAY_ACCOUNT_* variables are
-- used until this row exists.
CREATE TABLE `PaymentAccount` (
    `id` INTEGER NOT NULL DEFAULT 1,
    `bank` VARCHAR(20) NOT NULL,
    `accountNumber` VARCHAR(30) NOT NULL,
    `accountName` VARCHAR(100) NOT NULL,
    `updatedById` CHAR(36) NULL,
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `PaymentAccount_updatedById_idx`(`updatedById`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `PlanPayment` ADD CONSTRAINT `PlanPayment_resolvedById_fkey` FOREIGN KEY (`resolvedById`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE `SepayTransaction` ADD CONSTRAINT `SepayTransaction_paymentId_fkey` FOREIGN KEY (`paymentId`) REFERENCES `PlanPayment`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE `SepayTransaction` ADD CONSTRAINT `SepayTransaction_resolvedById_fkey` FOREIGN KEY (`resolvedById`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE `PaymentAccount` ADD CONSTRAINT `PaymentAccount_updatedById_fkey` FOREIGN KEY (`updatedById`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
