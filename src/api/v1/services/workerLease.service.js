import crypto from "crypto";
import redisClient from "../config/redis.js";

const DEFAULT_LEASE_TTL_SECONDS = 25;

const buildLeaseToken = () => crypto.randomUUID();

const isRedisReady = () =>
    typeof redisClient?.isReady === "boolean" ? redisClient.isReady : false;

export const acquireWorkerLease = async (
    leaseKey,
    ttlSeconds = DEFAULT_LEASE_TTL_SECONDS,
) => {
    if (!isRedisReady()) {
        return {
            status: false,
            reason: "REDIS_NOT_READY",
            leaseKey,
            token: null,
        };
    }

    const token = buildLeaseToken();
    const result = await redisClient.set(leaseKey, token, {
        NX: true,
        EX: ttlSeconds,
    });

    return {
        status: result === "OK",
        reason: result === "OK" ? "ACQUIRED" : "LOCKED",
        leaseKey,
        token: result === "OK" ? token : null,
        ttlSeconds,
    };
};

export const renewWorkerLease = async (
    leaseKey,
    token,
    ttlSeconds = DEFAULT_LEASE_TTL_SECONDS,
) => {
    if (!isRedisReady() || !token) return false;

    const currentToken = await redisClient.get(leaseKey);
    if (currentToken !== token) {
        return false;
    }

    const renewed = await redisClient.expire(leaseKey, ttlSeconds);
    return Boolean(renewed);
};

export const releaseWorkerLease = async (leaseKey, token) => {
    if (!isRedisReady() || !token) return false;

    const currentToken = await redisClient.get(leaseKey);
    if (currentToken !== token) {
        return false;
    }

    await redisClient.del(leaseKey);
    return true;
};

export default {
    acquireWorkerLease,
    renewWorkerLease,
    releaseWorkerLease,
};
