import admin from 'firebase-admin';

let activeFirebaseProjectId = null;
let initPromise = null;

/**
 * Initializes or re-initializes Firebase Admin using credentials from the database AdminSetting.
 * Database AdminSetting is the single authoritative source of truth.
 *
 * @param {{ forceReload?: boolean }} options
 * @returns {Promise<boolean>}
 */
export const ensureFirebaseInitialized = async ({ forceReload = false } = {}) => {
    if (initPromise && !forceReload) {
        return initPromise;
    }

    initPromise = (async () => {
        try {
            const { default: prisma } = await import('./db.js');
            const adminSetting = await prisma.adminSetting.findFirst();

            // 1. Primary Source of Truth: Database AdminSetting
            if (
                adminSetting?.firebaseProjectId &&
                adminSetting?.firebasePrivateKey &&
                adminSetting?.firebaseClientEmail
            ) {
                const dbProjectId = adminSetting.firebaseProjectId.trim();

                // If already initialized with this exact project and forceReload is not set, keep it
                if (admin.apps.length > 0 && !forceReload && activeFirebaseProjectId === dbProjectId) {
                    return true;
                }

                // If switching projects or forceReload, cleanly delete existing Firebase apps
                if (admin.apps.length > 0) {
                    console.log(
                        `[Firebase] Switching Firebase project from '${activeFirebaseProjectId}' to '${dbProjectId}' based on AdminSetting.`
                    );
                    await Promise.all(admin.apps.map((app) => app.delete().catch(() => {})));
                }

                const dbFirebaseAccount = {
                    type: 'service_account',
                    project_id: dbProjectId,
                    private_key_id: adminSetting.firebasePrivateKeyId || undefined,
                    private_key: adminSetting.firebasePrivateKey.replace(/\\n/g, '\n'),
                    client_email: adminSetting.firebaseClientEmail.trim(),
                    client_id: adminSetting.firebaseClientId || undefined,
                    auth_uri: adminSetting.firebaseAuthUri || 'https://accounts.google.com/o/oauth2/auth',
                    token_uri: adminSetting.firebaseTokenUri || 'https://oauth2.googleapis.com/token',
                    auth_provider_x509_cert_url:
                        adminSetting.firebaseAuthProviderCertUrl || 'https://www.googleapis.com/oauth2/v1/certs',
                    client_x509_cert_url: adminSetting.firebaseClientCertUrl || undefined,
                    universe_domain: adminSetting.firebaseUniverseDomain || 'googleapis.com',
                };

                admin.initializeApp({
                    credential: admin.credential.cert(dbFirebaseAccount),
                    storageBucket:
                        adminSetting.firebaseStorageBucket || `${dbProjectId}.firebasestorage.app`,
                });

                activeFirebaseProjectId = dbProjectId;
                console.log(
                    `[Firebase] Initialized successfully from database AdminSetting (Project: ${dbProjectId}).`
                );
                return true;
            }

            // 2. Secondary Fallback: Environment Variables (if database has no settings)
            if (
                process.env.FIREBASE_PROJECT_ID &&
                process.env.FIREBASE_PRIVATE_KEY &&
                process.env.FIREBASE_CLIENT_EMAIL
            ) {
                const envProjectId = process.env.FIREBASE_PROJECT_ID.trim();

                if (admin.apps.length > 0 && !forceReload && activeFirebaseProjectId === envProjectId) {
                    return true;
                }

                if (admin.apps.length > 0) {
                    await Promise.all(admin.apps.map((app) => app.delete().catch(() => {})));
                }

                const envAccount = {
                    type: process.env.FIREBASE_ACCOUNT_TYPE || 'service_account',
                    project_id: envProjectId,
                    private_key_id: process.env.FIREBASE_PRIVATE_KEY_ID,
                    private_key: process.env.FIREBASE_PRIVATE_KEY.replace(/\\n/g, '\n'),
                    client_email: process.env.FIREBASE_CLIENT_EMAIL.trim(),
                    client_id: process.env.FIREBASE_CLIENT_ID,
                    auth_uri: process.env.FIREBASE_AUTH_URI || 'https://accounts.google.com/o/oauth2/auth',
                    token_uri: process.env.FIREBASE_TOKEN_URI || 'https://oauth2.googleapis.com/token',
                    auth_provider_x509_cert_url:
                        process.env.FIREBASE_AUTH_PROVIDER_CERT_URL || 'https://www.googleapis.com/oauth2/v1/certs',
                    client_x509_cert_url: process.env.FIREBASE_CLIENT_CERT_URL,
                    universe_domain: process.env.FIREBASE_UNIVERSE_DOMAIN || 'googleapis.com',
                };

                admin.initializeApp({
                    credential: admin.credential.cert(envAccount),
                    storageBucket: process.env.FIREBASE_STORAGE_BUCKET || `${envProjectId}.firebasestorage.app`,
                });

                activeFirebaseProjectId = envProjectId;
                console.log(`[Firebase] Initialized from environment variables (Project: ${envProjectId}).`);
                return true;
            }

            console.warn(
                '[Firebase] No Firebase credentials found in database AdminSetting or environment variables. Push notifications are disabled.'
            );
            return false;
        } catch (error) {
            console.error('[Firebase] Failed to initialize Firebase:', error.message);
            return false;
        }
    })();

    return initPromise;
};

/**
 * Triggers re-initialization of Firebase Admin whenever settings are updated in the Admin panel.
 */
export const reinitializeFirebaseAdmin = async () => {
    return ensureFirebaseInitialized({ forceReload: true });
};

// Auto-trigger initialization on module load
ensureFirebaseInitialized().catch((err) => {
    console.warn('[Firebase] Initial startup load error:', err.message);
});

// Backward-compatible messaging enabled flag
export const firebaseMessagingEnabled = true;

export default admin;
