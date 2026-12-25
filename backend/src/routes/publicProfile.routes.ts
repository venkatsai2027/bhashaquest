import { Router } from 'express';
import { prisma } from '../db/prisma';
import { getShinobiRank } from '../services/shinobiRank.service';

export const publicProfileRouter = Router();

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const AVATAR_LABELS: Record<string, string> = {
  flame_shinobi: '🔥 Flame Shinobi',
  shadow_blade: '🌙 Shadow Blade',
  sakura_healer: '🌸 Sakura Healer',
  lightning_rogue: '⚡ Lightning Rogue',
  mist_strategist: '🌫️ Mist Strategist',
  sage_master: '📜 Sage Master',
};

publicProfileRouter.get('/:username', async (req, res, next) => {
  try {
    const user = await prisma.user.findUnique({
      where: { username: String(req.params.username) },
      select: {
        username: true,
        displayName: true,
        bio: true,
        nativeLanguage: true,
        avatarKey: true,
        avatarUrl: true,
        favoriteSongTitle: true,
        favoriteSongArtist: true,
        favoriteSongUrl: true,
        xp: true,
        currentStreak: true,
        longestStreak: true,
        _count: { select: { lessonProgress: { where: { completed: true } } } },
      },
    });

    if (!user) {
      res.status(404).type('html').send('<h1>Shinobi profile not found</h1>');
      return;
    }

    const rank = getShinobiRank(user.xp);
    const safeName = escapeHtml(user.displayName);
    const safeHandle = escapeHtml(user.username);
    const safeBio = user.bio ? escapeHtml(user.bio) : 'Learning Indian languages on BhashaQuest!';
    const avatarLabel = AVATAR_LABELS[user.avatarKey] || '🥷 Shinobi Learner';
    const safeAvatarUrl =
      user.avatarUrl && user.avatarUrl.startsWith('https://') ? escapeHtml(user.avatarUrl) : null;
    const songHtml = user.favoriteSongTitle
      ? `<div class="song">🎵 <strong>${escapeHtml(user.favoriteSongTitle)}</strong>${
          user.favoriteSongArtist ? ` — ${escapeHtml(user.favoriteSongArtist)}` : ''
        }${
          user.favoriteSongUrl && user.favoriteSongUrl.startsWith('https://')
            ? ` · <a href="${escapeHtml(user.favoriteSongUrl)}" target="_blank" rel="noopener noreferrer">Listen ↗</a>`
            : ''
        }</div>`
      : '';

    res.setHeader(
      'Content-Security-Policy',
      "default-src 'none'; style-src 'unsafe-inline'; img-src https: data:; frame-ancestors 'none';"
    );

    const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${safeName} (@${safeHandle}) • BhashaQuest</title>
  <style>
    body { margin: 0; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background: linear-gradient(135deg, #0f172a, #1e293b); color: #f8fafc; min-height: 100vh; display: flex; align-items: center; justify-content: center; padding: 20px; }
    .card { max-width: 420px; width: 100%; background: #1e293b; border: 2px solid ${rank.colorHex}; border-radius: 24px; padding: 28px; text-align: center; box-shadow: 0 20px 50px rgba(0,0,0,0.45); }
    .avatar { width: 92px; height: 92px; border-radius: 46px; margin: 0 auto 14px; border: 3px solid ${rank.colorHex}; background: #0f172a; display: flex; align-items: center; justify-content: center; font-size: 36px; overflow: hidden; }
    .avatar img { width: 100%; height: 100%; object-fit: cover; }
    h1 { margin: 0; font-size: 24px; }
    .handle { color: #94a3b8; font-size: 14px; margin-top: 4px; }
    .rank { display: inline-block; margin-top: 14px; padding: 8px 16px; border-radius: 999px; background: ${rank.colorHex}; color: #fff; font-weight: 800; font-size: 14px; }
    .bio { margin-top: 14px; color: #cbd5e1; font-size: 14px; line-height: 1.5; }
    .song { margin-top: 14px; padding: 10px 14px; border-radius: 14px; background: rgba(255,255,255,0.06); font-size: 13px; color: #e2e8f0; }
    .song a { color: #38bdf8; text-decoration: none; font-weight: 700; }
    .stats { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; margin-top: 20px; }
    .stat { background: #0f172a; border-radius: 14px; padding: 12px 8px; }
    .stat-val { font-size: 18px; font-weight: 900; }
    .stat-lbl { font-size: 11px; color: #94a3b8; margin-top: 3px; }
    .footer { margin-top: 20px; font-size: 12px; color: #94a3b8; }
  </style>
</head>
<body>
  <div class="card">
    <div class="avatar">${safeAvatarUrl ? `<img src="${safeAvatarUrl}" alt="${safeName}" />` : rank.badge}</div>
    <h1>${safeName}</h1>
    <div class="handle">@${safeHandle} • ${avatarLabel}</div>
    <div class="rank">${rank.badge} ${escapeHtml(rank.name)}</div>
    <p class="bio">${safeBio}</p>
    ${songHtml}
    <div class="stats">
      <div class="stat"><div class="stat-val">⚡ ${user.xp}</div><div class="stat-lbl">Total XP</div></div>
      <div class="stat"><div class="stat-val">🔥 ${user.currentStreak}</div><div class="stat-lbl">Streak</div></div>
      <div class="stat"><div class="stat-val">📘 ${user._count.lessonProgress}</div><div class="stat-lbl">Lessons</div></div>
    </div>
    <div class="footer">BhashaQuest • Indian Languages Shinobi Path 🇮🇳</div>
  </div>
</body>
</html>`;

    res.type('html').send(html);
  } catch (err) {
    next(err);
  }
});
