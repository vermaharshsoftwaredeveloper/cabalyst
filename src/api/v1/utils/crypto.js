import crypto from 'crypto';

const ALGORITHM = 'aes-256-gcm';
const IV_LENGTH = 12; // GCM standard IV length is 12 bytes

// Derives a 32-byte key from the environment variable (fallback to default for local development)
const getEncryptionKey = () => {
    const secret = process.env.PAYMENT_ENCRYPTION_KEY || 'rideswift_saas_default_payment_encryption_key_32bytes';
    return crypto.createHash('sha256').update(secret).digest();
};

/**
 * Encrypts plain text string using aes-256-gcm
 * @param {string} text - Plain text to encrypt
 * @returns {string} Encrypted text in format iv:authTag:encryptedText
 */
export const encrypt = (text) => {
    if (!text) return '';
    try {
        const iv = crypto.randomBytes(IV_LENGTH);
        const key = getEncryptionKey();
        const cipher = crypto.createCipheriv(ALGORITHM, key, iv);
        
        let encrypted = cipher.update(text, 'utf8', 'hex');
        encrypted += cipher.final('hex');
        
        const authTag = cipher.getAuthTag().toString('hex');
        
        return `${iv.toString('hex')}:${authTag}:${encrypted}`;
    } catch (error) {
        console.error('Encryption failed:', error);
        throw new Error('Encryption failed: ' + error.message);
    }
};

/**
 * Decrypts cipher text in format iv:authTag:encryptedText
 * @param {string} encryptedText - Encrypted cipher text
 * @returns {string} Decrypted plain text
 */
export const decrypt = (encryptedText) => {
    if (!encryptedText) return '';
    try {
        const parts = encryptedText.split(':');
        if (parts.length !== 3) {
            throw new Error('Invalid encrypted text format. Expected iv:authTag:encryptedText');
        }
        
        const [ivHex, authTagHex, encrypted] = parts;
        const iv = Buffer.from(ivHex, 'hex');
        const authTag = Buffer.from(authTagHex, 'hex');
        const key = getEncryptionKey();
        
        const decipher = crypto.createDecipheriv(ALGORITHM, key, iv);
        decipher.setAuthTag(authTag);
        
        let decrypted = decipher.update(encrypted, 'hex', 'utf8');
        decrypted += decipher.final('utf8');
        
        return decrypted;
    } catch (error) {
        console.error('Decryption failed:', error);
        throw new Error('Decryption failed: ' + error.message);
    }
};
