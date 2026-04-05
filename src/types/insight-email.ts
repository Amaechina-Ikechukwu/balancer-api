export type InsightEmailPeriodType = "WEEKLY" | "MONTHLY";

export interface InsightEmailContent {
  subject: string;
  previewText: string;
  html: string;
  text: string;
  generatedBy: "ai" | "rule_based";
}
