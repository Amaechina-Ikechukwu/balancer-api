import { google, gmail_v1 } from "googleapis";

import {
  deriveBankKey,
  normalizeBankValue,
  resolveBankByInput,
  SupportedBank
} from "../config/banks";
import { createGoogleOAuthClient } from "../lib/google";
import { prisma } from "../lib/prisma";
import { decrypt } from "../utils/crypto";

interface BankResolution {
  bankKey: string;
  bankName: string;
  knownBank: SupportedBank | null;
}

function escapeGmailQueryValue(value: string): string {
  return value.replace(/"/g, "");
}

function buildSenderClauses(senderAddresses: string[]): string[] {
  return senderAddresses.map((address) => {
    const normalized = address.trim().toLowerCase();
    if (!normalized) {
      return "";
    }

    if (normalized.includes("@")) {
      return `from:${normalized}`;
    }

    return `from:${normalized}`;
  });
}

export function buildBankSearchQuery(
  bankName: string,
  knownBank: SupportedBank | null,
  unreadOnly: boolean,
  options: {
    afterDate?: Date;
    beforeDate?: Date;
    transactionOnly?: boolean;
  } = {}
): string {
  const prefix = unreadOnly ? "is:unread" : "in:anywhere";
  const dateClauses = [
    options.afterDate ? `after:${formatGmailDate(options.afterDate)}` : "",
    options.beforeDate ? `before:${formatGmailDate(options.beforeDate)}` : ""
  ].filter(Boolean);
  const transactionClause = options.transactionOnly
    ? '(transaction OR debit OR credit OR transfer OR payment OR purchase OR withdrawal OR deposit OR received OR spent OR balance)'
    : "";

  if (knownBank) {
    const senderClauses = buildSenderClauses(knownBank.senderAddresses).filter(Boolean);
    return [prefix, `(${senderClauses.join(" OR ")})`, transactionClause, ...dateClauses]
      .filter(Boolean)
      .join(" ");
  }

  const escapedName = escapeGmailQueryValue(bankName.trim());
  const normalizedTerm = deriveBankKey(bankName).replace(/-/g, "");

  return [prefix, `(from:${normalizedTerm} OR subject:"${escapedName}")`, transactionClause, ...dateClauses]
    .filter(Boolean)
    .join(" ");
}

function formatGmailDate(date: Date): string {
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, "0");
  const day = String(date.getUTCDate()).padStart(2, "0");

  return `${year}/${month}/${day}`;
}

function getHeaderValue(
  headers: gmail_v1.Schema$MessagePartHeader[] | undefined,
  name: string
): string {
  const header = headers?.find((entry) => entry.name?.toLowerCase() === name.toLowerCase());
  return header?.value ?? "";
}

function extractSenderIdentity(fromHeader: string): string {
  const emailMatch = fromHeader.match(/<([^>]+)>/);
  const email = (emailMatch?.[1] ?? fromHeader).trim().toLowerCase();
  return email;
}

export function messageMatchesBankSender(
  headers: gmail_v1.Schema$MessagePartHeader[] | undefined,
  bankName: string,
  knownBank: SupportedBank | null
): boolean {
  const fromHeader = getHeaderValue(headers, "From").toLowerCase();
  const subjectHeader = getHeaderValue(headers, "Subject").toLowerCase();
  const senderIdentity = extractSenderIdentity(fromHeader);

  if (knownBank) {
    return knownBank.senderAddresses.some((entry) => {
      const normalizedEntry = entry.trim().toLowerCase();
      if (!normalizedEntry) {
        return false;
      }

      if (normalizedEntry.includes("@")) {
        return senderIdentity.includes(normalizedEntry);
      }

      return senderIdentity.endsWith(`@${normalizedEntry}`) || senderIdentity.includes(normalizedEntry);
    });
  }

  const normalizedBankName = normalizeBankValue(bankName);
  const normalizedFrom = normalizeBankValue(fromHeader);
  const normalizedSubject = normalizeBankValue(subjectHeader);

  return (
    normalizedFrom.includes(normalizedBankName) ||
    normalizedSubject.includes(normalizedBankName)
  );
}

async function createAuthorizedGmailClient(connectedAccount: {
  encrypted_refresh_token: string;
  iv: string;
  auth_tag: string;
}) {
  const refreshToken = decrypt(
    connectedAccount.encrypted_refresh_token,
    connectedAccount.iv,
    connectedAccount.auth_tag
  );

  const oauthClient = createGoogleOAuthClient();
  oauthClient.setCredentials({ refresh_token: refreshToken });

  const accessTokenResponse = await oauthClient.getAccessToken();
  if (!accessTokenResponse.token) {
    throw new Error("Unable to exchange refresh token for an access token.");
  }

  return google.gmail({
    version: "v1",
    auth: oauthClient
  });
}

export async function resolveUserBankTarget(
  userId: string,
  input: string
): Promise<BankResolution | null> {
  const cleanedInput = input.trim();
  if (!cleanedInput) {
    return null;
  }

  const knownBank = resolveBankByInput(cleanedInput);
  if (knownBank) {
    return {
      bankKey: knownBank.key,
      bankName: knownBank.name,
      knownBank
    };
  }

  const connectedAccounts = await prisma.connectedAccount.findMany({
    where: { userId },
    select: {
      encrypted_refresh_token: true,
      iv: true,
      auth_tag: true
    }
  });

  if (connectedAccounts.length === 0) {
    return null;
  }

  const query = buildBankSearchQuery(cleanedInput, null, false);

  for (const connectedAccount of connectedAccounts) {
    const gmail = await createAuthorizedGmailClient(connectedAccount);
    const messageList = await gmail.users.messages.list({
      userId: "me",
      q: query,
      maxResults: 10
    });

    for (const messageRef of messageList.data.messages ?? []) {
      if (!messageRef.id) {
        continue;
      }

      const message = await gmail.users.messages.get({
        userId: "me",
        id: messageRef.id,
        format: "metadata",
        metadataHeaders: ["From", "Subject"]
      });

      if (messageMatchesBankSender(message.data.payload?.headers, cleanedInput, null)) {
        return {
          bankKey: deriveBankKey(cleanedInput),
          bankName: cleanedInput,
          knownBank: null
        };
      }
    }
  }

  return null;
}
