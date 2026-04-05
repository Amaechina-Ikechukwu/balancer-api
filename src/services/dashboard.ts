import { prisma } from "../lib/prisma";
import { generateDashboardInsights } from "./llm";
import { DashboardResponse } from "../types/dashboard";
import { decrypt } from "../utils/crypto";

interface RawDashboardTransaction {
  id: string;
  transaction_type: string;
  currency: string | null;
  date: Date;
  encrypted_amount: string;
  amount_iv: string;
  amount_auth_tag: string;
  encrypted_merchant: string;
  merchant_iv: string;
  merchant_auth_tag: string;
  encrypted_balance: string;
  balance_iv: string;
  balance_auth_tag: string;
  connectedAccount: {
    id: string;
    email_address: string;
    status: string;
    lastSyncAt: Date | null;
    lastSyncError: string | null;
  };
}

interface NormalizedDashboardTransaction {
  id: string;
  transaction_type: string;
  currency: string | null;
  date: Date;
  amount: number;
  merchant_or_sender: string;
  balance: number | null;
  connectedAccount: RawDashboardTransaction["connectedAccount"];
}

function parseMoney(value: string): number {
  const normalized = value.replace(/[^0-9.-]/g, "");
  const parsed = Number(normalized);

  return Number.isFinite(parsed) ? parsed : 0;
}

function roundMoney(value: number): number {
  return Number(value.toFixed(2));
}

function normalizeTransaction(transaction: RawDashboardTransaction): NormalizedDashboardTransaction {
  return {
    id: transaction.id,
    transaction_type: transaction.transaction_type,
    currency: transaction.currency,
    date: transaction.date,
    amount: parseMoney(
      decrypt(transaction.encrypted_amount, transaction.amount_iv, transaction.amount_auth_tag)
    ),
    merchant_or_sender:
      decrypt(
        transaction.encrypted_merchant,
        transaction.merchant_iv,
        transaction.merchant_auth_tag
      ) || "Unknown",
    balance: (() => {
      const rawBalance = decrypt(
        transaction.encrypted_balance,
        transaction.balance_iv,
        transaction.balance_auth_tag
      );

      return rawBalance ? parseMoney(rawBalance) : null;
    })(),
    connectedAccount: transaction.connectedAccount
  };
}

function formatDateKey(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function enumerateDateKeys(startDate: Date, days: number): string[] {
  return Array.from({ length: days }, (_, index) => {
    const nextDate = new Date(startDate);
    nextDate.setUTCDate(startDate.getUTCDate() + index);
    return formatDateKey(nextDate);
  });
}

function isCredit(transactionType: string): boolean {
  return transactionType.toLowerCase() === "credit";
}

function isDebit(transactionType: string): boolean {
  return transactionType.toLowerCase() === "debit";
}

async function buildDashboardForPeriod(
  userId: string,
  startDate: Date,
  endDate: Date,
  days: number
): Promise<DashboardResponse> {
  const transactions = (await prisma.transaction.findMany({
    where: {
      connectedAccount: {
        userId
      },
      date: {
        gte: startDate,
        lte: endDate
      }
    },
    orderBy: { date: "desc" },
    include: {
      connectedAccount: {
        select: {
          id: true,
          email_address: true,
          status: true,
          lastSyncAt: true,
          lastSyncError: true
        }
      }
    }
  })) as RawDashboardTransaction[];

  const normalizedTransactions = transactions.map(normalizeTransaction);
  const creditTransactions = normalizedTransactions.filter((transaction) =>
    isCredit(transaction.transaction_type)
  );
  const debitTransactions = normalizedTransactions.filter((transaction) =>
    isDebit(transaction.transaction_type)
  );

  const totalCreditAmount = roundMoney(
    creditTransactions.reduce((sum, transaction) => sum + transaction.amount, 0)
  );
  const totalDebitAmount = roundMoney(
    debitTransactions.reduce((sum, transaction) => sum + transaction.amount, 0)
  );
  const netFlow = roundMoney(totalCreditAmount - totalDebitAmount);
  const latestBalanceTransaction = normalizedTransactions.find(
    (transaction) => transaction.balance !== null
  );

  const dayKeys = enumerateDateKeys(startDate, days);
  const dayMap = new Map(
    dayKeys.map((date) => [
      date,
      {
        date,
        transactionCount: 0,
        creditAmount: 0,
        debitAmount: 0,
        netFlow: 0
      }
    ])
  );

  for (const transaction of normalizedTransactions) {
    const dateKey = formatDateKey(transaction.date);
    const day = dayMap.get(dateKey);
    if (!day) {
      continue;
    }

    day.transactionCount += 1;
    if (isCredit(transaction.transaction_type)) {
      day.creditAmount = roundMoney(day.creditAmount + transaction.amount);
    }
    if (isDebit(transaction.transaction_type)) {
      day.debitAmount = roundMoney(day.debitAmount + transaction.amount);
    }
    day.netFlow = roundMoney(day.creditAmount - day.debitAmount);
  }

  const debitMerchantMap = new Map<string, { merchant: string; transactionCount: number; totalAmount: number }>();
  const creditMerchantMap = new Map<string, { merchant: string; transactionCount: number; totalAmount: number }>();

  for (const transaction of normalizedTransactions) {
    const merchant = transaction.merchant_or_sender || "Unknown";
    const targetMap = isCredit(transaction.transaction_type) ? creditMerchantMap : debitMerchantMap;
    const existing = targetMap.get(merchant) ?? {
      merchant,
      transactionCount: 0,
      totalAmount: 0
    };

    existing.transactionCount += 1;
    existing.totalAmount = roundMoney(existing.totalAmount + transaction.amount);
    targetMap.set(merchant, existing);
  }

  const accountMap = new Map<string, DashboardResponse["accountBreakdown"][number]>();
  for (const transaction of normalizedTransactions) {
    const key = transaction.connectedAccount.id;
    const existing = accountMap.get(key) ?? {
      connectedAccountId: transaction.connectedAccount.id,
      email_address: transaction.connectedAccount.email_address,
      status: transaction.connectedAccount.status,
      transactionCount: 0,
      creditAmount: 0,
      debitAmount: 0,
      netFlow: 0,
      lastSyncAt: transaction.connectedAccount.lastSyncAt?.toISOString() ?? null,
      lastSyncError: transaction.connectedAccount.lastSyncError
    };

    existing.transactionCount += 1;
    if (isCredit(transaction.transaction_type)) {
      existing.creditAmount = roundMoney(existing.creditAmount + transaction.amount);
    }
    if (isDebit(transaction.transaction_type)) {
      existing.debitAmount = roundMoney(existing.debitAmount + transaction.amount);
    }
    existing.netFlow = roundMoney(existing.creditAmount - existing.debitAmount);

    accountMap.set(key, existing);
  }

  const response: DashboardResponse = {
    period: {
      days,
      startDate: startDate.toISOString(),
      endDate: endDate.toISOString()
    },
    summary: {
      transactionCount: normalizedTransactions.length,
      creditCount: creditTransactions.length,
      debitCount: debitTransactions.length,
      totalCreditAmount,
      totalDebitAmount,
      netFlow,
      averageCreditAmount: roundMoney(
        creditTransactions.length ? totalCreditAmount / creditTransactions.length : 0
      ),
      averageDebitAmount: roundMoney(
        debitTransactions.length ? totalDebitAmount / debitTransactions.length : 0
      ),
      activeDays: Array.from(dayMap.values()).filter((day) => day.transactionCount > 0).length,
      latestBalance: latestBalanceTransaction?.balance ?? null,
      latestBalanceDate: latestBalanceTransaction?.date.toISOString() ?? null
    },
    dailySeries: Array.from(dayMap.values()),
    topSpendingMerchants: Array.from(debitMerchantMap.values())
      .sort((a, b) => b.totalAmount - a.totalAmount)
      .slice(0, 5),
    topIncomeSources: Array.from(creditMerchantMap.values())
      .sort((a, b) => b.totalAmount - a.totalAmount)
      .slice(0, 5),
    largestTransactions: [...normalizedTransactions]
      .sort((a, b) => b.amount - a.amount)
      .slice(0, 5)
      .map((transaction) => ({
        id: transaction.id,
        transaction_type: transaction.transaction_type,
        merchant_or_sender: transaction.merchant_or_sender,
        amount: roundMoney(transaction.amount),
        currency: transaction.currency,
        date: transaction.date.toISOString(),
        connectedAccount: {
          id: transaction.connectedAccount.id,
          email_address: transaction.connectedAccount.email_address
        }
      })),
    accountBreakdown: Array.from(accountMap.values()).sort(
      (a, b) => b.transactionCount - a.transactionCount
    ),
    insights: {
      summary: "No transaction activity found in the selected period.",
      highlights: [],
      risks: [],
      opportunities: [],
      generatedBy: "rule_based"
    }
  };

  response.insights = await generateDashboardInsights(response);

  return response;
}

export async function getUserDashboard(userId: string, days = 30): Promise<DashboardResponse> {
  const safeDays = Math.min(Math.max(days, 1), 90);
  const endDate = new Date();
  const startDate = new Date(endDate);
  startDate.setUTCDate(endDate.getUTCDate() - (safeDays - 1));
  startDate.setUTCHours(0, 0, 0, 0);

  return buildDashboardForPeriod(userId, startDate, endDate, safeDays);
}

export async function getUserDashboardForRange(
  userId: string,
  startDate: Date,
  endDate: Date
): Promise<DashboardResponse> {
  const msPerDay = 24 * 60 * 60 * 1000;
  const derivedDays = Math.max(
    1,
    Math.round((endDate.getTime() - startDate.getTime()) / msPerDay) + 1
  );

  return buildDashboardForPeriod(userId, startDate, endDate, derivedDays);
}
