import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { Resend } from 'resend';

export interface StandingSummary {
  name: string;
  emoji: string;
  netWorth: number;
  cash: number;
  properties: number;
  bankrupt: boolean;
}

export interface WinningsEmailRequestBody {
  winnerName: string;
  winnerEmoji?: string;
  netWorth: number;
  cash: number;
  propertyCount: number;
  turns: number;
  deals: number;
  matchMode: 'classic' | 'quick15' | 'wealth4m';
  isOnline: boolean;
  roomCode?: string | null;
  standings?: StandingSummary[];
}

export interface WinningsEmailResponse {
  status: number;
  body: {
    ok: boolean;
    sentTo?: string;
    emailId?: string;
    configured?: boolean;
    error?: string;
  };
}

const ROOM_CODE_RE = /^[A-Z2-9]{4}$/;
const ALLOWED_MODES = new Set(['classic', 'quick15', 'wealth4m']);
const MODE_LABELS: Record<string, string> = {
  classic: 'Classic Monopoly',
  quick15: 'Quick Match (15 Rounds)',
  wealth4m: 'Wealth Race (₦4.0M Goal)',
};

// In-memory rate limiter per verified Firebase UID (prevents email spam abuse)
const recentSendsByUid = new Map<string, number[]>();
const COOLDOWN_MS = 20_000;
const WINDOW_MS = 60 * 60 * 1000;
const MAX_PER_HOUR = 6;

function loadFirebaseProjectId(): string {
  const envProjectId = process.env.FIREBASE_PROJECT_ID?.trim();
  if (envProjectId) return envProjectId;
  const __dirname = path.dirname(fileURLToPath(import.meta.url));
  const configPath = path.resolve(__dirname, '..', 'firebase-applet-config.json');
  const raw = fs.readFileSync(configPath, 'utf8');
  const parsed = JSON.parse(raw) as { projectId?: string };
  if (!parsed.projectId || parsed.projectId === 'remixed-project-id') {
    throw new Error('Firebase projectId is not configured.');
  }
  return parsed.projectId;
}

function getFirebaseAdminAuth() {
  const projectId = loadFirebaseProjectId();
  const adminApp = getApps().length > 0 ? getApp() : initializeApp({ projectId });
  return getAuth(adminApp);
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function clampInt(value: unknown, min: number, max: number): number {
  const n = typeof value === 'number' && Number.isFinite(value) ? Math.round(value) : 0;
  return Math.max(min, Math.min(max, n));
}

function cleanText(value: unknown, maxLen: number, fallback: string): string {
  if (typeof value !== 'string') return fallback;
  const trimmed = value.replace(/[\r\n\t]+/g, ' ').trim();
  return (trimmed || fallback).slice(0, maxLen);
}

function formatNaira(amount: number): string {
  return `₦${Math.round(amount).toLocaleString('en-NG')}`;
}

function checkRateLimit(uid: string): string | null {
  const now = Date.now();
  const prev = (recentSendsByUid.get(uid) || []).filter((ts) => now - ts < WINDOW_MS);
  if (prev.length > 0 && now - prev[prev.length - 1] < COOLDOWN_MS) {
    return 'Please wait a few seconds before sending another winnings email.';
  }
  if (prev.length >= MAX_PER_HOUR) {
    return 'Hourly winnings email limit reached. Please try again later.';
  }
  prev.push(now);
  recentSendsByUid.set(uid, prev);
  return null;
}

function buildEmailHtml(params: {
  recipientName: string;
  winnerName: string;
  winnerEmoji: string;
  netWorth: number;
  cash: number;
  propertyCount: number;
  turns: number;
  deals: number;
  modeLabel: string;
  isOnline: boolean;
  roomCode: string | null;
  standings: StandingSummary[];
}): string {
  const safeRecipient = escapeHtml(params.recipientName);
  const safeWinner = escapeHtml(params.winnerName);
  const safeEmoji = escapeHtml(params.winnerEmoji);
  const safeMode = escapeHtml(params.modeLabel);
  const safeRoom = params.roomCode ? escapeHtml(params.roomCode) : null;

  const standingsRows = params.standings
    .map((row, idx) => {
      const rank = idx === 0 ? '👑 #1' : `#${idx + 1}`;
      const statusText = row.bankrupt ? 'Bankrupt' : `${row.properties} hubs`;
      return `
        <tr>
          <td style="padding:10px 12px;border-bottom:1px solid #1e3a5f;color:#f2d06b;font-weight:700;font-size:13px;">${rank}</td>
          <td style="padding:10px 12px;border-bottom:1px solid #1e3a5f;color:#ffffff;font-weight:600;font-size:13px;">${escapeHtml(row.emoji)} ${escapeHtml(row.name)}</td>
          <td style="padding:10px 12px;border-bottom:1px solid #1e3a5f;color:#a5f3fc;font-size:12px;text-align:center;">${escapeHtml(statusText)}</td>
          <td style="padding:10px 12px;border-bottom:1px solid #1e3a5f;color:#f2d06b;font-weight:700;font-size:13px;text-align:right;font-family:monospace;">${escapeHtml(formatNaira(row.netWorth))}</td>
        </tr>
      `;
    })
    .join('');

  return `
<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Kanopoly 3D Winnings Certificate</title>
  </head>
  <body style="margin:0;padding:24px 12px;background-color:#07131e;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#f4ead5;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:580px;margin:0 auto;background-color:#0f2537;border:2px solid #d4af37;border-radius:16px;overflow:hidden;">
      <tr>
        <td style="padding:28px 24px 20px;background:linear-gradient(135deg,#16314f,#0a1c2c);text-align:center;border-bottom:1px solid rgba(212,175,55,0.35);">
          <div style="font-size:42px;line-height:1;">👑</div>
          <div style="margin-top:10px;font-size:11px;letter-spacing:2px;text-transform:uppercase;color:#a5f3fc;font-weight:700;">Official Kasuwa Winnings Certificate</div>
          <h1 style="margin:8px 0 4px;font-size:26px;color:#f2d06b;letter-spacing:1px;">SARKIN KASUWA!</h1>
          <p style="margin:0;font-size:13px;color:#e7dcc5;">Kanopoly 3D: Kano Market &amp; Culture</p>
        </td>
      </tr>
      <tr>
        <td style="padding:24px;">
          <p style="margin:0 0 16px;font-size:14px;line-height:1.6;color:#e7dcc5;">
            Barka da nasara, <strong style="color:#ffffff;">${safeRecipient}</strong>! Here is your official match winnings summary.
          </p>

          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#07131e;border:1px solid rgba(212,175,55,0.45);border-radius:12px;margin-bottom:20px;">
            <tr>
              <td style="padding:18px;text-align:center;">
                <div style="font-size:12px;color:#a5f3fc;text-transform:uppercase;letter-spacing:1px;font-weight:700;">Match Champion</div>
                <div style="margin-top:6px;font-size:22px;font-weight:800;color:#ffffff;">${safeEmoji} ${safeWinner}</div>
                <div style="margin-top:8px;font-size:28px;font-weight:900;color:#f2d06b;font-family:monospace;">${escapeHtml(formatNaira(params.netWorth))}</div>
                <div style="margin-top:4px;font-size:12px;color:#cbd5e1;">Final Net Worth</div>
              </td>
            </tr>
          </table>

          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin-bottom:20px;">
            <tr>
              <td width="33%" style="padding:10px;background-color:#0a1c2c;border:1px solid #1e3a5f;border-radius:10px;text-align:center;">
                <div style="font-size:11px;color:#a5f3fc;">Liquid Cash</div>
                <div style="margin-top:4px;font-size:14px;font-weight:700;color:#ffffff;font-family:monospace;">${escapeHtml(formatNaira(params.cash))}</div>
              </td>
              <td width="8"></td>
              <td width="33%" style="padding:10px;background-color:#0a1c2c;border:1px solid #1e3a5f;border-radius:10px;text-align:center;">
                <div style="font-size:11px;color:#a5f3fc;">Hubs Owned</div>
                <div style="margin-top:4px;font-size:14px;font-weight:700;color:#f2d06b;">${params.propertyCount}</div>
              </td>
              <td width="8"></td>
              <td width="33%" style="padding:10px;background-color:#0a1c2c;border:1px solid #1e3a5f;border-radius:10px;text-align:center;">
                <div style="font-size:11px;color:#a5f3fc;">Turns / Deals</div>
                <div style="margin-top:4px;font-size:14px;font-weight:700;color:#ffffff;">${params.turns} / ${params.deals}</div>
              </td>
            </tr>
          </table>

          <div style="margin-bottom:18px;padding:10px 14px;background-color:#10263a;border-radius:10px;font-size:12px;color:#e7dcc5;">
            <strong style="color:#f2d06b;">Format:</strong> ${safeMode}
            &nbsp;&middot;&nbsp;
            <strong style="color:#f2d06b;">Mode:</strong> ${params.isOnline ? 'Online Multiplayer' : 'Solo / Local'}${safeRoom ? ` (Room ${safeRoom})` : ''}
          </div>

          ${
            standingsRows
              ? `
          <div style="margin-bottom:8px;font-size:12px;font-weight:700;color:#f2d06b;text-transform:uppercase;letter-spacing:1px;">Final Kasuwa Leaderboard</div>
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#07131e;border:1px solid #1e3a5f;border-radius:10px;overflow:hidden;">
            <thead>
              <tr style="background-color:#10263a;">
                <th style="padding:8px 12px;text-align:left;font-size:11px;color:#a5f3fc;">Rank</th>
                <th style="padding:8px 12px;text-align:left;font-size:11px;color:#a5f3fc;">Trader</th>
                <th style="padding:8px 12px;text-align:center;font-size:11px;color:#a5f3fc;">Portfolio</th>
                <th style="padding:8px 12px;text-align:right;font-size:11px;color:#a5f3fc;">Net Worth</th>
              </tr>
            </thead>
            <tbody>${standingsRows}</tbody>
          </table>
          `
              : ''
          }
        </td>
      </tr>
      <tr>
        <td style="padding:16px 24px;background-color:#07131e;border-top:1px solid rgba(212,175,55,0.25);text-align:center;font-size:11px;color:#94a3b8;">
          Sent automatically by Kanopoly 3D &middot; Kano Market, Culture &amp; Tech Innovation
        </td>
      </tr>
    </table>
  </body>
</html>
  `.trim();
}

export async function handleWinningsEmailRequest(
  authorizationHeader: string | string[] | undefined,
  rawBody: unknown
): Promise<WinningsEmailResponse> {
  // 1. Verify Bearer Firebase ID token (zero IAM required)
  const authStr = Array.isArray(authorizationHeader)
    ? authorizationHeader[0]
    : authorizationHeader;
  if (!authStr || !authStr.startsWith('Bearer ')) {
    return {
      status: 401,
      body: { ok: false, error: 'Sign in with Google to email your winnings summary.' },
    };
  }

  const idToken = authStr.slice(7).trim();
  if (!idToken || idToken.length > 4096) {
    return {
      status: 401,
      body: { ok: false, error: 'Invalid authentication token.' },
    };
  }

  let verifiedUid: string;
  let verifiedEmail: string;
  let verifiedDisplayName: string;
  try {
    const decoded = await getFirebaseAdminAuth().verifyIdToken(idToken);
    if (!decoded.email || decoded.email_verified !== true) {
      return {
        status: 403,
        body: { ok: false, error: 'A verified Google email address is required to receive receipts.' },
      };
    }
    verifiedUid = decoded.uid;
    verifiedEmail = decoded.email;
    verifiedDisplayName = cleanText(decoded.name, 32, 'Kano Trader');
  } catch {
    return {
      status: 401,
      body: { ok: false, error: 'Your sign-in session expired. Please sign in again.' },
    };
  }

  // 2. Check Resend server configuration
  const apiKey = process.env.RESEND_API_KEY?.trim();
  if (!apiKey) {
    return {
      status: 503,
      body: {
        ok: false,
        configured: false,
        error: 'Resend is not configured yet — add RESEND_API_KEY in Secrets / Vercel Environment Variables.',
      },
    };
  }

  // 3. Enforce per-user rate limit
  const rateErr = checkRateLimit(verifiedUid);
  if (rateErr) {
    return { status: 429, body: { ok: false, error: rateErr } };
  }

  // 4. Validate and sanitize request payload
  if (!rawBody || typeof rawBody !== 'object') {
    return { status: 400, body: { ok: false, error: 'Missing winnings payload.' } };
  }
  const input = rawBody as Partial<WinningsEmailRequestBody>;
  const winnerName = cleanText(input.winnerName, 32, 'Sarkin Trade');
  const winnerEmoji = cleanText(input.winnerEmoji, 8, '👑');
  const netWorth = clampInt(input.netWorth, 0, 1_000_000_000);
  const cash = clampInt(input.cash, 0, 1_000_000_000);
  const propertyCount = clampInt(input.propertyCount, 0, 24);
  const turns = clampInt(input.turns, 0, 10_000);
  const deals = clampInt(input.deals, 0, 10_000);
  const matchMode =
    typeof input.matchMode === 'string' && ALLOWED_MODES.has(input.matchMode)
      ? input.matchMode
      : 'classic';
  const modeLabel = MODE_LABELS[matchMode] || 'Classic Monopoly';
  const isOnline = Boolean(input.isOnline);
  const roomCode =
    typeof input.roomCode === 'string' && ROOM_CODE_RE.test(input.roomCode.trim().toUpperCase())
      ? input.roomCode.trim().toUpperCase()
      : null;

  const standings: StandingSummary[] = Array.isArray(input.standings)
    ? input.standings
        .slice(0, 4)
        .filter((item): item is StandingSummary => Boolean(item && typeof item === 'object'))
        .map((item) => ({
          name: cleanText(item.name, 32, 'Trader'),
          emoji: cleanText(item.emoji, 8, '🏛️'),
          netWorth: clampInt(item.netWorth, 0, 1_000_000_000),
          cash: clampInt(item.cash, 0, 1_000_000_000),
          properties: clampInt(item.properties, 0, 24),
          bankrupt: Boolean(item.bankrupt),
        }))
        .sort((a, b) => b.netWorth - a.netWorth)
    : [];

  const fromAddress =
    process.env.RESEND_FROM_EMAIL?.trim() || 'Kanopoly 3D <onboarding@resend.dev>';

  const subject = `👑 Kanopoly 3D Winnings: ${winnerName} (${formatNaira(netWorth)})`;
  const html = buildEmailHtml({
    recipientName: verifiedDisplayName,
    winnerName,
    winnerEmoji,
    netWorth,
    cash,
    propertyCount,
    turns,
    deals,
    modeLabel,
    isOnline,
    roomCode,
    standings,
  });

  const textLines = [
    `SARKIN KASUWA! Kanopoly 3D Winnings Certificate`,
    `Champion: ${winnerName}`,
    `Final Net Worth: ${formatNaira(netWorth)}`,
    `Liquid Cash: ${formatNaira(cash)} | Hubs Owned: ${propertyCount} | Turns: ${turns} | Deals: ${deals}`,
    `Format: ${modeLabel} (${isOnline ? 'Online Multiplayer' : 'Solo / Local'}${roomCode ? ` - Room ${roomCode}` : ''})`,
  ];
  if (standings.length > 0) {
    textLines.push('', 'Final Leaderboard:');
    standings.forEach((s, i) => {
      textLines.push(`#${i + 1} ${s.name}: ${formatNaira(s.netWorth)} (${s.bankrupt ? 'Bankrupt' : `${s.properties} hubs`})`);
    });
  }

  // 5. Send via Resend SDK strictly to the verified authenticated user's email
  try {
    const resend = new Resend(apiKey);
    const result = await resend.emails.send({
      from: fromAddress,
      to: [verifiedEmail],
      subject,
      html,
      text: textLines.join('\n'),
    });

    if (result.error) {
      return {
        status: 502,
        body: {
          ok: false,
          configured: true,
          error: result.error.message || 'Resend rejected the email delivery request.',
        },
      };
    }

    return {
      status: 200,
      body: {
        ok: true,
        configured: true,
        sentTo: verifiedEmail,
        emailId: result.data?.id,
      },
    };
  } catch (err) {
    console.error('Resend send error:', err instanceof Error ? err.message : 'Unknown error');
    return {
      status: 502,
      body: {
        ok: false,
        configured: true,
        error: 'Unable to reach Resend right now. Please try again shortly.',
      },
    };
  }
}
