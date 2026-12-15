
import { createClient } from 'redis';

const redisUrl = process.env.REDIS_URL;

const redisClient = redisUrl
  ? createClient({ url: redisUrl })
  : createClient({
      socket: {
        reconnectStrategy: false,
      },
      disableOfflineQueue: true,
    });

// events
redisClient.on('error', (err) => {
  console.error('❌ Redis Client Error:', err);
});

redisClient.on('connect', () => {
  console.log(`✅ Redis Connected: ${redisUrl}`);
});

// connect
if (redisUrl) {
  redisClient.connect().catch(console.error);
} else {
  console.warn('REDIS_URL not configured. Redis-backed worker lease is disabled; using local fallback.');
}

export default redisClient;
