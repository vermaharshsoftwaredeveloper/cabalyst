import { PrismaClient } from '@prisma/client';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const prisma = new PrismaClient();

const defaultReferralConfigs = {
  RIDER: {
    referralType: 'RIDER',
    referrerBonusCoins: 0,
    refereeBonusCoins: 0,
    minRidesForActivation: 1,
    maxReferralsPerUser: 5,
    isEnabled: true,
  },
  DRIVER: {
    referralType: 'DRIVER',
    referrerBonusCoins: 0,
    refereeBonusCoins: 0,
    minRidesForActivation: 5,
    maxReferralsPerUser: 5,
    isEnabled: true,
  },
};

const defaultRewardSettings = {
  coinsPerRupee: 100,
  maxCoinsPerApply: 0,
  maxCoinsPerDay: null,
  maxDiscountPercentPerApply: null,
  isRedemptionEnabled: true,
};

const parseArgs = (argv) => {
  const args = {
    execute: false,
    seedConfigs: true,
    defaultMerchantId: null,
    merchantId: null,
    bannerMapPath: null,
    milestoneMapPath: null,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];

    if (token === '--execute') {
      args.execute = true;
      continue;
    }

    if (token === '--dry-run') {
      args.execute = false;
      continue;
    }

    if (token === '--skip-configs') {
      args.seedConfigs = false;
      continue;
    }

    const nextValue = argv[i + 1];
    if (!nextValue || nextValue.startsWith('--')) {
      continue;
    }

    if (token === '--default-merchant-id') {
      args.defaultMerchantId = nextValue.trim();
      i += 1;
      continue;
    }

    if (token === '--merchant-id') {
      args.merchantId = nextValue.trim();
      i += 1;
      continue;
    }

    if (token === '--banner-map') {
      args.bannerMapPath = nextValue.trim();
      i += 1;
      continue;
    }

    if (token === '--milestone-map') {
      args.milestoneMapPath = nextValue.trim();
      i += 1;
    }
  }

  return args;
};

const loadJson = async (filePath) => {
  const absolutePath = resolve(process.cwd(), filePath);
  const content = await readFile(absolutePath, 'utf8');
  return JSON.parse(content);
};

const normalizeMapping = (payload) => {
  if (Array.isArray(payload)) {
    return Object.fromEntries(
      payload
        .filter((item) => item && item.id && item.merchantId)
        .map((item) => [String(item.id), String(item.merchantId)]),
    );
  }

  if (payload && typeof payload === 'object') {
    return Object.fromEntries(
      Object.entries(payload)
        .filter(([, merchantId]) => Boolean(merchantId))
        .map(([id, merchantId]) => [String(id), String(merchantId)]),
    );
  }

  return {};
};

const toInt = (value) => Number.parseInt(String(value ?? 0), 10) || 0;

const printSection = (title) => {
  console.log(`\n== ${title} ==`);
};

const summarize = (label, stats) => {
  console.log(
    `${label}: scanned=${stats.scanned}, updated=${stats.updated}, created=${stats.created}, skipped=${stats.skipped}, unresolved=${stats.unresolved}`,
  );
};

const main = async () => {
  const args = parseArgs(process.argv.slice(2));
  const dryRun = !args.execute;

  await prisma.$connect();

  const merchantWhere = args.merchantId ? { merchantId: args.merchantId } : { isDeleted: false };
  const merchants = await prisma.merchant.findMany({
    where: merchantWhere,
    select: {
      merchantId: true,
      code: true,
      name: true,
      status: true,
    },
    orderBy: { createdAt: 'asc' },
  });

  if (!merchants.length) {
    throw new Error('No merchant found for promotional backfill.');
  }

  const defaultMerchantId = args.defaultMerchantId || merchants[0].merchantId;

  printSection(dryRun ? 'DRY RUN' : 'EXECUTE');
  console.log(`Merchants targeted: ${merchants.length}`);
  console.log(`Default merchant fallback: ${defaultMerchantId}`);

  const summary = {
    rewardSettings: { scanned: merchants.length, created: 0, updated: 0, skipped: 0, unresolved: 0 },
    referralConfigs: { scanned: merchants.length, created: 0, updated: 0, skipped: 0, unresolved: 0 },
    referrals: { scanned: 0, created: 0, updated: 0, skipped: 0, unresolved: 0 },
    banners: { scanned: 0, created: 0, updated: 0, skipped: 0, unresolved: 0 },
    milestoneRules: { scanned: 0, created: 0, updated: 0, skipped: 0, unresolved: 0 },
  };

  if (args.seedConfigs) {
    const legacyRewardSetting = await prisma.rewardSetting.findFirst({
      orderBy: { createdAt: 'asc' },
    });

    const rewardTemplate = legacyRewardSetting || defaultRewardSettings;

    for (const merchant of merchants) {
      if (dryRun) {
        summary.rewardSettings.updated += 1;
      } else {
        await prisma.rewardSetting.upsert({
          where: { merchantId: merchant.merchantId },
          update: {
            coinsPerRupee: toInt(rewardTemplate.coinsPerRupee) || defaultRewardSettings.coinsPerRupee,
            maxCoinsPerApply: toInt(rewardTemplate.maxCoinsPerApply),
            maxCoinsPerDay: rewardTemplate.maxCoinsPerDay ?? null,
            maxDiscountPercentPerApply: rewardTemplate.maxDiscountPercentPerApply ?? null,
            isRedemptionEnabled: rewardTemplate.isRedemptionEnabled ?? true,
          },
          create: {
            merchantId: merchant.merchantId,
            coinsPerRupee: toInt(rewardTemplate.coinsPerRupee) || defaultRewardSettings.coinsPerRupee,
            maxCoinsPerApply: toInt(rewardTemplate.maxCoinsPerApply),
            maxCoinsPerDay: rewardTemplate.maxCoinsPerDay ?? null,
            maxDiscountPercentPerApply: rewardTemplate.maxDiscountPercentPerApply ?? null,
            isRedemptionEnabled: rewardTemplate.isRedemptionEnabled ?? true,
          },
        });
        summary.rewardSettings.updated += 1;
      }
    }

    const legacyReferralConfigs = await prisma.adminReferralConfig.findMany({
      orderBy: [{ referralType: 'asc' }, { createdAt: 'asc' }],
    });

    const referralTemplates = legacyReferralConfigs.length
      ? legacyReferralConfigs.reduce((acc, row) => {
          acc[row.referralType] = {
            referralType: row.referralType,
            referrerBonusCoins: toInt(row.referrerBonusCoins),
            refereeBonusCoins: toInt(row.refereeBonusCoins),
            minRidesForActivation: toInt(row.minRidesForActivation) || 1,
            maxReferralsPerUser: row.maxReferralsPerUser ?? 5,
            isEnabled: row.isEnabled ?? true,
          };
          return acc;
        }, {})
      : defaultReferralConfigs;

    for (const merchant of merchants) {
      for (const referralType of ['RIDER', 'DRIVER']) {
        const template = referralTemplates[referralType] || defaultReferralConfigs[referralType];

        if (dryRun) {
          summary.referralConfigs.updated += 1;
          continue;
        }

        await prisma.adminReferralConfig.upsert({
          where: {
            merchantId_referralType: {
              merchantId: merchant.merchantId,
              referralType,
            },
          },
          update: {
            referrerBonusCoins: toInt(template.referrerBonusCoins),
            refereeBonusCoins: toInt(template.refereeBonusCoins),
            minRidesForActivation: toInt(template.minRidesForActivation) || 1,
            maxReferralsPerUser: template.maxReferralsPerUser ?? 5,
            isEnabled: template.isEnabled ?? true,
          },
          create: {
            merchantId: merchant.merchantId,
            referralType,
            referrerBonusCoins: toInt(template.referrerBonusCoins),
            refereeBonusCoins: toInt(template.refereeBonusCoins),
            minRidesForActivation: toInt(template.minRidesForActivation) || 1,
            maxReferralsPerUser: template.maxReferralsPerUser ?? 5,
            isEnabled: template.isEnabled ?? true,
          },
        });
        summary.referralConfigs.updated += 1;
      }
    }
  } else {
    summary.rewardSettings.skipped = merchants.length;
    summary.referralConfigs.skipped = merchants.length;
  }

  const unresolvedReferrals = await prisma.$queryRaw`
    SELECT COUNT(*)::int AS count
    FROM "referrals"
    WHERE "merchant_id" IS NULL
  `;
  summary.referrals.scanned = toInt(unresolvedReferrals?.[0]?.count);

  if (summary.referrals.scanned > 0) {
    if (!dryRun) {
      await prisma.$executeRaw`
        UPDATE "referrals" AS r
        SET "merchant_id" = COALESCE(
          (SELECT u1."merchant_id" FROM "user_table" AS u1 WHERE u1."uid" = r."invitor_id"),
          (SELECT u2."merchant_id" FROM "user_table" AS u2 WHERE u2."uid" = r."invitee_id"),
          ${defaultMerchantId}
        )
        WHERE r."merchant_id" IS NULL
      `;
    }

    const remainingReferrals = await prisma.$queryRaw`
      SELECT COUNT(*)::int AS count
      FROM "referrals"
      WHERE "merchant_id" IS NULL
    `;
    summary.referrals.unresolved = toInt(remainingReferrals?.[0]?.count);
    summary.referrals.updated = summary.referrals.scanned - summary.referrals.unresolved;
  }

  const bannerMap = args.bannerMapPath ? normalizeMapping(await loadJson(args.bannerMapPath)) : {};
  const milestoneMap = args.milestoneMapPath ? normalizeMapping(await loadJson(args.milestoneMapPath)) : {};

  const bannerRows = await prisma.$queryRaw`
    SELECT "id"::text AS id
    FROM "admin_banners"
    WHERE "merchant_id" IS NULL
    ORDER BY "created_at" ASC
  `;

  summary.banners.scanned = bannerRows.length;
  if (bannerRows.length > 0) {
    if (!dryRun && Object.keys(bannerMap).length > 0) {
      for (const row of bannerRows) {
        const targetMerchantId = bannerMap[row.id] || (merchants.length === 1 ? merchants[0].merchantId : null);

        if (!targetMerchantId) {
          summary.banners.unresolved += 1;
          continue;
        }

        await prisma.$executeRaw`
          UPDATE "admin_banners"
          SET "merchant_id" = ${targetMerchantId}
          WHERE "id" = ${row.id}
        `;
        summary.banners.updated += 1;
      }
    } else {
      summary.banners.unresolved = bannerRows.length;
    }
  }

  const milestoneRows = await prisma.$queryRaw`
    SELECT "id"::text AS id
    FROM "admin_milestone_rules"
    WHERE "merchant_id" IS NULL
    ORDER BY "created_at" ASC
  `;

  summary.milestoneRules.scanned = milestoneRows.length;
  if (milestoneRows.length > 0) {
    if (!dryRun && Object.keys(milestoneMap).length > 0) {
      for (const row of milestoneRows) {
        const targetMerchantId = milestoneMap[row.id] || (merchants.length === 1 ? merchants[0].merchantId : null);

        if (!targetMerchantId) {
          summary.milestoneRules.unresolved += 1;
          continue;
        }

        await prisma.$executeRaw`
          UPDATE "admin_milestone_rules"
          SET "merchant_id" = ${targetMerchantId}
          WHERE "id" = ${row.id}
        `;
        summary.milestoneRules.updated += 1;
      }
    } else {
      summary.milestoneRules.unresolved = milestoneRows.length;
    }
  }

  printSection('SUMMARY');
  summarize('reward_settings', summary.rewardSettings);
  summarize('admin_referral_configs', summary.referralConfigs);
  summarize('referrals', summary.referrals);
  summarize('admin_banners', summary.banners);
  summarize('admin_milestone_rules', summary.milestoneRules);

  if (!dryRun) {
    const hasUnresolvedBanners = summary.banners.unresolved > 0;
    const hasUnresolvedMilestones = summary.milestoneRules.unresolved > 0;
    const hasUnresolvedReferrals = summary.referrals.unresolved > 0;

    if (hasUnresolvedBanners || hasUnresolvedMilestones || hasUnresolvedReferrals) {
      throw new Error(
        'Backfill completed with unresolved promotional rows. Provide explicit mapping files and rerun.',
      );
    }
  }
};

const isDirectExecution = process.argv[1]
  && fileURLToPath(import.meta.url) === resolve(process.argv[1]);

if (isDirectExecution) {
  main()
    .catch((error) => {
      console.error('Merchant promotional backfill failed:', error);
      process.exitCode = 1;
    })
    .finally(async () => {
      await prisma.$disconnect();
    });
}

export { main };
