import admin, { firebaseMessagingEnabled, ensureFirebaseInitialized } from '../config/firebase.js';
import prisma from '../config/db.js';
import { Role } from '@prisma/client';

// -------------------- SAVE NOTIFICATION TO HISTORY --------------------
export const saveNotificationToHistory = async (userId, userRole, title, body, data = {}) => {
  try {
    let effectiveRole = userRole;

    // If role is missing or not a known Role enum, resolve from User table
    if (!effectiveRole || !Object.values(Role).includes(effectiveRole)) {
      const user = await prisma.user.findUnique({
        where: { uid: userId },
        select: { userRole: true },
      });
      effectiveRole = user?.userRole || Role.PASSENGER;
    }

    const saved = await prisma.notificationHistory.create({
      data: {
        userId,
        userRole: effectiveRole,
        title: title || 'Notification',
        body: body || '',
        data: data || {},
        isRead: false,
      },
    });

    console.log(`[NotificationHistory] Saved notification for ${effectiveRole} ${userId}`);
    return saved;
  } catch (dbError) {
    console.error(
      `[NotificationHistory] FAILED to save notification for ${userId}:`,
      dbError
    );
    return null;
  }
};

// -------------------- SEND PUSH NOTIFICATION --------------------
/**
 * Sends a push notification via Firebase FCM to any user role (DRIVER, PASSENGER, MERCHANT_*, ADMIN_*).
 * Supports both standard signature (userId, userRole, title, body, data)
 * and polymorphic signature (userId, title, body, data).
 */
export const sendPushNotification = async (
  userId,
  userRole,
  title,
  body,
  data = {},
  options = {}
) => {
  let targetUserId = userId;
  let targetRole = userRole;
  let targetTitle = title;
  let targetBody = body;
  let targetData = data || {};

  // Support polymorphic call: sendPushNotification(userId, title, body, data)
  if (
    typeof targetRole === 'string' &&
    !Object.values(Role).includes(targetRole) &&
    typeof targetTitle === 'string'
  ) {
    targetData = targetBody || {};
    targetBody = targetTitle;
    targetTitle = targetRole;
    targetRole = null;
  }

  // Resolve user role if not provided or invalid
  if (!targetRole || !Object.values(Role).includes(targetRole)) {
    try {
      const userRec = await prisma.user.findUnique({
        where: { uid: targetUserId },
        select: { userRole: true },
      });
      targetRole = userRec?.userRole || Role.PASSENGER;
    } catch {
      targetRole = Role.PASSENGER;
    }
  }

  const isCallEvent = targetData?.type === 'INCOMING_CALL' || targetData?.type === 'CALL_CANCELLED';

  try {
    if (isCallEvent) {
      console.log(`\n📞 [PushNotification:Call:Init] ==========================================`);
      console.log(`📞 [PushNotification:Call:Init] Target: ${targetRole} (${targetUserId}) | Event: ${targetData?.type} | Title: "${targetTitle}"`);
      console.log(`📞 [PushNotification:Call:InputData] Data Payload:`, JSON.stringify(targetData, null, 2));
    } else {
      console.log(
        `[PushNotification] Attempting to send notification to ${targetRole} ${targetUserId}`
      );
    }

    // Respect user's pushNotifications preference: block Firebase FCM delivery but still save in DB history
    if (targetUserId) {
      const userSetting = await prisma.userSetting.findUnique({
        where: { userId: targetUserId },
        select: { pushNotifications: true },
      });

      if (userSetting && userSetting.pushNotifications === false) {
        console.log(
          `[PushNotification] pushNotifications is OFF for ${targetRole} ${targetUserId}. Skipping FCM push and saving to DB history only.`
        );
        await saveNotificationToHistory(targetUserId, targetRole, targetTitle, targetBody, targetData);
        return { sent: false, reason: 'PUSH_NOTIFICATIONS_DISABLED' };
      }
    }

    // Ensure Firebase is initialized from database AdminSetting
    const isFirebaseReady = typeof ensureFirebaseInitialized === 'function'
      ? await ensureFirebaseInitialized()
      : admin.apps.length > 0;

    if (!isFirebaseReady && !firebaseMessagingEnabled) {
      if (isCallEvent) {
        console.error(`📞 [PushNotification:Call:FirebaseDisabled] ❌ Firebase Messaging is disabled or uninitialized! Cannot send ${targetData?.type} to ${targetUserId}`);
      } else {
        console.warn(
          `[PushNotification] Firebase messaging disabled. Saving notification history only for ${targetRole} ${targetUserId}.`
        );
      }
      await saveNotificationToHistory(targetUserId, targetRole, targetTitle, targetBody, targetData);
      return { sent: false, reason: 'FIREBASE_DISABLED' };
    }

    // ── Multi-Layer FCM Token Resolution ──────────────────────────────
    let userToken = null;

    // Layer 1: Role-specific profile table
    if (targetRole === Role.DRIVER) {
      const driver = await prisma.driverProfile.findUnique({
        where: { driverId: targetUserId },
        select: { fcmToken: true },
      });
      userToken = driver?.fcmToken;
      if (isCallEvent && userToken) {
        console.log(`📞 [PushNotification:Call:TokenSource] Found in driverProfile for driverId=${targetUserId}`);
      }
    } else if (targetRole === Role.PASSENGER) {
      const passenger = await prisma.passengerProfile.findUnique({
        where: { passengerId: targetUserId },
        select: { fcmToken: true },
      });
      userToken = passenger?.fcmToken;
      if (isCallEvent && userToken) {
        console.log(`📞 [PushNotification:Call:TokenSource] Found in passengerProfile for passengerId=${targetUserId}`);
      }
    }

    // Layer 2: User table deviceToken (for MERCHANT_*, ADMIN_*, or fallback)
    if (!userToken) {
      const user = await prisma.user.findUnique({
        where: { uid: targetUserId },
        select: { deviceToken: true },
      });
      userToken = user?.deviceToken;
      if (isCallEvent && userToken) {
        console.log(`📞 [PushNotification:Call:TokenSource] Found in user.deviceToken for uid=${targetUserId}`);
      }
    }

    // Layer 3: Active UserSession fcmToken
    if (!userToken) {
      const activeSession = await prisma.userSession.findFirst({
        where: {
          userId: targetUserId,
          status: 'ACTIVE',
          fcmToken: { not: null },
        },
        orderBy: { updatedAt: 'desc' },
        select: { fcmToken: true },
      });
      userToken = activeSession?.fcmToken;
      if (isCallEvent && userToken) {
        console.log(`📞 [PushNotification:Call:TokenSource] Found in active userSession for userId=${targetUserId}`);
      }
    }

    // If still no token found
    if (!userToken) {
      if (isCallEvent) {
        console.error(`📞 [PushNotification:Call:NoToken] ❌ NO FCM TOKEN in DB for ${targetRole} (${targetUserId})!`);
        console.error(`📞 [PushNotification:Call:NoToken] 💡 Checked: ${targetRole === Role.DRIVER ? 'driverProfile' : 'passengerProfile'}, user.deviceToken, and active userSession. The device cannot receive incoming call notifications until logged in with a valid FCM token!`);
        console.log(`📞 [PushNotification:Call:End] ==========================================\n`);
      } else {
        console.warn(
          `[PushNotification] No FCM token found for ${targetRole} ${targetUserId}. Saving in-app notification only.`
        );
      }
      await saveNotificationToHistory(targetUserId, targetRole, targetTitle, targetBody, targetData);
      return { sent: false, reason: 'NO_FCM_TOKEN' };
    }

    if (isCallEvent) {
      console.log(`📞 [PushNotification:Call:Token] ✅ FCM Token resolved: ${userToken.substring(0, 24)}... (Length: ${userToken.length})`);
    }

    // Sanitize data payload (Firebase data values MUST be strings)
    const sanitizedData = {};
    if (targetData && typeof targetData === 'object') {
      for (const [key, value] of Object.entries(targetData)) {
        if (value !== null && value !== undefined) {
          sanitizedData[key] = typeof value === 'object' ? JSON.stringify(value) : String(value);
        }
      }
    }
    if (!sanitizedData.click_action) {
      sanitizedData.click_action = 'FLUTTER_NOTIFICATION_CLICK';
    }

    // Check if this is a high-priority data-only message (e.g. VoIP / WebRTC calls)
    const isDataOnly = Boolean(options?.isDataOnly) || Boolean(targetData?.isDataOnly) || isCallEvent;

    // Build platform-specific configs
    let message;
    if (isDataOnly) {
      // Data-only message for Android / iOS background execution (no notification tray intercept)
      const callTtlSeconds = targetData?.type === 'INCOMING_CALL' ? 35 : 0;
      message = {
        data: sanitizedData,
        token: userToken,
        android: {
          priority: 'high',
          ttl: callTtlSeconds * 1000,
        },
        apns: {
          headers: {
            'apns-priority': '10',
            'apns-push-type': 'background',
            'apns-expiration': String(Math.floor(Date.now() / 1000) + callTtlSeconds),
          },
          payload: {
            aps: {
              'content-available': 1,
            },
          },
        },
      };
    } else {
      // Standard UI notification with notification tray banner & sound
      message = {
        notification: {
          title: String(targetTitle || 'Notification'),
          body: String(targetBody || ''),
        },
        data: sanitizedData,
        token: userToken,
        apns: {
          payload: {
            aps: {
              sound: 'default',
              badge: 1,
            },
          },
        },
        android: {
          priority: 'high',
          notification: {
            sound: 'default',
            channelId: 'rideswift_channel',
          },
        },
      };
    }

    if (isCallEvent) {
      console.log(`📞 [PushNotification:Call:SendingPayload] Dispatching FCM message:`, JSON.stringify(message, null, 2));
    }

    // Send via Firebase Admin
    const response = await admin.messaging().send(message);

    if (isCallEvent) {
      console.log(`📞 [PushNotification:Call:Success] ✅ Firebase accepted message for ${targetUserId}! MessageId:`, response);
      console.log(`📞 [PushNotification:Call:End] ==========================================\n`);
    } else {
      console.log(
        `[PushNotification] Successfully sent message to ${targetUserId}:`,
        response
      );
    }

    await saveNotificationToHistory(targetUserId, targetRole, targetTitle, targetBody, targetData);
    return { sent: true, messageId: response };
  } catch (error) {
    if (isCallEvent) {
      console.error(`📞 [PushNotification:Call:Error] ❌ Firebase dispatch error for ${targetUserId}:`, error.message, error.code || '');
      console.log(`📞 [PushNotification:Call:End] ==========================================\n`);
    } else {
      console.error(
        `[PushNotification] Error sending notification to ${targetUserId}:`,
        error.message
      );
    }

    await saveNotificationToHistory(targetUserId, targetRole, targetTitle, targetBody, targetData);

    // Cleanup dead or invalidated registration tokens
    if (
      error.code === 'messaging/registration-token-not-registered' ||
      error.code === 'messaging/invalid-registration-token'
    ) {
      console.warn(
        `[PushNotification] Invalid or expired token for ${targetRole} ${targetUserId}. Removing token from records...`
      );

      try {
        await Promise.allSettled([
          prisma.user.updateMany({
            where: { uid: targetUserId },
            data: { deviceToken: null },
          }),
          prisma.driverProfile.updateMany({
            where: { driverId: targetUserId },
            data: { fcmToken: null },
          }),
          prisma.passengerProfile.updateMany({
            where: { passengerId: targetUserId },
            data: { fcmToken: null },
          }),
          prisma.userSession.updateMany({
            where: { userId: targetUserId },
            data: { fcmToken: null },
          }),
        ]);
      } catch (dbError) {
        console.error(
          `[PushNotification] FAILED to nullify token for ${targetUserId}:`,
          dbError
        );
      }
    }

    return { sent: false, error: error.message };
  }
};

export default {
  sendPushNotification,
  saveNotificationToHistory,
};
