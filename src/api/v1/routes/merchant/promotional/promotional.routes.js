import express from "express";
import promoCodeRoutes from "./promocode/promocode.routes.js";
import referralRoutes from "./referral/referral.routes.js";
import bannerRoutes from "./banner/banner.routes.js";
import rewardRoutes from "./reward/reward.routes.js";
import milestoneRoutes from "./milestone/milestone.routes.js";
import couponRoutes from "./coupon/coupon.routes.js";

const router = express.Router();

router.use("/promocode", promoCodeRoutes);
router.use("/referral", referralRoutes);
router.use("/banner", bannerRoutes);
router.use("/reward", rewardRoutes);
router.use("/milestone", milestoneRoutes);
router.use("/coupon", couponRoutes);

export default router;
