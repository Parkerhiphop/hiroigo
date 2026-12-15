# Production operations

One-off jobs the owner runs against production from their own terminal. Deployment, secrets, and cloud setup are in [cloudflare.md](cloudflare.md).

## Import Anki decks

After the deploy succeeds, run the import from the repo root. In the Cloudflare dashboard, open **R2 Object Storage**, choose **Manage** next to **API Tokens**, and create a token with **Object Read & Write** scoped to `hiroigo-audio`. Use its **Access Key ID** and **Secret Access Key** below. [Cloudflare R2 token setup](https://developers.cloudflare.com/r2/api/tokens/)

Replace the placeholders in your terminal and supply the email of your existing production account. The importer reads production credentials from the process environment. Keep them out of repo files.

```bash
export HIROIGO_PROD_SUPABASE_URL='https://<production-supabase-host>'
export HIROIGO_PROD_SUPABASE_SERVICE_ROLE_KEY='<production-service-role-key>'
export HIROIGO_R2_ACCOUNT_ID='<cloudflare-account-id>'
export HIROIGO_R2_ACCESS_KEY_ID='<r2-access-key-id>'
export HIROIGO_R2_SECRET_ACCESS_KEY='<r2-secret-access-key>'
corepack pnpm@10.33.4 run anki:import -- --production --email '<email>' anki/*.apkg
```

Review the target hostname, account email, and per-deck counts. Type `import` and press Enter to start writing. Add `--dry-run` to view the plan only. If interrupted, rerun the same command with the same packages to resume. Afterward, spot-check 20 cards in the deployed app.

## Import the JMdict dictionary

With local Supabase running and the R1.5 migrations applied, run `pnpm dict:import` from the repo root. The script downloads the pinned English release to `.cache/jmdict/` and verifies its SHA-256. It upserts by JMdict sequence number, so interrupted imports can be rerun. A completed import with the same version and checksum is skipped.

After deploying R1.5, set `HIROIGO_PROD_SUPABASE_URL` and `HIROIGO_PROD_SUPABASE_SERVICE_ROLE_KEY` in your terminal as for the Anki import. Run `pnpm dict:import -- --production`, review the host, version, entry count and database size, then type `import` to proceed. Allow roughly 100 MB for the entries and indexes.
