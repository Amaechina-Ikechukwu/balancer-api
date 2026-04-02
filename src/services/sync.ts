import { google, gmail_v1 } from "googleapis";

import { resolveBankByInput } from "../config/banks";
import { prisma } from "../lib/prisma";
import { createGoogleOAuthClient } from "../lib/google";
import { buildBankSearchQuery, messageMatchesBankSender } from "./bankTargets";
import { ParsedTransaction, SyncResult } from "../types/transaction";
import { decrypt, encrypt } from "../utils/crypto";
import { isLikelyTransactionEmail, parseTransactionEmail } from "./llm";

interface SyncUserEmailsOptions {
  month?: number;
  year?: number;
}

function decodeBase64Url(data: string): string {
  const normalized = data.replace(/-/g, "+").replace(/_/g, "/");
  return Buffer.from(normalized, "base64").toString("utf8");
}

function stripHtml(html: string): string {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function extractPlainTextBody(payload?: gmail_v1.Schema$MessagePart): string | null {
  if (!payload) {
    return null;
  }

  if (payload.mimeType === "text/plain" && payload.body?.data) {
    return decodeBase64Url(payload.body.data);
  }

  if (payload.parts?.length) {
    for (const part of payload.parts) {
      const value = extractPlainTextBody(part);
      if (value) {
        return value;
      }
    }
  }

  if (payload.mimeType === "text/html" && payload.body?.data) {
    return stripHtml(decodeBase64Url(payload.body.data));
  }

  if (payload.body?.data) {
    return decodeBase64Url(payload.body.data);
  }

  return null;
}

function coerceTransactionDate(dateValue: string): Date {
  const normalizedDateValue = dateValue
    .trim()
    .replace(/\s*\|\s*/g, " ")
    .replace(/,\s*(\d{4})/, " $1")
    .replace(/\s+/g, " ");

  const parsed = new Date(normalizedDateValue);
  if (Number.isNaN(parsed.getTime())) {
    throw new Error(`Unable to parse transaction date: ${dateValue}`);
  }

  return parsed;
}

async function persistTransaction(
  connectedAccountId: string,
  messageId: string,
  parsed: ParsedTransaction
) {
  const amountEncryption = encrypt(parsed.amount ?? "");
  const merchantEncryption = encrypt(parsed.merchant_or_sender ?? "");
  const balanceEncryption = encrypt(parsed.balance ?? "");

  await prisma.transaction.upsert({
    where: {
      source_message_id: messageId
    },
    update: {
      transaction_type: parsed.transaction_type,
      currency: parsed.currency,
      date: coerceTransactionDate(parsed.date),
      encrypted_amount: amountEncryption.encryptedText,
      amount_iv: amountEncryption.iv,
      amount_auth_tag: amountEncryption.authTag,
      encrypted_merchant: merchantEncryption.encryptedText,
      merchant_iv: merchantEncryption.iv,
      merchant_auth_tag: merchantEncryption.authTag,
      encrypted_balance: balanceEncryption.encryptedText,
      balance_iv: balanceEncryption.iv,
      balance_auth_tag: balanceEncryption.authTag
    },
    create: {
      connectedAccountId,
      source_message_id: messageId,
      transaction_type: parsed.transaction_type,
      currency: parsed.currency,
      date: coerceTransactionDate(parsed.date),
      encrypted_amount: amountEncryption.encryptedText,
      amount_iv: amountEncryption.iv,
      amount_auth_tag: amountEncryption.authTag,
      encrypted_merchant: merchantEncryption.encryptedText,
      merchant_iv: merchantEncryption.iv,
      merchant_auth_tag: merchantEncryption.authTag,
      encrypted_balance: balanceEncryption.encryptedText,
      balance_iv: balanceEncryption.iv,
      balance_auth_tag: balanceEncryption.authTag
    }
  });
}

async function createAuthorizedOAuthClient(
  encryptedRefreshToken: string,
  iv: string,
  authTag: string
){
  const refreshToken = decrypt(encryptedRefreshToken, iv, authTag);
  const oauthClient = createGoogleOAuthClient();
  oauthClient.setCredentials({ refresh_token: refreshToken });

  const accessTokenResponse = await oauthClient.getAccessToken();
  if (!accessTokenResponse.token) {
    throw new Error("Unable to exchange refresh token for an access token.");
  }

  return oauthClient;
}

function isReauthError(error: unknown): boolean {
  const message = error instanceof Error ? error.message.toLowerCase() : String(error).toLowerCase();

  return (
    message.includes("invalid_grant") ||
    message.includes("token has been expired or revoked") ||
    message.includes("unauthorized") ||
    message.includes("authentication")
  );
}

function buildMonthWindow(options: SyncUserEmailsOptions): { afterDate?: Date; beforeDate?: Date } {
  if (!options.year || !options.month) {
    return {};
  }

  const normalizedMonth = options.month;
  if (normalizedMonth < 1 || normalizedMonth > 12) {
    throw new Error("month must be between 1 and 12.");
  }

  const afterDate = new Date(Date.UTC(options.year, normalizedMonth - 1, 1));
  const beforeDate = new Date(Date.UTC(options.year, normalizedMonth, 1));

  return { afterDate, beforeDate };
}

function getHeaderValue(
  headers: gmail_v1.Schema$MessagePartHeader[] | undefined,
  name: string
): string {
  return headers?.find((header) => header.name?.toLowerCase() === name.toLowerCase())?.value ?? "";
}

function isLikelyTransactionPreview(
  subject: string,
  snippet: string,
  bankName: string
): boolean {
  const combined = `${subject} ${snippet}`.toLowerCase();
  const bankMentioned = combined.includes(bankName.toLowerCase());
  const hasPositiveKeyword = /\b(transaction|debit|credit|transfer|payment|purchase|withdrawal|deposit|received|spent|balance|bill)\b/i.test(
    combined
  );
  const hasNegativeKeyword = /\b(otp|verification|login|password|welcome|newsletter|promo|marketing|kyc)\b/i.test(
    combined
  );
  const hasMoneyPattern = /\b(?:ngn|usd|eur|gbp|kes|zar)\s*[0-9][0-9,]*(?:\.\d{2})?\b|[₦$£€]\s*[0-9][0-9,]*(?:\.\d{2})?|\b[0-9]{1,3}(?:,[0-9]{3})+(?:\.\d{2})?\b/i.test(
    combined
  );

  if (hasNegativeKeyword) {
    return false;
  }

  return hasPositiveKeyword || (bankMentioned && hasMoneyPattern);
}

async function processMessagesInBatches<T>(
  items: T[],
  batchSize: number,
  worker: (item: T) => Promise<void>
) {
  for (let index = 0; index < items.length; index += batchSize) {
    const batch = items.slice(index, index + batchSize);
    await Promise.all(batch.map(worker));
  }
}

export async function syncUserEmails(
  userId: string,
  options: SyncUserEmailsOptions = {}
): Promise<SyncResult> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: {
      connectedAccounts: true,
      bankTargets: true
    }
  });

  if (!user) {
    throw new Error("User not found.");
  }

  if (user.connectedAccounts.length === 0 || user.bankTargets.length === 0) {
    return {
      connectedAccountsScanned: user.connectedAccounts.length,
      candidateMessagesFound: 0,
      messagesExamined: 0,
      messagesFilteredOut: 0,
      transactionsStored: 0
    };
  }

  const { afterDate, beforeDate } = buildMonthWindow(options);

  let candidateMessagesFound = 0;
  let messagesExamined = 0;
  let messagesFilteredOut = 0;
  let transactionsStored = 0;

  for (const connectedAccount of user.connectedAccounts) {
    try {
      await prisma.connectedAccount.update({
        where: { id: connectedAccount.id },
        data: {
          status: "SYNCING",
          lastSyncError: null
        }
      });

      const oauthClient = await createAuthorizedOAuthClient(
        connectedAccount.encrypted_refresh_token,
        connectedAccount.iv,
        connectedAccount.auth_tag
      );

      const gmail = google.gmail({
        version: "v1",
        auth: oauthClient
      });

      const processedMessageIds = new Set<string>();

      for (const bankTarget of user.bankTargets) {
        const knownBank =
          resolveBankByInput(bankTarget.bank_key) ?? resolveBankByInput(bankTarget.bank_name);
        const query = buildBankSearchQuery(bankTarget.bank_name, knownBank, true, {
          afterDate,
          beforeDate,
          transactionOnly: true
        });

        const messageList = await gmail.users.messages.list({
          userId: "me",
          q: query,
          maxResults: 25
        });
        const messageRefs = messageList.data.messages ?? [];
        candidateMessagesFound += messageRefs.length;

        await processMessagesInBatches(messageRefs, 5, async (messageRef) => {
          if (!messageRef.id || processedMessageIds.has(messageRef.id)) {
            return;
          }

          try {
            const metadataMessage = await gmail.users.messages.get({
              userId: "me",
              id: messageRef.id,
              format: "metadata",
              metadataHeaders: ["From", "Subject"]
            });

            if (
              !messageMatchesBankSender(
                metadataMessage.data.payload?.headers,
                bankTarget.bank_name,
                knownBank
              )
            ) {
              messagesFilteredOut += 1;
              return;
            }

            const subject = getHeaderValue(metadataMessage.data.payload?.headers, "Subject");
            const snippet = metadataMessage.data.snippet ?? "";
            if (!isLikelyTransactionPreview(subject, snippet, bankTarget.bank_name)) {
              messagesFilteredOut += 1;
              return;
            }

            processedMessageIds.add(messageRef.id);
            messagesExamined += 1;

            const message = await gmail.users.messages.get({
              userId: "me",
              id: messageRef.id,
              format: "full"
            });

            const rawEmailText = extractPlainTextBody(message.data.payload);
            if (!rawEmailText) {
              messagesFilteredOut += 1;
              return;
            }

            const fallbackDate = message.data.internalDate
              ? new Date(Number(message.data.internalDate)).toISOString()
              : undefined;

            const parsedTransaction = await parseTransactionEmail(rawEmailText, {
              fallbackDate
            });

            if (!isLikelyTransactionEmail(rawEmailText, parsedTransaction)) {
              messagesFilteredOut += 1;
              return;
            }

            await persistTransaction(connectedAccount.id, messageRef.id, parsedTransaction);
            transactionsStored += 1;
          } catch (error) {
            console.warn(`Skipping message ${messageRef.id}:`, error);
          }
        });
      }

      await prisma.connectedAccount.update({
        where: { id: connectedAccount.id },
        data: {
          status: "CONNECTED",
          lastSyncAt: new Date(),
          lastSyncError: null
        }
      });
    } catch (error) {
      await prisma.connectedAccount.update({
        where: { id: connectedAccount.id },
        data: {
          status: isReauthError(error) ? "REQUIRES_REAUTH" : "ERROR",
          lastSyncError: error instanceof Error ? error.message : "Sync failed."
        }
      });

      console.warn(`Connected account ${connectedAccount.id} sync failed:`, error);
    }
  }

  return {
    connectedAccountsScanned: user.connectedAccounts.length,
    candidateMessagesFound,
    messagesExamined,
    messagesFilteredOut,
    transactionsStored
  };
}
