import dotenv from "dotenv";

dotenv.config();

function getRequiredEnv(name: string): string {
  const value = process.env[name];

  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }

  return value;
}

function parsePort(value: string | undefined): number {
  if (!value) {
    return 3000;
  }

  const port = Number(value);
  if (!Number.isInteger(port) || port <= 0) {
    throw new Error("PORT must be a positive integer.");
  }

  return port;
}

function validateEncryptionKey(rawKey: string): string {
  const key = Buffer.from(rawKey, "hex");

  if (key.length !== 32) {
    throw new Error("ENCRYPTION_KEY must be exactly 32 bytes encoded as 64 hex characters.");
  }

  return rawKey;
}

function parseFrontendOrigins(): string[] {
  const rawOrigins = process.env.FRONTEND_ORIGINS ?? process.env.FRONTEND_ORIGIN ?? "http://localhost:5173";

  return rawOrigins
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);
}

function parseBoolean(value: string | undefined, defaultValue: boolean): boolean {
  if (value === undefined) {
    return defaultValue;
  }

  return ["1", "true", "yes", "on"].includes(value.trim().toLowerCase());
}

export const env = {
  nodeEnv: process.env.NODE_ENV ?? "development",
  port: parsePort(process.env.PORT),
  databaseUrl: getRequiredEnv("DATABASE_URL"),
  frontendOrigin: process.env.FRONTEND_ORIGIN ?? "http://localhost:5173",
  frontendOrigins: parseFrontendOrigins(),
  frontendOAuthSuccessUrl: process.env.FRONTEND_OAUTH_SUCCESS_URL,
  frontendOAuthErrorUrl: process.env.FRONTEND_OAUTH_ERROR_URL,
  enableInsightEmails: parseBoolean(process.env.ENABLE_INSIGHT_EMAILS, false),
  insightEmailTimezone: process.env.INSIGHT_EMAIL_TIMEZONE ?? "Africa/Lagos",
  weeklyInsightCron: process.env.WEEKLY_INSIGHT_CRON ?? "0 8 * * 1",
  monthlyInsightCron: process.env.MONTHLY_INSIGHT_CRON ?? "0 8 1 * *",
  zeptoMailUrl: process.env.ZEPTO_MAIL_URL,
  zeptoMailToken: process.env.ZEPTO_MAIL_TOKEN,
  emailFromAddress: process.env.EMAIL_FROM_ADDRESS,
  emailFromName: process.env.EMAIL_FROM_NAME ?? "Balancer Insights",
  encryptionKey: validateEncryptionKey(getRequiredEnv("ENCRYPTION_KEY")),
  appTokenSecret: getRequiredEnv("APP_TOKEN_SECRET"),
  googleClientId: getRequiredEnv("GOOGLE_CLIENT_ID"),
  googleClientSecret: getRequiredEnv("GOOGLE_CLIENT_SECRET"),
  googleRedirectUri: getRequiredEnv("GOOGLE_OAUTH_REDIRECT_URI"),
  googleRedirectUriProd: process.env.GOOGLE_REDIRECT_URI,
  webOauthSuccessUrl: process.env.WEB_OAUTH_SUCCESS_URL,
  webOauthErrorUrl: process.env.WEB_OAUTH_ERROR_URL,
  appOauthSuccessUrl: process.env.APP_OAUTH_SUCCESS_URL,
  appOauthErrorUrl: process.env.APP_OAUTH_ERROR_URL,
  googleOAuthStateSecret: getRequiredEnv("GOOGLE_OAUTH_STATE_SECRET"),
  googleGenAiApiKey: process.env.GOOGLE_GENAI_API_KEY,
  googleGenAiModel: process.env.GOOGLE_GENAI_MODEL ?? "gemini-2.5-flash"
};
