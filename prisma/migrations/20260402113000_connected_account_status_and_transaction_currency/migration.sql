-- Create enum for connected account lifecycle.
CREATE TYPE "ConnectedAccountStatus" AS ENUM ('CONNECTED', 'SYNCING', 'ERROR', 'REQUIRES_REAUTH');

-- Add sync status fields to connected accounts.
ALTER TABLE "ConnectedAccount"
ADD COLUMN "status" "ConnectedAccountStatus" NOT NULL DEFAULT 'CONNECTED',
ADD COLUMN "lastSyncAt" TIMESTAMP(3),
ADD COLUMN "lastSyncError" TEXT;

-- Add transaction currency for frontend display and filtering.
ALTER TABLE "Transaction"
ADD COLUMN "currency" TEXT;
