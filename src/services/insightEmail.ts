import { InsightEmailPeriod, InsightEmailStatus } from "@prisma/client";

import { prisma } from "../lib/prisma";
import { getUserDashboardForRange } from "./dashboard";
import { sendInsightEmail } from "./email";
import { generateInsightEmailContent } from "./llm";
import { InsightEmailPeriodType } from "../types/insight-email";

interface InsightPeriodWindow {
  periodType: InsightEmailPeriod;
  startDate: Date;
  endDate: Date;
}

function buildInsightPeriodWindow(periodType: InsightEmailPeriodType): InsightPeriodWindow {
  const now = new Date();
  const endDate = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 23, 59, 59, 999));
  const startDate = new Date(endDate);

  if (periodType === "WEEKLY") {
    startDate.setUTCDate(endDate.getUTCDate() - 6);
  } else {
    startDate.setUTCDate(endDate.getUTCDate() - 29);
  }

  startDate.setUTCHours(0, 0, 0, 0);

  return {
    periodType,
    startDate,
    endDate
  };
}

export async function sendUserInsightEmail(
  userId: string,
  periodType: InsightEmailPeriodType
) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      email: true
    }
  });

  if (!user) {
    throw new Error("User not found.");
  }

  const period = buildInsightPeriodWindow(periodType);
  const existingLog = await prisma.insightEmailLog.findUnique({
    where: {
      userId_periodType_periodStart_periodEnd: {
        userId: user.id,
        periodType: period.periodType,
        periodStart: period.startDate,
        periodEnd: period.endDate
      }
    }
  });

  if (existingLog) {
    return {
      status: existingLog.status,
      message: "Insight email already processed for this period."
    };
  }

  const dashboard = await getUserDashboardForRange(user.id, period.startDate, period.endDate);
  if (dashboard.summary.transactionCount === 0) {
    await prisma.insightEmailLog.create({
      data: {
        userId: user.id,
        periodType: period.periodType,
        periodStart: period.startDate,
        periodEnd: period.endDate,
        recipient_email: user.email,
        subject: `${periodType === "WEEKLY" ? "Weekly" : "Monthly"} transaction insight`,
        status: InsightEmailStatus.SKIPPED,
        errorMessage: "No stored transaction activity in the selected period."
      }
    });

    return {
      status: "SKIPPED",
      message: "No transaction activity found for this period."
    };
  }

  const emailContent = await generateInsightEmailContent(dashboard, periodType);

  try {
    await sendInsightEmail({
      to: {
        address: user.email,
        name: user.email
      },
      subject: emailContent.subject,
      html: emailContent.html
    });

    await prisma.insightEmailLog.create({
      data: {
        userId: user.id,
        periodType: period.periodType,
        periodStart: period.startDate,
        periodEnd: period.endDate,
        recipient_email: user.email,
        subject: emailContent.subject,
        status: InsightEmailStatus.SENT
      }
    });

    return {
      status: "SENT",
      message: "Insight email sent successfully.",
      generatedBy: emailContent.generatedBy
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Insight email failed.";

    await prisma.insightEmailLog.create({
      data: {
        userId: user.id,
        periodType: period.periodType,
        periodStart: period.startDate,
        periodEnd: period.endDate,
        recipient_email: user.email,
        subject: emailContent.subject,
        status: InsightEmailStatus.FAILED,
        errorMessage: message
      }
    });

    throw new Error(message);
  }
}

export async function sendInsightEmailsForAllUsers(periodType: InsightEmailPeriodType) {
  const users = await prisma.user.findMany({
    select: { id: true }
  });

  for (const user of users) {
    try {
      await sendUserInsightEmail(user.id, periodType);
    } catch (error) {
      console.warn(`Insight email failed for user ${user.id}:`, error);
    }
  }
}
