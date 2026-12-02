# Appwrite company-managed USDT TRC20 receiving address

The official membership-payment receiving address is owned by the Company account, not hardcoded into the frontend or deployment configuration.

## API

- `GET /api/company/payment-address`: any authenticated, email-verified member can read the current public receiving address.
- `PUT /api/company/payment-address`: only an account in `APPWRITE_ADMIN_USER_IDS` or `APPWRITE_ADMIN_EMAILS` can replace the address.
- Requests use the member's Appwrite JWT. The Appwrite server API key is used only by the Worker.
- The row ID is fixed to `company-payment-address`; permissions are set to an empty array so clients cannot write directly.
- The address is validated for TRON Base58 address shape. This is input validation, not proof of wallet ownership or proof of a payment.

## Appwrite setup\n\nProvision the private table from a trusted environment using the server API key:\n\n```sh\nAPPWRITE_API_KEY=<server-key> npm run provision:company-settings\n```\n\nThe provisioner is idempotent and creates the table and required columns only; it does not set a wallet address or modify any member records.

Create a TablesDB table in database `6b06e4d900325c304d98` and set its ID as Worker variable `COMPANY_SETTINGS_TABLE_ID`.

Create these string columns (all required except where noted):

| Column | Size | Required |
| --- | ---: | --- |
| setting_key | 80 | yes |
| receiving_address | 64 | yes |
| updated_at | 40 | yes |
| updated_by | 36 | yes |

Do not grant client read/write permissions on the table. The Worker uses the server API key and explicitly stores each row with empty row permissions. Configure the Worker variable with the table ID; do not put the API key in frontend environment variables.

## Safety boundaries

- Never store a wallet seed phrase or private key.
- Members may read the address; only company administrators may update it.
- Updating the address does not verify a TRC20 transfer, approve a membership, or post a commission.
- Payment verification must independently check the canonical USDT TRC20 contract, destination address, exact amount, successful confirmed transaction and replay prevention before any membership activation or ledger posting.
- Keep deposit and withdrawal processing disabled until that separate verification and ledger workflow is implemented and tested.
