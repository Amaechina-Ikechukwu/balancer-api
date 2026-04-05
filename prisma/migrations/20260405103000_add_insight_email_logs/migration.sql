-- Create enums for insight email scheduling and delivery state.
CREATE TYPE "InsightEmailPeriod" AS ENUM ('WEEKLY', 'MONTHLY');
CREATE TYPE "InsightEmailStatus" AS ENUM ('SENT', 'FAILED', 'SKIPPED');

-- Create audit log for scheduled and manually-triggered insight emails.
CREATE TABLE "InsightEmailLog" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "periodType" "InsightEmailPeriod" NOT NULL,
    "periodStart" TIMESTAMP(3) NOT NULL,
    "periodEnd" TIMESTAMP(3) NOT NULL,
    "recipient_email" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "status" "InsightEmailStatus" NOT NULL,
    "errorMessage" TEXT,
    "sentAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "InsightEmailLog_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "InsightEmailLog_userId_periodType_periodStart_periodEnd_key"
ON "InsightEmailLog"("userId", "periodType", "periodStart", "periodEnd");

CREATE INDEX "InsightEmailLog_userId_periodType_sentAt_idx"
ON "InsightEmailLog"("userId", "periodType", "sentAt");

ALTER TABLE "InsightEmailLog"
ADD CONSTRAINT "InsightEmailLog_userId_fkey"
FOREIGN KEY ("userId") REFERENCES "User"("id")
ON DELETE CASCADE
ON UPDATE CASCADE;
