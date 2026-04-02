-- CreateTable
CREATE TABLE "User" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "password_hash" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ConnectedAccount" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "email_address" TEXT NOT NULL,
    "encrypted_refresh_token" TEXT NOT NULL,
    "iv" TEXT NOT NULL,
    "auth_tag" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ConnectedAccount_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BankTarget" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "target_email_address" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BankTarget_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Transaction" (
    "id" TEXT NOT NULL,
    "connectedAccountId" TEXT NOT NULL,
    "source_message_id" TEXT NOT NULL,
    "transaction_type" TEXT NOT NULL,
    "date" TIMESTAMP(3) NOT NULL,
    "encrypted_amount" TEXT NOT NULL,
    "amount_iv" TEXT NOT NULL,
    "amount_auth_tag" TEXT NOT NULL,
    "encrypted_merchant" TEXT NOT NULL,
    "merchant_iv" TEXT NOT NULL,
    "merchant_auth_tag" TEXT NOT NULL,
    "encrypted_balance" TEXT NOT NULL,
    "balance_iv" TEXT NOT NULL,
    "balance_auth_tag" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Transaction_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

-- CreateIndex
CREATE INDEX "ConnectedAccount_userId_idx" ON "ConnectedAccount"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "ConnectedAccount_userId_email_address_key" ON "ConnectedAccount"("userId", "email_address");

-- CreateIndex
CREATE INDEX "BankTarget_userId_idx" ON "BankTarget"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "BankTarget_userId_target_email_address_key" ON "BankTarget"("userId", "target_email_address");

-- CreateIndex
CREATE UNIQUE INDEX "Transaction_source_message_id_key" ON "Transaction"("source_message_id");

-- CreateIndex
CREATE INDEX "Transaction_connectedAccountId_date_idx" ON "Transaction"("connectedAccountId", "date");

-- AddForeignKey
ALTER TABLE "ConnectedAccount" ADD CONSTRAINT "ConnectedAccount_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BankTarget" ADD CONSTRAINT "BankTarget_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Transaction" ADD CONSTRAINT "Transaction_connectedAccountId_fkey" FOREIGN KEY ("connectedAccountId") REFERENCES "ConnectedAccount"("id") ON DELETE CASCADE ON UPDATE CASCADE;
