# CareerDesk

A job-search toolkit: application tracker, interview ledger, calendar, curated
job-title search, coach resource library (docs + photos), ATS resume tailoring,
and interview prep — all AI-assisted.

This is a **static site with no backend**. Each visitor supplies their own
Anthropic API key, which is stored only in their own browser (`localStorage`)
and used to call Claude directly from the browser. Nothing touches a server
of yours, and you never pay for anyone else's usage.

## Run it locally

Requires [Node.js](https://nodejs.org) 18+.

```bash
npm install
npm run dev
```

Open the URL it prints (usually `http://localhost:5173`). Click **"Add API
Key"** top-right and paste a key from
[console.anthropic.com/settings/keys](https://console.anthropic.com/settings/keys).

## Deploy it for real (your own domain)

This builds to a plain static site — any static host works. Two easy options:

### Vercel
1. Push this folder to a GitHub repo.
2. Go to [vercel.com/new](https://vercel.com/new), import the repo.
3. Framework preset: **Vite**. Leave build settings as default (`npm run
   build`, output directory `dist`).
4. Deploy. Add your custom domain under the project's **Settings → Domains**.

### Netlify
1. Push this folder to a GitHub repo (or drag-and-drop the `dist` folder
   after running `npm run build` locally, under **Sites → Add new site →
   Deploy manually**).
2. If connecting a repo: build command `npm run build`, publish directory
   `dist`.
3. Add your custom domain under **Site settings → Domain management**.

Both are free for a personal/small-scale static site like this.

## How data works

- **Everything is per-browser.** Resume, tracked applications, coach
  resources, and the API key all live in that browser's `localStorage`.
  Nothing syncs across devices or between different people — if two people
  open the site, they each get their own separate, private data.
- **Nothing is sent to us.** The API key goes straight from the visitor's
  browser to Anthropic's API (`api.anthropic.com`). There is no backend in
  this project to intercept or store it.
- Clearing browser data/cache will erase everything stored — there's no
  cloud backup. If you want that later (cross-device sync, backup, multiple
  people sharing one account), that requires adding a real backend and
  database, which is a bigger step up from this static version.

## Costs

Each AI-assisted action (auto-filling a job posting, tailoring a resume,
generating interview prep, reading a photo) is a real call to Claude, billed
to whichever API key is entered. Since each visitor uses their own key, you
won't see charges for other people's usage — but let people know before they
paste in a key that it's their own Anthropic account being billed for their
own use of the tool.

## Tech notes

- Built with React + Vite.
- `mammoth` parses `.docx` files client-side for the Coach Resources tab.
- Photos are downscaled and read via Claude's vision support before being
  stored as plain text.
- API calls use Anthropic's `anthropic-dangerous-direct-browser-access`
  header, which is what permits calling the API directly from browser
  JavaScript with a user-supplied key (the "bring your own key" pattern).
