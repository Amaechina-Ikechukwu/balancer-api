import crypto from "crypto";

import { env } from "../config/env";

const MAX_STATE_AGE_MS = 10 * 60 * 1000;

interface OAuthStatePayload {
  userId: string;
  platform?: "web" | "app";
  returnTo?: string;
  iat: number;
}

function sign(value: string): string {
  return crypto
    .createHmac("sha256", env.googleOAuthStateSecret)
    .update(value)
    .digest("base64url");
}

export function createOAuthState(
  userId: string,
  options: {
    platform?: "web" | "app";
    returnTo?: string;
  } = {}
): string {
  const payload: OAuthStatePayload = {
    userId,
    platform: options.platform,
    returnTo: options.returnTo,
    iat: Date.now()
  };

  const encodedPayload = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const signature = sign(encodedPayload);

  return `${encodedPayload}.${signature}`;
}

export function verifyOAuthState(state: string): OAuthStatePayload {
  const [encodedPayload, providedSignature] = state.split(".");

  if (!encodedPayload || !providedSignature) {
    throw new Error("Invalid OAuth state format.");
  }

  const expectedSignature = sign(encodedPayload);
  if (providedSignature.length !== expectedSignature.length) {
    throw new Error("Invalid OAuth state signature.");
  }

  const signaturesMatch = crypto.timingSafeEqual(
    Buffer.from(providedSignature, "utf8"),
    Buffer.from(expectedSignature, "utf8")
  );

  if (!signaturesMatch) {
    throw new Error("Invalid OAuth state signature.");
  }

  const payload = JSON.parse(
    Buffer.from(encodedPayload, "base64url").toString("utf8")
  ) as OAuthStatePayload;

  if (!payload.userId || !payload.iat) {
    throw new Error("OAuth state payload is incomplete.");
  }

  if (Date.now() - payload.iat > MAX_STATE_AGE_MS) {
    throw new Error("OAuth state has expired.");
  }

  return payload;
}
