# JARVIS Personal AI Assistant

A full-stack Personal AI Assistant built with React, Tailwind CSS, Node.js, Express, MongoDB Atlas (Mongoose), Google Gemini API function calling, Web Speech API voice interaction, Document Intelligence (PDF/DOCX/TXT), and Google Workspace integration (Calendar, Gmail, Drive).

## Environment Variables

Configure these secrets on the server (in AI Studio **Settings > Secrets** or a local `.env` file based on `.env.example`):

- `MONGODB_URI` — MongoDB Atlas connection URI (M0 Free Tier compatible).
- `GEMINI_API_KEY` — Google Gemini API key (automatically injected by AI Studio).
- `JWT_SECRET` — Strong random string for signing session tokens.
- `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` — Optional for external deployments outside AI Studio's managed Google Workspace sign-in.

## Scripts

- `npm run dev` — Starts the full-stack Express + Vite development server on port `3000`.
- `npm run build` — Builds the production frontend bundle and PWA service worker into `dist/`.
- `npm run start` — Starts the Express server in production mode.
- `npm run lint` — Runs TypeScript type checking (`tsc --noEmit`).
