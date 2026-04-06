import { Router } from "express";
import { google } from "googleapis";

import { prisma } from "../lib/prisma";
import { env } from "../config/env";
import { requireAuth } from "../middleware/auth";
import { createGoogleOAuthClient } from "../lib/google";
import { sendGmailConnectedEmail } from "../services/email";
import { encrypt } from "../utils/crypto";
import { createOAuthState, verifyOAuthState } from "../utils/oauthState";

const router = Router();

function buildRedirectUrl(baseUrl: string, params: Record<string, string>): string {
  const url = new URL(baseUrl);

  for (const [key, value] of Object.entries(params)) {
    url.searchParams.set(key, value);
  }

  return url.toString();
}

router.post("/google/url", requireAuth, async (req, res, next) => {
  try {
    const userId = req.authUser!.id;
    const platform = String(req.body.platform ?? "web").toLowerCase();
    const returnTo = typeof req.body.returnTo === "string" ? req.body.returnTo : undefined;

    if (platform !== "web" && platform !== "app") {
      return res.status(400).json({ error: "platform must be web or app." });
    }

    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user) {
      return res.status(404).json({ error: "User not found." });
    }

    const oauthClient = createGoogleOAuthClient();
    const url = oauthClient.generateAuthUrl({
      access_type: "offline",
      prompt: "consent",
      scope: ["https://www.googleapis.com/auth/gmail.readonly"],
      state: createOAuthState(userId, { platform: platform as "web" | "app", returnTo })
    });

    return res.status(200).json({ url });
  } catch (error) {
    return next(error);
  }
});

function resolveRedirectTargets(platform: "web" | "app") {
  if (platform === "app") {
    return {
      successUrl: env.appOauthSuccessUrl,
      errorUrl: env.appOauthErrorUrl
    };
  }

  return {
    successUrl: env.webOauthSuccessUrl,
    errorUrl: env.webOauthErrorUrl
  };
}

router.get("/google/callback", async (req, res, next) => {
  let platform: "web" | "app" = "web";
  try {
    const code = String(req.query.code ?? "");
    const state = String(req.query.state ?? "");

    if (!code || !state) {
      return res.status(400).json({ error: "Google callback requires code and state." });
    }

    const verifiedState = verifyOAuthState(state);
    platform = verifiedState.platform ?? "web";
    const { userId } = verifiedState;
    const oauthClient = createGoogleOAuthClient();
    const tokenResponse = await oauthClient.getToken(code);
    const refreshToken = tokenResponse.tokens.refresh_token;

    if (!refreshToken) {
      return res.status(400).json({
        error:
          "Google did not return a refresh token. Revoke the app in Google account settings and reconnect."
      });
    }

    oauthClient.setCredentials(tokenResponse.tokens);

    const gmail = google.gmail({
      version: "v1",
      auth: oauthClient
    });

    const profile = await gmail.users.getProfile({ userId: "me" });
    const emailAddress = profile.data.emailAddress;

    if (!emailAddress) {
      throw new Error("Unable to resolve Gmail account email address.");
    }

    const encryptedRefreshToken = encrypt(refreshToken);

    await prisma.connectedAccount.upsert({
      where: {
        userId_email_address: {
          userId,
          email_address: emailAddress
        }
      },
      update: {
        encrypted_refresh_token: encryptedRefreshToken.encryptedText,
        iv: encryptedRefreshToken.iv,
        auth_tag: encryptedRefreshToken.authTag,
        status: "CONNECTED",
        lastSyncError: null
      },
      create: {
        userId,
        email_address: emailAddress,
        encrypted_refresh_token: encryptedRefreshToken.encryptedText,
        iv: encryptedRefreshToken.iv,
        auth_tag: encryptedRefreshToken.authTag,
        status: "CONNECTED"
      }
    });

    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { email: true }
    });

    if (user?.email) {
      sendGmailConnectedEmail(
        {
          address: user.email,
          name: user.email
        },
        emailAddress
      ).catch((error) => {
        console.warn(`Gmail connected email failed for user ${userId}:`, error);
      });
    }

    const { successUrl } = resolveRedirectTargets(platform);
    if (successUrl) {
      return res.redirect(
        buildRedirectUrl(successUrl, {
          status: "success",
          email: emailAddress
        })
      );
    }

    return res.status(200).json({
      message: "Google account connected successfully.",
      emailAddress
    });
  } catch (error) {
    const { errorUrl } = resolveRedirectTargets(platform);
    if (errorUrl) {
      const message =
        error instanceof Error ? error.message : "Google account connection failed.";

      return res.redirect(
        buildRedirectUrl(errorUrl, {
          status: "error",
          message
        })
      );
    }

    return next(error);
  }
});

export default router;
