# Auth

拾い語 has no passwords. Sign-in is a passkey, Google, or an email magic link. Supabase Auth is the session authority. The Next.js proxy (`src/proxy.ts`) refreshes the session and sends anonymous requests to `/sign-in`.

On Next.js 16 the file is `proxy.ts` and the export is `proxy`. That is the renamed middleware. The proxy runtime is Node.js, which is what `@supabase/ssr` needs.

## Magic link

`signInWithOtp` sends the user to `/auth/callback`, which calls `exchangeCodeForSession` and then stamps `profiles.last_active_at`. Locally the message sits in the Supabase mail UI at `http://127.0.0.1:54324`.

`additional_redirect_urls` in `supabase/config.toml` must include the callback. The callback only accepts a relative `next` path.

After the link is sent, the original tab polls `getSession()` and also listens for the Supabase client's cross-tab `SIGNED_IN` event. Cookies are shared, so a link opened in another tab of the same browser makes this tab navigate home. A different browser or device does not share that cookie or that event; the sign-in copy says to refresh this tab. The server still decides access with `getClaims()` in the proxy.

## Google

The button calls `signInWithOAuth({ provider: "google" })` and returns through the same callback. The provider is disabled in local config until `SUPABASE_AUTH_EXTERNAL_GOOGLE_CLIENT_ID` and `SUPABASE_AUTH_EXTERNAL_GOOGLE_SECRET` exist. The client secret stays in GoTrue's env, not in the Next.js bundle.

Local Google sign-in needs `skip_nonce_check = true`. That is already set on the disabled block.

## Passkeys

Verified against the Supabase passkey guide and `@supabase/supabase-js` 2.118 (November 2026):

- GoTrue stores the credential. The app does not keep a WebAuthn table.
- The browser APIs are `auth.signInWithPasskey()`, `auth.registerPasskey()`, and `auth.passkey.list/update/delete`.
- Registration requires a confirmed, non-anonymous session. Sign-in uses a discoverable credential, so the form does not ask for an email first.
- From supabase-js 2.105 through 2.117 the client had to opt in with `auth.experimental.passkey: true`. In 2.118 that flag is deprecated and ignored; passkeys are on in the client. The flag is still passed so an older pin keeps working. The server flag is the one that matters: `[auth.passkey] enabled = true`, plus `[auth.webauthn]`.
- A passkey is bound to the relying party id. Changing `rp_id` invalidates every existing passkey. Local config uses `localhost` and origin `http://localhost:3847` only. `127.0.0.1` is a different host and will not satisfy that RP id.
- HTTPS is required except for `localhost`, `127.0.0.1`, and `[::1]`. Production must set the RP id to the bare registrable domain (no scheme, port, or path) and list at most five origins. Each origin's host must be that domain or a subdomain.
- On the cloud project, turn the same switch on under Authentication → Passkeys and set the RP id before anyone enrolls. Preview URLs on `*.vercel.app` are a different site from the production domain; do not point the production RP id at them.

`last_active_at` is updated after a successful passkey sign-in via the `recordSignIn` server action. Ordinary navigation does not touch it. The settings screen and the passkey list format that timestamp, and a passkey's `created_at`, with `APP_TIME_ZONE` in `src/lib/time.ts` (`Asia/Tokyo`).

## Profiles

`public.profiles.id` is `auth.users.id`. A security-definer trigger inserts the row on signup, and the same trigger inserts a default deck (`預設牌組`) for cards. RLS allows `select` and a column-limited `update` only when `id = auth.uid()`. There is no insert or delete policy for `authenticated`. Later tables that a user owns use a `user_id` column and the same `auth.uid()` check. Storage objects, when they exist, live under `{user_id}/`.

`last_active_at` exists so a later job can delete accounts with no sign-in for six months. S0 only records the timestamp.
