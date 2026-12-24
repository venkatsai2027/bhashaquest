# BhashaQuest — Indian Language Learning App (Kannada-First)

A full-stack, security-hardened, Duolingo-style mobile app built for **VS Code** and ready for the **Google Play Store**. Ships with a complete **Kannada (ಕನ್ನಡ)** curriculum and a multi-language database schema so you can add Hindi, Tamil, Telugu, Malayalam, Marathi, and more without rewriting app code.

## Tech Stack
- **Frontend (Mobile)**: React Native + Expo + TypeScript (`expo-secure-store`, `expo-speech` for `kn-IN` pronunciation)
- **Backend (API)**: Node.js + Express + TypeScript (`helmet`, `argon2`, `zod`, `express-rate-limit`, `pino`)
- **Database**: PostgreSQL + Prisma ORM (with Docker Compose for 1-command local setup)

---

## Quick Start in VS Code

### 1. Prerequisites
- [Node.js 20+](https://nodejs.org/)
- [Docker Desktop](https://www.docker.com/products/docker-desktop/) (for local PostgreSQL)
- [VS Code](https://code.visualstudio.com/)
- **Expo Go** app on your Android phone (from Google Play Store) or Android Studio Emulator

### 2. Open in VS Code
1. Unzip `bhashaquest-kannada-app.zip`.
2. In VS Code, go to **File → Open Workspace from File...** and select `bhashaquest.code-workspace`.
3. Install the recommended extensions when VS Code prompts you.

### 3. Start PostgreSQL Database
Open a VS Code terminal in the root folder:
```bash
docker compose up -d
```

### 4. Configure & Run Backend API
```bash
cd backend
cp .env.example .env
# Generate two strong 64-byte secrets and paste them into backend/.env:
node -e "console.log(require('crypto').randomBytes(64).toString('hex'))"

npm install
npm run prisma:generate
npm run prisma:migrate -- --name init
npm run prisma:seed
npm run dev
```
The API will run at `http://localhost:4000` (check `http://localhost:4000/health`).

### 5. Configure & Run Mobile App
```bash
cd mobile
cp .env.example .env
# Edit mobile/.env:
# - Android Emulator: EXPO_PUBLIC_API_URL=http://10.0.2.2:4000/api
# - Physical Android phone (same Wi-Fi): EXPO_PUBLIC_API_URL=http://<YOUR_PC_LAN_IP>:4000/api

npm install
npm run start
```
Scan the QR code with **Expo Go** on your Android phone, or press `a` to launch in the Android Emulator.

---

## Adding More Indian Languages Later
The database and API are already multi-language ready:
1. Duplicate `backend/src/data/kannada.seed.json` to e.g. `tamil.seed.json` (`"code": "ta"`, `"ttsLocale": "ta-IN"`) or `hindi.seed.json` (`"code": "hi"`, `"ttsLocale": "hi-IN"`).
2. Run `npm run prisma:seed` inside `backend/`.
3. The new language immediately appears in `GET /api/courses/languages` and works with `PATCH /api/courses/languages/active`.

---

## Publishing to Google Play Store
1. Deploy `backend/` and PostgreSQL to an HTTPS host (e.g., Railway, Render, Fly.io, or Google Cloud Run).
2. Update `mobile/eas.json` (`production.env.EXPO_PUBLIC_API_URL`) with your HTTPS API URL.
3. Install EAS CLI and build your signed Android App Bundle (`.aab`):
```bash
npm install -g eas-cli
cd mobile
eas login
eas build --platform android --profile production
```
4. Upload the generated `.aab` file to **Google Play Console → Testing → Internal testing** (then Production) and complete the Data Safety form using `SECURITY.md`.
