# Interview Question Generator

A single-page React app that generates three role-specific interview questions with the Anthropic Messages API.

Live URL: [to be added after deploy]

## Setup

1. Clone the repository.
2. Install dependencies:

   ```bash
   npm install
   ```

3. Create a local environment file:

   ```bash
   cp .env.example .env
   ```

4. Add your Anthropic API key to `.env`:

   ```bash
   VITE_ANTHROPIC_API_KEY=your_key_here
   ```

5. Start the dev server:

   ```bash
   npm run dev
   ```

## Deploy To Vercel

1. Push the project to GitHub.
2. Import the GitHub repo in Vercel.
3. Add `VITE_ANTHROPIC_API_KEY` in the Vercel project environment variables.
4. Deploy with the default Vite build settings.

## Security Note

This take-home uses a `VITE_` environment variable because the app is intentionally client-only. Vite exposes `VITE_` values to browser code, so use a restricted demo key for this version. A production app should send Anthropic requests through a backend function instead.
