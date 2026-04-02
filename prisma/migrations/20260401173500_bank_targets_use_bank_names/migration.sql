-- Drop the legacy uniqueness constraint on sender email addresses.
DROP INDEX IF EXISTS "BankTarget_userId_target_email_address_key";

-- Add the new bank-based columns.
ALTER TABLE "BankTarget"
ADD COLUMN "bank_key" TEXT,
ADD COLUMN "bank_name" TEXT;

-- Preserve existing rows by migrating the old target email into the new fields.
UPDATE "BankTarget"
SET
  "bank_name" = COALESCE(NULLIF("target_email_address", ''), 'Imported Bank Target'),
  "bank_key" = regexp_replace(
    lower(COALESCE(NULLIF("target_email_address", ''), "id")),
    '[^a-z0-9]+',
    '-',
    'g'
  );

-- Enforce the new non-null contract.
ALTER TABLE "BankTarget"
ALTER COLUMN "bank_key" SET NOT NULL,
ALTER COLUMN "bank_name" SET NOT NULL;

-- Remove the legacy column now that data has been copied.
ALTER TABLE "BankTarget"
DROP COLUMN "target_email_address";

-- Add the new uniqueness constraint.
CREATE UNIQUE INDEX "BankTarget_userId_bank_key_key" ON "BankTarget"("userId", "bank_key");
