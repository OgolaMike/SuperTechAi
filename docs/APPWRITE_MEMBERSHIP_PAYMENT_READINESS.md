# Appwrite Membership Payments — Readiness Specification

## Scope and release boundary

This document defines the next business-side implementation for the independent Appwrite edition only.

- Base application: `appwrite-membership-approval`
- This work is stacked on the referral-link foundation branch.
- Do not modify the Supabase/Bolt edition.
- Do not change login, email verification, password recovery, trading signals, broker connections, or automation.
- Follow the owner's standing instruction: merge and deploy routine completed work after all required checks pass. Stop only for unresolved security, financial-integrity, infrastructure-cost, or live-trading risks.
- Never place API keys, private keys, seed phrases, or wallet credentials in source control.

## Confirmed business rules

| Item | Rule |
| --- | --- |
| Standard membership | USDT 300; automation is not included |
| Automation membership | USDT 500; automation is included |
| Direct referral allocation | 30% |
| Infinity allocation | 20%; begins from the third direct referral; qualification uses the agreed 2-by-2 matrix |
| Unilevel allocation | 10%; five levels at 2% each |
| Just 4 You weekly bonus | 5% |
| Company allocation | 35% |
| Withdrawal transaction fee | 15% |

The allocations total 100%. Do not silently change these percentages.

The exact commissionable base, rounding policy, treatment of refunds/chargebacks, and detailed Infinity matrix qualification/placement rules must be confirmed against the existing company policy before commission calculation is enabled. Do not infer these rules from package prices.

## Existing implementation discovered

- The Appwrite company-payment-address endpoint already allows authenticated users to read the address and restricts updates to configured company administrators.
- The address is validated as a TRON address before saving.
- The finance endpoints currently read ledger and commission rows only.
- The financial ledger and commission table bindings are intentionally not configured until the private schemas are provisioned.
- The current referral activation endpoint creates a network association when a valid sponsor code is supplied. Its `status: active` represents the network row; it is not evidence of a paid package. Keep payment state separate from network attribution.
- No payment submission, on-chain verification, paid membership activation, or commission distribution should be assumed to exist.

## Required member payment journey

1. A verified, signed-in member selects either the USDT 300 Standard package or the USDT 500 Automation package.
2. The app displays the company-controlled receiving address retrieved from the secured company settings endpoint. Never hardcode a receiving address.
3. The member submits the transaction hash and confirms the selected package. The server creates a pending payment record; a submitted hash alone never activates access.
4. The member sees a clear pending-review state and can see the selected package and submission reference.
5. An authorized company administrator reviews the payment. The first release should use manual review; no unconfigured third-party verification provider should be assumed.
6. The reviewer records the decision and reason. Approval must be idempotent and must activate the correct package only after the payment is verified.
7. Only after successful payment confirmation may the commission events and financial ledger postings be created.
8. Rejected, duplicate, incomplete, or mismatched payments must not activate membership or create commissions.

## Payment verification requirements

A transaction hash is an untrusted reference until independently checked. The review process must verify:

- The transaction exists on TRON mainnet and succeeded/finalized.
- The token contract is the official USDT TRC20 contract, not a lookalike token.
- The transfer recipient exactly matches the currently configured company wallet.
- The transferred amount exactly matches the selected package amount (300 or 500 USDT), unless an explicitly approved policy handles under/over-payments.
- The transaction is not already attached to another payment record or previously credited.
- The transaction timestamp and confirmation/finality meet the company's review policy.
- The transfer is not reversed, failed, or otherwise invalid.

The server must not accept a member-entered amount, token name, recipient, or hash as proof of receipt. The reviewer should see independently obtained transaction facts before approving.

## Proposed Appwrite data model (provision and validate before binding)

Do not add these table IDs to Worker configuration until the tables and attributes have actually been created and verified in the Appwrite project.

### `membership_payment_orders`

One row per member payment attempt. Suggested attributes:

- `user_id` — Appwrite account ID
- `sponsor_user_id` — referral attribution captured at order creation, nullable only when policy permits
- `team_owner_id` — captured team owner, if assigned
- `package_code` — `standard_300` or `automation_500`
- `amount_usdt_micros` — integer, 300000000 or 500000000
- `currency` — `USDT`
- `network` — `TRON`
- `token_standard` — `TRC20`
- `receiving_address_snapshot` — the company address shown when the order was created
- `transaction_hash` — nullable until submitted; indexed and globally unique when present
- `status` — `pending_payment`, `submitted`, `under_review`, `approved`, `rejected`, or `cancelled`
- `created_at`, `submitted_at`, `reviewed_at`
- `reviewed_by` — authorized company account ID
- `review_reason` — reviewer note, with a bounded length

Use server-generated row IDs. Enforce duplicate transaction protection with a unique index where supported, and still perform a server-side duplicate check. Do not rely on client-side checks.

### `commission_events`

Immutable, idempotent commission records created only from an approved payment order. Suggested attributes:

- `source_order_id`
- `beneficiary_user_id`
- `commission_type` — direct, infinity, unilevel, or just4you
- `level` — nullable; 1–5 for unilevel
- `rate_basis_points`
- `commissionable_amount_usdt_micros`
- `amount_usdt_micros`
- `status` — pending, payable, paid, reversed
- `created_at`

A deterministic event ID derived from source order, beneficiary, commission type, and level should prevent duplicate postings. The exact event-ID strategy must be tested against Appwrite row-ID constraints.

### `financial_ledger`

Append-only financial entries with:

- `owner_user_id`
- `source_type`, `source_id`
- `direction` — credit or debit
- `amount_usdt_micros`
- `currency`
- `created_at`

Do not edit or delete historical financial entries to correct a mistake. Use compensating entries and an audit trail.

### `membership_payment_audit`

Append-only review and state-transition records with payment order ID, actor ID, action, prior state, new state, reason, timestamp, and relevant verified transaction facts. Do not store secrets.

## Authorization and state-transition rules

- Members may create and read only their own payment orders.
- Members cannot approve payments, change package price, set paid status, edit commission amounts, or modify ledger rows.
- Only the configured company administrator may review/approve/reject payment orders.
- Every transition must be validated server-side against the current state.
- An approved order cannot be approved again to create duplicate commissions.
- An order with a transaction hash already used by any other order cannot be approved.
- The company receiving wallet remains configurable only through the existing company-admin protected setting.
- Membership entitlement must be derived from a server-confirmed approved package, not from a member-editable profile field.
- $300 members must not receive automation access; $500 members may receive it only after confirmed approval.

## Implementation sequence

1. Provision the Appwrite tables and indexes from the approved schema, then verify actual attribute names, types, required flags, row permissions, and uniqueness support.
2. Add server-side payment-order create/read/submit endpoints with strict member ownership and package-price enforcement.
3. Add a company-admin review queue with an explicit review record and immutable audit events.
4. Add approval as a single idempotent server-side operation that validates the submitted payment facts, updates membership entitlement, and writes the ledger/commission events.
5. Add member UI for package selection, payment instructions, transaction submission, and review status.
6. Add company-admin UI for reviewing payments and recording decisions.
7. Add tests for ownership, unauthorized approval, duplicate hashes, wrong amount, wrong recipient, wrong token, failed transactions, repeat approvals, and $300/$500 entitlements.
8. Merge and deploy the completed implementation automatically once all required checks pass and the financial, security, and release gates are satisfied.

## Release blockers

- Appwrite payment tables and their exact schemas have not yet been provisioned/verified.
- No TRON transaction verification provider or credentials have been configured.
- The commissionable base, rounding/refund rules, and full Infinity qualification logic need to match the company's definitive written policy.
