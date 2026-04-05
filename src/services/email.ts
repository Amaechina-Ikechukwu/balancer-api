import { env } from "../config/env";

interface SendInsightEmailOptions {
  to: {
    address: string;
    name?: string;
  };
  subject: string;
  html: string;
}

const EMAIL_THEME = {
  background: "#F4F7FC",
  surface: "#FFFFFF",
  mutedSurface: "#EEF3FB",
  primaryText: "#102048",
  secondaryText: "#6A7695",
  border: "#D8E1F0",
  accentBlue: "#4B7AFF",
  deepNavy: "#14316C",
  softBlue: "#DDE8FF",
  success: "#27C498"
} as const;

async function sendMail(options: SendInsightEmailOptions): Promise<void> {
  if (!env.zeptoMailUrl || !env.zeptoMailToken || !env.emailFromAddress) {
    throw new Error("ZeptoMail is not configured. Set ZEPTO_MAIL_URL, ZEPTO_MAIL_TOKEN, and EMAIL_FROM_ADDRESS.");
  }

  const response = await fetch(env.zeptoMailUrl, {
    method: "POST",
    headers: {
      Authorization: env.zeptoMailToken,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      from: {
        address: env.emailFromAddress,
        name: env.emailFromName
      },
      to: [
        {
          email_address: {
            address: options.to.address,
            name: options.to.name ?? options.to.address
          }
        }
      ],
      subject: options.subject,
      htmlbody: options.html
    })
  });

  if (!response.ok) {
    const errorBody = await response.text();
    throw new Error(`ZeptoMail send failed: ${response.status} ${errorBody}`);
  }
}

export async function sendInsightEmail(options: SendInsightEmailOptions): Promise<void> {
  return sendMail(options);
}

function buildWelcomeEmailShell(title: string, subtitle: string, bodyHtml: string): string {
  return [
    `<div style="margin:0;padding:32px 16px;background:${EMAIL_THEME.background};font-family:Arial,sans-serif;color:${EMAIL_THEME.primaryText};">`,
    `<div style="max-width:640px;margin:0 auto;background:${EMAIL_THEME.surface};border:1px solid ${EMAIL_THEME.border};border-radius:24px;overflow:hidden;box-shadow:0 18px 45px rgba(20,49,108,0.08);">`,
    `<div style="padding:28px 28px 22px;background:linear-gradient(135deg, ${EMAIL_THEME.deepNavy} 0%, ${EMAIL_THEME.accentBlue} 100%);color:#FFFFFF;">`,
    `<div style="font-size:12px;font-weight:700;letter-spacing:0.16em;text-transform:uppercase;opacity:0.9;">Balancer</div>`,
    `<h1 style="margin:12px 0 10px;font-size:28px;line-height:1.2;font-weight:700;">${title}</h1>`,
    `<p style="margin:0;font-size:15px;line-height:1.7;color:rgba(255,255,255,0.88);">${subtitle}</p>`,
    `</div>`,
    `<div style="padding:28px;">`,
    bodyHtml,
    `<div style="margin-top:24px;padding:16px 18px;border-radius:16px;background:${EMAIL_THEME.softBlue};border:1px solid ${EMAIL_THEME.border};color:${EMAIL_THEME.deepNavy};font-size:14px;line-height:1.7;">Need help getting started? Connect Gmail, add your bank names, and run your first sync to unlock dashboard insights.</div>`,
    `<div style="margin-top:24px;font-size:13px;line-height:1.7;color:${EMAIL_THEME.secondaryText};">You are receiving this email because you created or updated your Balancer account.</div>`,
    `</div>`,
    `</div>`,
    `</div>`
  ].join("");
}

export async function sendRegistrationWelcomeEmail(to: {
  address: string;
  name?: string;
}): Promise<void> {
  const bodyHtml = [
    `<div style="padding:20px;border-radius:18px;background:${EMAIL_THEME.mutedSurface};border:1px solid ${EMAIL_THEME.border};">`,
    `<p style="margin:0 0 12px;font-size:16px;line-height:1.8;color:${EMAIL_THEME.primaryText};">Your account is ready. Balancer helps you turn bank alert emails into clean transaction history, analytics, and privacy-first insights.</p>`,
    `<ul style="margin:0;padding-left:20px;color:${EMAIL_THEME.primaryText};">`,
    `<li style="margin:0 0 10px;">Connect your Gmail account securely</li>`,
    `<li style="margin:0 0 10px;">Add the bank names you use</li>`,
    `<li style="margin:0 0 10px;">Run a sync to populate your dashboard</li>`,
    `</ul>`,
    `</div>`,
    `<div style="margin-top:22px;"><span style="display:inline-block;padding:8px 12px;border-radius:999px;background:${EMAIL_THEME.softBlue};color:${EMAIL_THEME.deepNavy};font-size:12px;font-weight:700;letter-spacing:0.04em;text-transform:uppercase;">Welcome aboard</span></div>`
  ].join("");

  await sendMail({
    to,
    subject: "Welcome to Balancer",
    html: buildWelcomeEmailShell(
      "Welcome to Balancer",
      "Your transaction workspace is ready.",
      bodyHtml
    )
  });
}

export async function sendGmailConnectedEmail(to: {
  address: string;
  name?: string;
}, connectedGmail: string): Promise<void> {
  const bodyHtml = [
    `<div style="padding:20px;border-radius:18px;background:${EMAIL_THEME.mutedSurface};border:1px solid ${EMAIL_THEME.border};">`,
    `<p style="margin:0 0 12px;font-size:16px;line-height:1.8;color:${EMAIL_THEME.primaryText};">Your Gmail account <strong>${connectedGmail}</strong> has been connected successfully.</p>`,
    `<ul style="margin:0;padding-left:20px;color:${EMAIL_THEME.primaryText};">`,
    `<li style="margin:0 0 10px;">Bank emails can now be matched and synced</li>`,
    `<li style="margin:0 0 10px;">Your dashboard will update as transactions are stored</li>`,
    `<li style="margin:0 0 10px;">Insight emails can now be generated from your activity trends</li>`,
    `</ul>`,
    `</div>`,
    `<div style="margin-top:22px;"><span style="display:inline-block;padding:8px 12px;border-radius:999px;background:rgba(39,196,152,0.12);color:${EMAIL_THEME.success};font-size:12px;font-weight:700;letter-spacing:0.04em;text-transform:uppercase;">Connection confirmed</span></div>`
  ].join("");

  await sendMail({
    to,
    subject: "Your Gmail account is connected",
    html: buildWelcomeEmailShell(
      "Gmail connected successfully",
      "Balancer can now process your bank transaction emails.",
      bodyHtml
    )
  });
}
