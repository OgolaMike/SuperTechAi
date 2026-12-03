# Appwrite membership payment review

The Appwrite edition accepts membership payment references as pending orders. Company admins can review them from **Membership approvals → Membership payment review**.

## On-chain verification

The Worker verifies a submitted reference against TronGrid's confirmed TRC-20 transfer history. It requires all of the following to match the order:

- Exact transaction hash
- Confirmed transfer to the receiving-wallet address saved with the order
- Official Tether USDT TRON contract: `TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t`
- USDT token metadata with six decimals
- Exact package amount (300 or 500 USDT)

A successful verification changes the payment order to `verified`. It does **not** activate membership, grant automation, or create/release commissions. Those remain separate company approval and finance steps.

## Required Worker secret

Production TronGrid requests require an API key. Configure it as a Cloudflare Worker secret; never add it to `wrangler.toml`, source code, or a browser variable.

From an authenticated Wrangler terminal:

```sh
npx wrangler secret put TRONGRID_API_KEY --config workers/independent-api/wrangler.toml
```

Paste the key only into Wrangler's secure prompt. The payment review endpoint returns `trongrid_api_key_not_configured` until the secret is present. Keep the key restricted to the TRON mainnet project and rotate it if exposed.

The verification uses TronGrid's mainnet API at `https://api.trongrid.io`. It does not use a user-supplied token contract or wallet address.
