import { GoogleGenAI } from "@google/genai";

import { env } from "../config/env";
import { DashboardResponse, DashboardInsight } from "../types/dashboard";
import { ParsedTransaction } from "../types/transaction";

const SYSTEM_PROMPT = [
  "You extract transaction details from bank alert emails.",
  "Return strictly valid JSON with exactly these keys:",
  "transaction_type, amount, currency, date, merchant_or_sender, account_number_masked, balance.",
  "Use null when a value is not present.",
  "Do not wrap the JSON in markdown fences or commentary."
].join(" ");

const DASHBOARD_INSIGHT_SYSTEM_PROMPT = [
  "You analyze 30-day personal finance dashboards.",
  "Return strictly valid JSON with exactly these keys:",
  "summary, highlights, risks, opportunities.",
  "summary must be a short paragraph.",
  "highlights, risks, and opportunities must each be arrays of short strings.",
  "Do not wrap the JSON in markdown fences or commentary."
].join(" ");

interface ParseTransactionOptions {
  fallbackDate?: string;
}

type PartialParsedTransaction = Partial<ParsedTransaction>;

function inferTransactionType(rawEmailText: string): string {
  if (/debit|purchase|withdrawal|spent|payment sent|transfer to/i.test(rawEmailText)) {
    return "debit";
  }

  if (/credit|deposit|received|payment received|transfer received/i.test(rawEmailText)) {
    return "credit";
  }

  return "unknown";
}

function inferAmount(rawEmailText: string): string | null {
  const labeledAmountMatch = rawEmailText.match(
    /\b(?:amount|amt|sum|value|debited|credited|paid|received)[:\s]*(?:NGN|USD|EUR|GBP|KES|ZAR|₦|\$|£|€)?\s*([0-9][0-9,]*(?:\.\d{2})?)\b/i
  );
  if (labeledAmountMatch?.[1]) {
    return labeledAmountMatch[1];
  }

  const currencyAmountMatch = rawEmailText.match(
    /\b(?:NGN|USD|EUR|GBP|KES|ZAR)\s*([0-9][0-9,]*(?:\.\d{2})?)\b/i
  ) ?? rawEmailText.match(/[₦$£€]\s*([0-9][0-9,]*(?:\.\d{2})?)/i);
  if (currencyAmountMatch?.[1]) {
    return currencyAmountMatch[1];
  }

  const formattedAmountMatch = rawEmailText.match(/\b([0-9]{1,3}(?:,[0-9]{3})+(?:\.\d{2})?)\b/);
  if (formattedAmountMatch?.[1]) {
    return formattedAmountMatch[1];
  }

  return null;
}

function inferBalance(rawEmailText: string): string | null {
  const balanceMatch = rawEmailText.match(
    /\b(?:available\s+balance|ledger\s+balance|current\s+balance|balance)[:\s]*(?:NGN|USD|EUR|GBP|KES|ZAR|₦|\$|£|€)?\s*([0-9][0-9,]*(?:\.\d{2})?)\b/i
  );

  return balanceMatch?.[1] ?? null;
}

function inferDate(rawEmailText: string, fallbackDate?: string): string {
  const bankStyleDateMatch = rawEmailText.match(
    /\b(\d{1,2}\s+[A-Za-z]{3,9},\s+\d{4}\s+\|\s+\d{1,2}:\d{2}:\d{2}\s?(?:AM|PM))\b/i
  );
  if (bankStyleDateMatch?.[1]) {
    return bankStyleDateMatch[1];
  }

  const isoLikeMatch = rawEmailText.match(
    /\b(\d{4}-\d{2}-\d{2}(?:[ t]\d{2}:\d{2}(?::\d{2})?)?)\b/
  );
  if (isoLikeMatch?.[1]) {
    return isoLikeMatch[1];
  }

  const slashDateMatch = rawEmailText.match(
    /\b(\d{1,2}[/-]\d{1,2}[/-]\d{2,4}(?:\s+\d{1,2}:\d{2}(?::\d{2})?\s?(?:AM|PM)?)?)\b/i
  );
  if (slashDateMatch?.[1]) {
    return slashDateMatch[1];
  }

  const monthNameDateMatch = rawEmailText.match(
    /\b(\d{1,2}\s+[A-Za-z]{3,9}\s+\d{4}(?:\s+\d{1,2}:\d{2}(?::\d{2})?\s?(?:AM|PM)?)?)\b/
  );
  if (monthNameDateMatch?.[1]) {
    return monthNameDateMatch[1];
  }

  return fallbackDate ?? new Date().toISOString();
}

function sanitizeJsonText(responseText: string): string {
  return responseText.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "").trim();
}

function normalizeOptionalString(value: unknown): string | null {
  if (value === null || value === undefined) {
    return null;
  }

  const normalized = String(value).trim();
  return normalized ? normalized : null;
}

function normalizeParsedTransaction(
  payload: PartialParsedTransaction,
  rawEmailText: string,
  options: ParseTransactionOptions = {}
): ParsedTransaction {
  const fallbackParsed = mockParseTransactionEmail(rawEmailText, options);

  const transactionType =
    payload.transaction_type && String(payload.transaction_type).trim()
      ? String(payload.transaction_type).trim().toLowerCase()
      : fallbackParsed.transaction_type;

  const date =
    payload.date && String(payload.date).trim()
      ? String(payload.date).trim()
      : fallbackParsed.date;

  if (!transactionType || !date) {
    throw new Error("Unable to derive required transaction fields from email.");
  }

  return {
    transaction_type: transactionType,
    amount: normalizeOptionalString(payload.amount) ?? fallbackParsed.amount,
    currency: normalizeOptionalString(payload.currency) ?? fallbackParsed.currency,
    date,
    merchant_or_sender:
      normalizeOptionalString(payload.merchant_or_sender) ?? fallbackParsed.merchant_or_sender,
    account_number_masked:
      normalizeOptionalString(payload.account_number_masked) ?? fallbackParsed.account_number_masked,
    balance: normalizeOptionalString(payload.balance) ?? fallbackParsed.balance
  };
}

function mockParseTransactionEmail(
  rawEmailText: string,
  options: ParseTransactionOptions = {}
): ParsedTransaction {
  const merchantMatch = rawEmailText.match(/(?:merchant|sender|to|from)[:\s]+([^\n\r]+)/i);

  return {
    transaction_type: inferTransactionType(rawEmailText),
    amount: inferAmount(rawEmailText),
    currency: rawEmailText.match(/\b(NGN|USD|EUR|GBP|KES|ZAR)\b/i)?.[1] ?? null,
    date: inferDate(rawEmailText, options.fallbackDate),
    merchant_or_sender: merchantMatch?.[1]?.trim() ?? null,
    account_number_masked: rawEmailText.match(/\b\*{2,}\d{2,4}\b/)?.[0] ?? null,
    balance: inferBalance(rawEmailText)
  };
}

export function isLikelyTransactionEmail(rawEmailText: string, parsed: ParsedTransaction): boolean {
  const normalizedText = rawEmailText.toLowerCase();
  const positiveSignals = [
    /\bdebit(?:ed)?\b/i,
    /\bcredit(?:ed)?\b/i,
    /\bwithdraw(?:al|n)?\b/i,
    /\bdeposit\b/i,
    /\btransfer\b/i,
    /\bpurchase\b/i,
    /\bpayment\b/i,
    /\bpaid\b/i,
    /\breceived\b/i,
    /\bspent\b/i,
    /\bbalance\b/i,
    /\btransaction\b/i
  ];
  const negativeSignals = [
    /\botp\b/i,
    /one[\s-]?time password/i,
    /\bverification code\b/i,
    /\blogin\b/i,
    /\bpassword\b/i,
    /\bwelcome\b/i,
    /\bnewsletter\b/i,
    /\bpromo\b/i,
    /\bmarketing\b/i,
    /\bkyc\b/i,
    /\bprofile update\b/i
  ];

  if (negativeSignals.some((pattern) => pattern.test(normalizedText))) {
    return false;
  }

  const hasPositiveKeyword = positiveSignals.some((pattern) => pattern.test(normalizedText));
  const hasStructuredAmount = Boolean(parsed.amount);
  const hasBalance = Boolean(parsed.balance);
  const hasExplicitTransactionType = parsed.transaction_type !== "unknown";

  return (
    (hasStructuredAmount && (hasPositiveKeyword || hasBalance || hasExplicitTransactionType)) ||
    (hasExplicitTransactionType && hasPositiveKeyword)
  );
}

export async function parseTransactionEmail(
  rawEmailText: string,
  options: ParseTransactionOptions = {}
): Promise<ParsedTransaction> {
  if (!env.googleGenAiApiKey) {
    return mockParseTransactionEmail(rawEmailText, options);
  }

  const client = new GoogleGenAI({ apiKey: env.googleGenAiApiKey });
  const response = await client.models.generateContent({
    model: env.googleGenAiModel,
    contents: [
      {
        role: "user",
        parts: [{ text: rawEmailText }]
      }
    ],
    config: {
      systemInstruction: SYSTEM_PROMPT,
      responseMimeType: "application/json",
      temperature: 0.1
    }
  });

  const responseText = response.text?.trim();
  if (!responseText) {
    return mockParseTransactionEmail(rawEmailText, options);
  }

  try {
    const parsed = JSON.parse(sanitizeJsonText(responseText)) as PartialParsedTransaction;
    return normalizeParsedTransaction(parsed, rawEmailText, options);
  } catch {
    return mockParseTransactionEmail(rawEmailText, options);
  }
}

function buildRuleBasedDashboardInsight(dashboard: DashboardResponse): DashboardInsight {
  const { summary, topSpendingMerchants, topIncomeSources } = dashboard;
  const highlights: string[] = [];
  const risks: string[] = [];
  const opportunities: string[] = [];

  if (summary.totalDebitAmount > summary.totalCreditAmount) {
    risks.push("Outgoing money exceeded incoming money over the last 30 days.");
  }

  if (summary.latestBalance !== null && summary.latestBalance < 1000) {
    risks.push("Latest detected balance is low and may need monitoring.");
  }

  if (topSpendingMerchants[0]) {
    highlights.push(
      `${topSpendingMerchants[0].merchant} was the top spending merchant at ${topSpendingMerchants[0].totalAmount.toFixed(2)}.`
    );
  }

  if (topIncomeSources[0]) {
    highlights.push(
      `${topIncomeSources[0].merchant} was the top income source at ${topIncomeSources[0].totalAmount.toFixed(2)}.`
    );
  }

  if (summary.averageDebitAmount > 0) {
    opportunities.push(
      `Average debit transaction size was ${summary.averageDebitAmount.toFixed(2)}; reviewing repeat spenders may reduce burn.`
    );
  }

  return {
    summary:
      summary.transactionCount === 0
        ? "No transaction activity was stored in the last 30 days."
        : `You had ${summary.transactionCount} stored transactions in the last ${dashboard.period.days} days, with net flow of ${summary.netFlow.toFixed(2)}.`,
    highlights,
    risks,
    opportunities,
    generatedBy: "rule_based"
  };
}

export async function generateDashboardInsights(
  dashboard: DashboardResponse
): Promise<DashboardInsight> {
  if (!env.googleGenAiApiKey) {
    return buildRuleBasedDashboardInsight(dashboard);
  }

  const client = new GoogleGenAI({ apiKey: env.googleGenAiApiKey });

  try {
    const response = await client.models.generateContent({
      model: env.googleGenAiModel,
      contents: [
        {
          role: "user",
          parts: [
            {
              text: JSON.stringify({
                period: dashboard.period,
                summary: dashboard.summary,
                topSpendingMerchants: dashboard.topSpendingMerchants,
                topIncomeSources: dashboard.topIncomeSources,
                largestTransactions: dashboard.largestTransactions,
                accountBreakdown: dashboard.accountBreakdown
              })
            }
          ]
        }
      ],
      config: {
        systemInstruction: DASHBOARD_INSIGHT_SYSTEM_PROMPT,
        responseMimeType: "application/json",
        temperature: 0.2
      }
    });

    const responseText = response.text?.trim();
    if (!responseText) {
      return buildRuleBasedDashboardInsight(dashboard);
    }

    const parsed = JSON.parse(sanitizeJsonText(responseText)) as Omit<
      DashboardInsight,
      "generatedBy"
    >;

    return {
      summary: normalizeOptionalString(parsed.summary) ?? buildRuleBasedDashboardInsight(dashboard).summary,
      highlights: Array.isArray(parsed.highlights)
        ? parsed.highlights.map((value) => String(value)).filter(Boolean)
        : [],
      risks: Array.isArray(parsed.risks)
        ? parsed.risks.map((value) => String(value)).filter(Boolean)
        : [],
      opportunities: Array.isArray(parsed.opportunities)
        ? parsed.opportunities.map((value) => String(value)).filter(Boolean)
        : [],
      generatedBy: "ai"
    };
  } catch {
    return buildRuleBasedDashboardInsight(dashboard);
  }
}
