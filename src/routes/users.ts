import { Router } from "express";

import { prisma } from "../lib/prisma";
import { requireAuth } from "../middleware/auth";
import { resolveUserBankTarget } from "../services/bankTargets";
import { getUserDashboard } from "../services/dashboard";
import { sendRegistrationWelcomeEmail } from "../services/email";
import { sendUserInsightEmail } from "../services/insightEmail";
import { decrypt } from "../utils/crypto";
import { hashPassword, verifyPassword } from "../utils/password";
import { createAccessToken } from "../utils/token";

const router = Router();

function validateEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function validatePassword(password: string): boolean {
  return password.length >= 8;
}

function parsePositiveInteger(value: unknown): number | undefined {
  if (value === undefined || value === null || value === "") {
    return undefined;
  }

  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed <= 0) {
    throw new Error("Expected a positive integer.");
  }

  return parsed;
}

function parseDateInput(value: unknown, fieldName: string): Date | undefined {
  if (value === undefined || value === null || value === "") {
    return undefined;
  }

  const parsed = new Date(String(value));
  if (Number.isNaN(parsed.getTime())) {
    throw new Error(`${fieldName} must be a valid ISO date string.`);
  }

  return parsed;
}

function buildTransactionDateFilter(query: Record<string, unknown>) {
  const month = parsePositiveInteger(query.month);
  const year = parsePositiveInteger(query.year);
  const dateFrom = parseDateInput(query.date_from, "date_from");
  const dateTo = parseDateInput(query.date_to, "date_to");

  if ((month && !year) || (!month && year)) {
    throw new Error("month and year must be provided together.");
  }

  if (month && (month < 1 || month > 12)) {
    throw new Error("month must be between 1 and 12.");
  }

  if (dateFrom && dateTo && dateFrom > dateTo) {
    throw new Error("date_from must be before or equal to date_to.");
  }

  const dateFilter: { gte?: Date; lt?: Date; lte?: Date } = {};

  if (month && year) {
    dateFilter.gte = new Date(Date.UTC(year, month - 1, 1));
    dateFilter.lt = new Date(Date.UTC(year, month, 1));
  }

  if (dateFrom) {
    dateFilter.gte = dateFrom;
  }

  if (dateTo) {
    dateFilter.lte = dateTo;
  }

  return Object.keys(dateFilter).length > 0 ? dateFilter : undefined;
}

function getRequestedBanks(body: Record<string, unknown>): string[] {
  const bankArray = Array.isArray(body.banks)
    ? body.banks
        .map((value) => String(value ?? "").trim())
        .filter(Boolean)
    : [];

  if (bankArray.length > 0) {
    return bankArray;
  }

  const singleBank = String(body.bank_name ?? body.bank_key ?? "").trim();
  return singleBank ? [singleBank] : [];
}

router.post("/register", async (req, res, next) => {
  try {
    const email = String(req.body.email ?? "").trim().toLowerCase();
    const password = String(req.body.password ?? "");

    if (!validateEmail(email)) {
      return res.status(400).json({ error: "A valid email is required." });
    }

    if (!validatePassword(password)) {
      return res.status(400).json({ error: "Password must be at least 8 characters." });
    }

    const existingUser = await prisma.user.findUnique({ where: { email } });
    if (existingUser) {
      return res.status(409).json({ error: "User already exists." });
    }

    const passwordHash = await hashPassword(password);
    const user = await prisma.user.create({
      data: {
        email,
        password_hash: passwordHash
      }
    });

    const token = createAccessToken({ id: user.id, email: user.email });

    sendRegistrationWelcomeEmail({
      address: user.email,
      name: user.email
    }).catch((error) => {
      console.warn(`Welcome email failed for user ${user.id}:`, error);
    });

    return res.status(201).json({
      user: {
        id: user.id,
        email: user.email
      },
      token
    });
  } catch (error) {
    return next(error);
  }
});

router.post("/login", async (req, res, next) => {
  try {
    const email = String(req.body.email ?? "").trim().toLowerCase();
    const password = String(req.body.password ?? "");

    const user = await prisma.user.findUnique({ where: { email } });
    if (!user) {
      return res.status(401).json({ error: "Invalid email or password." });
    }

    const passwordMatches = await verifyPassword(password, user.password_hash);
    if (!passwordMatches) {
      return res.status(401).json({ error: "Invalid email or password." });
    }

    const token = createAccessToken({ id: user.id, email: user.email });

    return res.status(200).json({
      user: {
        id: user.id,
        email: user.email
      },
      token
    });
  } catch (error) {
    return next(error);
  }
});

router.get("/me", requireAuth, async (req, res, next) => {
  try {
    const user = await prisma.user.findUnique({
      where: { id: req.authUser!.id },
      select: {
        id: true,
        email: true,
        _count: {
          select: {
            connectedAccounts: true,
            bankTargets: true
          }
        }
      }
    });

    if (!user) {
      return res.status(404).json({ error: "User not found." });
    }

    return res.status(200).json(user);
  } catch (error) {
    return next(error);
  }
});

router.get("/me/connected-accounts", requireAuth, async (req, res, next) => {
  try {
    const connectedAccounts = await prisma.connectedAccount.findMany({
      where: { userId: req.authUser!.id },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        email_address: true,
        status: true,
        lastSyncAt: true,
        lastSyncError: true,
        createdAt: true,
        updatedAt: true
      }
    });

    return res.status(200).json({ connectedAccounts });
  } catch (error) {
    return next(error);
  }
});

router.delete("/me/connected-accounts/:connectedAccountId", requireAuth, async (req, res, next) => {
  try {
    const connectedAccount = await prisma.connectedAccount.findFirst({
      where: {
        id: String(req.params.connectedAccountId ?? ""),
        userId: req.authUser!.id
      }
    });

    if (!connectedAccount) {
      return res.status(404).json({ error: "Connected account not found." });
    }

    await prisma.connectedAccount.delete({
      where: { id: connectedAccount.id }
    });

    return res.status(200).json({ message: "Connected account removed." });
  } catch (error) {
    return next(error);
  }
});

router.get("/me/bank-targets", requireAuth, async (req, res, next) => {
  try {
    const bankTargets = await prisma.bankTarget.findMany({
      where: { userId: req.authUser!.id },
      orderBy: { createdAt: "desc" }
    });

    return res.status(200).json({ bankTargets });
  } catch (error) {
    return next(error);
  }
});

router.post("/me/bank-targets", requireAuth, async (req, res, next) => {
  try {
    const requestedBanks = getRequestedBanks(req.body as Record<string, unknown>);
    if (requestedBanks.length === 0) {
      return res.status(400).json({
        error: "Provide bank_name, bank_key, or a non-empty banks array."
      });
    }

    const resolvedBanks = await Promise.all(
      requestedBanks.map(async (bankInput) => ({
        input: bankInput,
        bank: await resolveUserBankTarget(req.authUser!.id, bankInput)
      }))
    );

    const unsupportedBanks = resolvedBanks.filter((entry) => !entry.bank).map((entry) => entry.input);

    if (unsupportedBanks.length > 0) {
      return res.status(400).json({
        error: "One or more banks could not be verified from Gmail.",
        unsupportedBanks
      });
    }

    const uniqueBanks = Array.from(
      new Map(
        resolvedBanks.map((entry) => {
          const bank = entry.bank!;
          return [bank.bankKey, bank];
        })
      ).values()
    );

    const existingTargets = await prisma.bankTarget.findMany({
      where: {
        userId: req.authUser!.id,
        bank_key: {
          in: uniqueBanks.map((bank) => bank.bankKey)
        }
      }
    });

    const existingKeys = new Set(existingTargets.map((target) => target.bank_key));
    const banksToCreate = uniqueBanks.filter((bank) => !existingKeys.has(bank.bankKey));

    if (banksToCreate.length > 0) {
      await prisma.bankTarget.createMany({
        data: banksToCreate.map((bank) => ({
          userId: req.authUser!.id,
          bank_key: bank.bankKey,
          bank_name: bank.bankName
        }))
      });
    }

    const bankTargets = await prisma.bankTarget.findMany({
      where: {
        userId: req.authUser!.id,
        bank_key: {
          in: uniqueBanks.map((bank) => bank.bankKey)
        }
      },
      orderBy: { createdAt: "desc" }
    });

    return res.status(201).json({
      bankTargets,
      createdCount: banksToCreate.length,
      skippedCount: uniqueBanks.length - banksToCreate.length
    });
  } catch (error) {
    return next(error);
  }
});

router.delete("/me/bank-targets/:bankTargetId", requireAuth, async (req, res, next) => {
  try {
    const bankTarget = await prisma.bankTarget.findFirst({
      where: {
        id: String(req.params.bankTargetId ?? ""),
        userId: req.authUser!.id
      }
    });

    if (!bankTarget) {
      return res.status(404).json({ error: "Bank target not found." });
    }

    await prisma.bankTarget.delete({
      where: { id: bankTarget.id }
    });

    return res.status(200).json({ message: "Bank target removed." });
  } catch (error) {
    return next(error);
  }
});

router.get("/me/transactions", requireAuth, async (req, res, next) => {
  try {
    const limit = Math.min(Math.max(Number(req.query.limit ?? 20), 1), 100);
    const dateFilter = buildTransactionDateFilter(req.query as Record<string, unknown>);

    const transactions = await prisma.transaction.findMany({
      where: {
        connectedAccount: {
          userId: req.authUser!.id
        },
        ...(dateFilter ? { date: dateFilter } : {})
      },
      orderBy: { date: "desc" },
      take: limit,
      include: {
        connectedAccount: {
          select: {
            id: true,
            email_address: true
          }
        }
      }
    });

    return res.status(200).json({
      transactions: transactions.map((transaction) => ({
        id: transaction.id,
        source_message_id: transaction.source_message_id,
        transaction_type: transaction.transaction_type,
        currency: transaction.currency,
        date: transaction.date,
        amount: decrypt(
          transaction.encrypted_amount,
          transaction.amount_iv,
          transaction.amount_auth_tag
        ),
        merchant_or_sender: decrypt(
          transaction.encrypted_merchant,
          transaction.merchant_iv,
          transaction.merchant_auth_tag
        ),
        balance: decrypt(
          transaction.encrypted_balance,
          transaction.balance_iv,
          transaction.balance_auth_tag
        ),
        connectedAccount: transaction.connectedAccount
      })),
      filters: {
        limit,
        month: req.query.month ? Number(req.query.month) : null,
        year: req.query.year ? Number(req.query.year) : null,
        date_from: req.query.date_from ? String(req.query.date_from) : null,
        date_to: req.query.date_to ? String(req.query.date_to) : null
      }
    });
  } catch (error) {
    return next(error);
  }
});

router.get("/me/dashboard", requireAuth, async (req, res, next) => {
  try {
    const days = parsePositiveInteger(req.query.days) ?? 30;
    const dashboard = await getUserDashboard(req.authUser!.id, days);

    return res.status(200).json(dashboard);
  } catch (error) {
    return next(error);
  }
});

router.post("/me/insight-emails/send", requireAuth, async (req, res, next) => {
  try {
    const period = String(req.body.period ?? "").trim().toUpperCase();
    if (period !== "WEEKLY" && period !== "MONTHLY") {
      return res.status(400).json({
        error: "period must be WEEKLY or MONTHLY."
      });
    }

    const result = await sendUserInsightEmail(req.authUser!.id, period);
    return res.status(200).json(result);
  } catch (error) {
    return next(error);
  }
});

export default router;
