# BhashaQuest Security Architecture (OWASP Mobile & API Top 10)

This project implements defense-in-depth cybersecurity controls across the mobile client, backend API, and database layer:

## 1. Authentication & Session Security
- **Argon2id Password Hashing**: Passwords are hashed using `argon2id` (64 MB memory cost, 3 iterations) rather than weaker MD5/SHA/bcrypt defaults.
- **Strong Password Policy**: Enforced server-side via Zod (minimum 10 characters with upper, lower, digit, and symbol).
- **Short-Lived Access Tokens + Rotating Refresh Tokens**: Access JWTs expire in 15 minutes (`HS256` pinned). Refresh tokens are 48-byte cryptographically random values stored as SHA-256 hashes in PostgreSQL.
- **Refresh Token Reuse Detection**: Replaying an already-rotated refresh token automatically revokes the entire token family and logs a `REFRESH_TOKEN_REUSE_DETECTED` security audit event.
- **Brute-Force & Account Lockout**: Strict rate limiting (`10 req / 15 min` on `/api/auth/*`) plus database-backed account lockout after 5 consecutive failed logins.

## 2. API & Transport Hardening
- **Helmet Security Headers**: Strict CSP, HSTS (`max-age=31536000; includeSubDomains; preload`), `X-Content-Type-Options: nosniff`, `X-Frame-Options`, and disabled `X-Powered-By`.
- **Strict CORS Allowlist**: Configurable origin allowlist via `CORS_ORIGINS` (no wildcard `*` with credentials).
- **Injection & DoS Prevention**: All queries use parameterized Prisma ORM calls; request bodies are capped at `16kb`, validated with Zod, and protected against HTTP Parameter Pollution (`hpp`).
- **Redacted Audit Logging**: `pino` automatically redacts `authorization`, `cookie`, `password`, and `refreshToken` from logs.

## 3. Mobile & Play Store Security
- **Hardware-Backed Token Storage**: Uses `expo-secure-store` (Android Keystore / iOS Keychain) — never `AsyncStorage`.
- **Server-Authoritative Gamification**: Correct answers are never sent to the mobile client before submission; XP, hearts, and streaks are calculated strictly on the server.
- **HTTPS Enforcement**: Production builds throw an error if `EXPO_PUBLIC_API_URL` is not `https://`.
- **Minimal Android Permissions**: Unnecessary storage permissions are explicitly blocked in `mobile/app.json` for Google Play Data Safety compliance.

## 4. Pre-Play Store Production Checklist
- [ ] Generate unique 64-byte secrets for `JWT_ACCESS_SECRET` and `JWT_REFRESH_SECRET`.
- [ ] Deploy backend behind HTTPS (TLS 1.3) with managed PostgreSQL (SSL enabled).
- [ ] Run `npm run audit:security` in both `backend/` and `mobile/` before each release.
- [ ] Enable Google Play App Signing and upload the `.aab` built via `eas build --platform android --profile production`.
