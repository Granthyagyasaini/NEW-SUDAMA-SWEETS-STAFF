# FaceMark Attendance — SPA

Pure client-side React + Vite SPA with face recognition (face-api.js) and Supabase backend.
No Node server required at runtime — deploy as static files (Vercel, Netlify, GitHub Pages, S3, etc.).

## Quick start

```bash
npm install
cp .env.example .env.local   # fill in your Supabase URL + anon key
npm run dev
```

Open http://localhost:5173.

## Build

```bash
npm run build
```

Output goes to `dist/` — upload anywhere static.

## Deploy to Vercel

1. Push this repo to GitHub.
2. Import into Vercel (framework auto-detected as **Vite**).
3. Add env vars in Vercel project settings:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_PUBLISHABLE_KEY`
4. Deploy. `vercel.json` already handles SPA rewrites and asset caching.

## Notes

- Camera access requires HTTPS (Vercel provides this by default) — works on Chrome desktop and Android.
- Face recognition models live in `public/models/` and are loaded at runtime.
- Session is persisted via Supabase auth in `localStorage`.
