# Appwrite live broker account connection setup

This guide applies only to the Appwrite deployment:

- Appwrite web app: `https://main.supertechai.pages.dev/`
- Independent API Worker: `https://supertechai-independent-api.mikedavid45.workers.dev`
- Appwrite project: `6b06de46003dde834eb6`
- Appwrite database: `6b06e4d900325c304d98`

Do not use the Bolt/Supabase deployment or its credentials for these steps.

## Providers currently supported by the Appwrite Worker

| Provider | Member connection method | Live-account verification | Order execution |
|---|---|---|---|
| cTrader | Official OAuth consent; discover and select broker account | Yes; account is labelled live/demo and authorized against cTrader | Disabled |
| Deriv | OAuth 2.0 + PKCE; discover and select Deriv account | Yes; account is labelled live/demo | Disabled |
| Binance Spot | Member enters a dedicated API key and secret into the authenticated app form | Yes; validates against Binance production account endpoint and checks trading permission / withdrawals disabled | Disabled |
| Binance USDⓈ-M Futures | Separate member API key and secret | Yes; validates against Binance production Futures account endpoint and checks trading permission / withdrawals disabled | Disabled |
| MT5 | Not implemented in the Appwrite Worker | No | Disabled |
| OKX Futures | Member enters API key, secret and passphrase in the authenticated app form | Yes; verifies the production account configuration and requires read-only permission (no trade/withdraw) | Disabled |

A successful connection confirms authorization/account access. It does not mean that SuperTech AI can place orders. The Worker currently returns `executionEnabled: false`.

## 1. Provision private Appwrite tables

Run these two idempotent scripts from the repository root using a temporary Appwrite schema-management key in your local shell. Never paste an API key into ChatGPT or commit it.

```bash
APPWRITE_API_KEY="YOUR_TEMPORARY_SCHEMA_KEY" node scripts/provision-appwrite-broker-tables.mjs
APPWRITE_API_KEY="YOUR_TEMPORARY_SCHEMA_KEY" node scripts/provision-deriv-oauth-tables.mjs
```

The scripts create only the required tables, verify row security is enabled and table-level client permissions are empty, add missing columns/indexes, and stop on column-type mismatches. They do not delete tables or rows.

After provisioning, revoke the temporary schema key if it is no longer needed. The Worker must use a separate least-privilege runtime key.

## 2. Cloudflare Worker variables

Set the following non-secret variables on the production Worker `supertechai-independent-api`:

```text
CTRADER_OAUTH_STATES_TABLE_ID=ctrader_oauth_states
CTRADER_GRANTS_TABLE_ID=ctrader_account_grants
CTRADER_REDIRECT_URI=https://supertechai-independent-api.mikedavid45.workers.dev/api/brokers/ctrader/callback
BINANCE_SPOT_CREDENTIALS_TABLE_ID=binance_spot_credentials
BINANCE_FUTURES_CREDENTIALS_TABLE_ID=binance_futures_credentials
OKX_CREDENTIALS_TABLE_ID=okx_futures_credentials
DERIV_OAUTH_STATES_TABLE_ID=deriv_oauth_states
DERIV_GRANTS_TABLE_ID=deriv_account_grants
OKX_CREDENTIALS_TABLE_ID=okx_futures_credentials
```

Register the exact cTrader callback URL with the cTrader Open API application. Set its client ID as the non-secret Worker variable `CTRADER_CLIENT_ID`.

The Deriv client ID and callback URL are already present in the Worker configuration. Register this exact callback URL in the Deriv developer application:

```text
https://supertechai-independent-api.mikedavid45.workers.dev/api/brokers/deriv/callback
```

## 3. Cloudflare Worker secrets

Configure these as Worker secrets, not plain variables:

- `APPWRITE_API_KEY`: least-privilege Appwrite server key with row read/write/delete access to the member profile and broker tables needed by this Worker.
- `BROKER_TOKEN_ENCRYPTION_KEY`: base64 encoding of exactly 32 cryptographically random bytes. Keep the same key while any broker credentials encrypted with it remain in the database; rotating it without a migration makes existing grants unreadable.
- `CTRADER_CLIENT_SECRET`: secret for the registered cTrader Open API application.

Do not send these values in chat, put them in Vite/frontend variables, or add them to source control.

## 4. Member connection test procedure

Use a member account that is approved in the Appwrite app. Open **Connections** in the Appwrite app. The page first reads the authenticated Worker's `/api/brokers/capabilities` response; a provider's connect button stays disabled unless the Worker confirms that provider is configured.

### cTrader
1. Select **Connect cTrader** and complete the official cTrader consent page.
2. Return to SuperTech AI and select **Find my accounts**.
3. Confirm that the intended account is labelled **Live account**, not Demo.
4. Select it with **Use this account**.
5. Refresh and confirm the selected account remains visible.

### Deriv
1. Select **Connect Deriv** and complete Deriv OAuth consent.
2. Choose the intended account from the returned account list.
3. Confirm the account is labelled **LIVE**.
4. Confirm the selected account ID remains visible after refreshing the page.

Deriv OAuth access tokens expire; reconnect when the app reports that reauthorization is required.

### Binance Spot and Futures
1. Create separate dedicated API keys for Spot and Futures where both are needed.
2. Enable only the permissions needed for the corresponding account verification/trading workflow.
3. Keep withdrawals disabled. Use IP restrictions where supported and whitelist the Worker egress address if the exchange requires it.
4. Enter each key only in its matching connection form inside the authenticated Appwrite app. Never send keys to ChatGPT or support chat.
5. The Worker validates the key against Binance's production account endpoint. The app should show the last four key characters and verification time.
6. Confirm the provider reports a successful connection. Revoke the key at Binance as well as disconnecting it in SuperTech AI when testing is complete.

### OKX Futures (read-only verification only)
1. In OKX API Management, create a dedicated API key with **Read-only** permission only. Do not enable Trade or Withdraw.
2. Set IP restrictions where possible. Do not reuse a key with broader permissions.
3. Enter the API key, secret and passphrase only in the authenticated Appwrite app's OKX card. They are encrypted before storage; the UI clears the fields after a successful connection.
4. The Worker signs production `GET /api/v5/account/config` and `GET /api/v5/account/balance` requests and rejects any key that has Trade or Withdraw permission. It does not display or persist the returned balance.
5. Confirm the masked key suffix, account UID, account level and verification timestamp. Disconnect locally and revoke the API key in OKX when finished.

## 5. Test boundaries

- These tests perform OAuth/account/API permission checks only.
- No test order, market order, pending order, position close, or balance transfer is submitted.
- Do not enable withdrawals on exchange keys.
- Do not treat a successful connection as approval to enable automated trading.
- MT5 remains unavailable. OKX connection is read-only and cannot submit orders; use only keys with Read-only permission.
- A provider reporting unavailable means its required table IDs or secrets are not configured; do not bypass the capability gate.
