# Merchant Promotional Backfill

This project has moved the full promotional stack under merchant ownership.

Scope:
- `PromoCode`
- `AdminBanner`
- `AdminReferralConfig`
- `RewardSetting`
- `AdminMilestoneRule`
- `Referral`

## Why this backfill exists

The code now expects merchant-scoped promotional data. Any legacy rows that were created before the merchant split need a safe ownership assignment before production cutover.

## Safety rules

- Do not auto-assign merchant ownership for banners and milestone rules unless you are sure about the target merchant.
- Referral rows can usually be assigned from the user merchant on the referrer or referee side.
- Reward settings and referral config rows can be seeded per merchant as merchant-local defaults.

## Recommended run order

1. Deploy the code changes.
2. Run the Prisma migration that adds merchant ownership columns and constraints.
3. Run the backfill script in dry-run mode.
4. Review unresolved banners and milestone rules.
5. Apply explicit merchant mappings.
6. Re-run in execute mode.
7. Validate with Prisma and a merchant route smoke test.

## Script

Use:

```bash
node scripts/merchant-promotional-backfill.mjs --dry-run
```

### Config seeding

The script seeds merchant-local defaults for:
- `reward_settings`
- `admin_referral_configs`

If legacy values exist, they are reused as templates.

### Referral backfill

For `referrals`, the script tries:

1. `referrer.merchant_id`
2. `referee.merchant_id`
3. `--default-merchant-id`

If none of those exist, the row remains unresolved.

### Banner and milestone mapping

For banners and milestone rules, provide explicit mapping files when there are multiple merchants.

Example JSON shape:

```json
{
  "banner-id-1": "merchant-id-1",
  "banner-id-2": "merchant-id-2"
}
```

Use:

```bash
node scripts/merchant-promotional-backfill.mjs --execute --banner-map banner-map.json --milestone-map milestone-map.json --default-merchant-id <merchant-id>
```

## Suggested validation

- `yarn prisma:generate`
- `yarn prisma:validate`
- import smoke test for `src/api/v1/routes/merchant/merchant.routes.js`

## Notes

- If the project has only one merchant in the environment, unresolved banner or milestone rows can safely fall back to that merchant.
- If there are multiple merchants, prefer explicit mapping files over a blanket fallback.
