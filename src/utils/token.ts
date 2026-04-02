import crypto from "crypto";

import { env } from "../config/env";

const TOKEN_TTL_MS = 7 * 24 * 60 * 60 * 1000;

interface AccessTokenPayload {
  sub: string;
  email: string;
  exp: number;
}

function sign(value: string): string {
  return crypto
    .createHmac("sha256", env.appTokenSecret)
    .update(value)
    .digest("base64url");
}

export function createAccessToken(user: { id: string; email: string }): string {
  const payload: AccessTokenPayload = {
    sub: user.id,
    email: user.email,
    exp: Date.now() + TOKEN_TTL_MS
  };

  const encodedPayload = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  return `${encodedPayload}.${sign(encodedPayload)}`;
}

export function verifyAccessToken(token: string): AccessTokenPayload {
  const [encodedPayload, signature] = token.split(".");

  if (!encodedPayload || !signature) {
    throw new Error("Invalid access token format.");
  }

  const expectedSignature = sign(encodedPayload);
  if (signature.length !== expectedSignature.length) {
    throw new Error("Invalid access token signature.");
  }

  const valid = crypto.timingSafeEqual(
    Buffer.from(signature, "utf8"),
    Buffer.from(expectedSignature, "utf8")
  );

  if (!valid) {
    throw new Error("Invalid access token signature.");
  }

  const payload = JSON.parse(
    Buffer.from(encodedPayload, "base64url").toString("utf8")
  ) as AccessTokenPayload;

  if (!payload.sub || !payload.email || !payload.exp) {
    throw new Error("Access token payload is incomplete.");
  }

  if (Date.now() > payload.exp) {
    throw new Error("Access token has expired.");
  }

  return payload;
}
