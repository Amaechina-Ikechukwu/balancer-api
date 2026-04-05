import cron from "node-cron";

import { env } from "../config/env";
import { sendInsightEmailsForAllUsers } from "./insightEmail";

let schedulerStarted = false;

export function startInsightEmailScheduler() {
  if (schedulerStarted || !env.enableInsightEmails) {
    return;
  }

  cron.schedule(
    env.weeklyInsightCron,
    async () => {
      await sendInsightEmailsForAllUsers("WEEKLY");
    },
    { timezone: env.insightEmailTimezone }
  );

  cron.schedule(
    env.monthlyInsightCron,
    async () => {
      await sendInsightEmailsForAllUsers("MONTHLY");
    },
    { timezone: env.insightEmailTimezone }
  );

  schedulerStarted = true;
}
