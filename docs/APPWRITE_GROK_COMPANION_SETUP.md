# Appwrite SuperTech AI Companion — Grok setup

The Appwrite edition's **My AI Companion** uses xAI's Grok Responses API through the authenticated independent Cloudflare Worker. The browser never receives the xAI key.

## Worker configuration

1. Open the Cloudflare Worker **supertechai-independent-api**.
2. Open **Settings → Variables and Secrets**.
3. Add the secret `XAI_API_KEY` using an API key created in the xAI developer console.
4. Confirm the non-secret Worker variable `PERSONAL_AI_MODEL` is set to `grok-4.7` (the repository Wrangler config supplies this default).
5. Deploy the Worker source from `workers/independent-api`.
6. Sign in to the Appwrite edition at `https://main.supertechai.pages.dev/`, open My AI Companion, and confirm its service status reports ready before sending a test prompt.

Do not add `XAI_API_KEY` to Pages build variables, frontend `VITE_*` variables, source files, Wrangler `[vars]`, or chat messages. Keep the secret only in the Worker secret store.

## API contract

- Status probe: `GET https://api.x.ai/v1/models/{PERSONAL_AI_MODEL}`
- Generation: `POST https://api.x.ai/v1/responses`
- Authentication: `Authorization: Bearer $XAI_API_KEY`
- Conversation storage: `store: false`; the app sends a bounded session history from the active UI only.
- Membership: every request requires a verified Appwrite JWT and approved membership.
- Context: goal, selected markets, current signal snapshot and the latest bounded chat turns are sanitized and limited in the Worker.

## Verification checklist

- [ ] Worker secret exists; never print or expose its value.
- [ ] Authenticated status route returns `configured: true`, `provider: "xAI / Grok"`, and `providerStatus: "ready"`.
- [ ] A member can submit a prompt and receives non-empty `output_text` from Grok.
- [ ] Unauthenticated and unapproved accounts are rejected.
- [ ] Invalid key, missing model access, rate limits and provider outages return safe, actionable errors.
- [ ] Browser bundles and network requests contain no xAI key.
- [ ] News Intelligence and Academy retain their separate provider configuration; this change switches **My AI Companion only**.

The ChatGPT subscription does not include xAI API usage. xAI API billing and limits are managed separately in the xAI developer account.
