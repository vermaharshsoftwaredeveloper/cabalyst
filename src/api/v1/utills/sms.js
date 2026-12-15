import axios from 'axios';
import prisma from '../config/db.js';
import { consumeSmsTokens, hasEnoughSmsTokens } from '../services/tokenTracking.service.js';

/**
 * Helper function to fetch MSG91 credentials from AdminSetting or environment variables.
 */
export const getMsg91Credentials = async () => {
    let adminSetting = null;
    try {
        adminSetting = await prisma.adminSetting.findFirst({
            select: {
                msg91AuthKey: true,
                msg91SenderId: true,
                msg91OtpTemplateId: true,
                msg91BookingTemplateId: true,
            },
        });
    } catch (_) {
        adminSetting = await prisma.adminSetting.findFirst({
            select: {
                msg91AuthKey: true,
                msg91SenderId: true,
            },
        }).catch(() => null);
    }

    return {
        authKey: adminSetting?.msg91AuthKey || process.env.MSG91_AUTH_KEY || null,
        senderId: adminSetting?.msg91SenderId || process.env.MSG91_SENDER_ID || "NISVCE",
        otpTemplateId: adminSetting?.msg91OtpTemplateId || process.env.MSG91_OTP_TEMPLATE_ID || "6aca06c093e7a5986008b912",
        bookingTemplateId: adminSetting?.msg91BookingTemplateId || process.env.MSG91_BOOKING_TEMPLATE_ID || null,
    };
};

/**
 * Sends an OTP to the given mobile number via MSG91.
 * @param {string} mobileNumber - The mobile number (including country code without +, e.g., 919876543210)
 * @param {string} templateId - Optional MSG91 OTP template ID (defaults to configured otpTemplateId)
 * @param {string} merchantId - Optional merchant ID to track token consumption
 * @returns {Promise<object>} - MSG91 API response
 */
export const sendOtpSms = async (mobileNumber, templateId = null, merchantId = null) => {
    try {
        console.log(`[MSG91-OTP] >>> sendOtpSms called for mobile: "${mobileNumber}", merchantId: ${merchantId}`);
        if (merchantId) {
            const hasTokens = await hasEnoughSmsTokens(merchantId, 1);
            if (!hasTokens) {
                console.warn(`[MSG91-OTP] Insufficient tokens for merchant: ${merchantId}`);
                return { type: "error", message: "Insufficient SMS tokens to send OTP. Please contact support." };
            }
        }

        const credentials = await getMsg91Credentials();
        const effectiveTemplateId = templateId || credentials.otpTemplateId;
        const authKey = credentials.authKey;

        console.log(`[MSG91-OTP] Config resolved -> SenderID: "${credentials.senderId}", TemplateID: "${effectiveTemplateId}", AuthKey present: ${!!authKey}`);

        if (!authKey || !effectiveTemplateId) {
            console.error("[MSG91-OTP] ERROR: Missing MSG91 Auth Key or Template ID. Cannot send SMS.");
            return {
                type: "error",
                message: !authKey
                    ? "MSG91 Auth Key is missing. Please configure MSG91_AUTH_KEY in .env or Admin Settings."
                    : "MSG91 OTP Template ID is missing.",
            };
        }

        const url = `https://control.msg91.com/api/v5/otp?template_id=${effectiveTemplateId}&mobile=${mobileNumber}&authkey=${authKey}`;
        console.log(`[MSG91-OTP] Sending HTTP POST request to MSG91: https://control.msg91.com/api/v5/otp?template_id=${effectiveTemplateId}&mobile=${mobileNumber}`);

        const response = await axios.post(
            url,
            {},
            {
                headers: {
                    authkey: authKey,
                    'Content-Type': 'application/json',
                    Accept: 'application/json',
                },
            }
        );

        console.log(`[MSG91-OTP] <<< Response received from MSG91:`, JSON.stringify(response.data));

        // Async token consumption after successful API call
        if (merchantId && response?.data?.type === "success") {
            consumeSmsTokens(merchantId, 1).catch(err => console.error("Token tracking err:", err));
        }

        return response.data;
    } catch (error) {
        const errorData = error?.response?.data || error.message;
        console.error("[MSG91-OTP] !!! Error calling MSG91 OTP API:", errorData);
        return { type: "error", message: "Failed to send OTP via MSG91", error: errorData };
    }
};

/**
 * Verifies the OTP sent to the given mobile number via MSG91.
 * @param {string} mobileNumber - The mobile number
 * @param {string} otp - The OTP entered by the user
 * @returns {Promise<object>} - MSG91 API response
 */
export const verifyOtp = async (mobileNumber, otp) => {
    try {
        console.log(`[MSG91-OTP] >>> verifyOtp called for mobile: "${mobileNumber}", OTP: "${otp}"`);
        const { authKey } = await getMsg91Credentials();

        if (!authKey) {
            console.error("[MSG91-OTP] ERROR: Missing MSG91 Auth Key for verifyOtp");
            return { type: "error", message: "MSG91 Auth Key is missing." };
        }

        const url = `https://control.msg91.com/api/v5/otp/verify?otp=${otp}&mobile=${mobileNumber}&authkey=${authKey}`;
        console.log(`[MSG91-OTP] Sending GET request to verify OTP with MSG91`);

        const response = await axios.get(url, {
            headers: {
                authkey: authKey,
                'Content-Type': 'application/json',
                Accept: 'application/json',
            },
        });

        console.log(`[MSG91-OTP] <<< Verify response from MSG91:`, JSON.stringify(response.data));
        return response.data;
    } catch (error) {
        const errorData = error?.response?.data || error.message;
        console.error("[MSG91-OTP] !!! verifyOtp error from MSG91:", errorData);
        return { type: "error", message: "Failed to verify OTP", error: errorData };
    }
};

/**
 * Sends a standard notification SMS via MSG91 Flow API.
 * @param {string} mobileNumber - The mobile number
 * @param {string} templateId - The MSG91 Flow template ID
 * @param {object} variables - Variables to replace in the MSG91 template
 * @param {string} merchantId - Optional merchant ID to track token consumption
 * @returns {Promise<object>} - MSG91 API response
 */
export const sendNotificationSms = async (mobileNumber, templateId = null, variables = {}, merchantId = null) => {
    try {
        if (merchantId) {
            const hasTokens = await hasEnoughSmsTokens(merchantId, 1);
            if (!hasTokens) {
                return { type: "error", message: "Insufficient SMS tokens to send notification. Please contact support." };
            }
        }

        const credentials = await getMsg91Credentials();
        const effectiveTemplateId = templateId || credentials.bookingTemplateId;
        const authKey = credentials.authKey;

        if (!authKey || !effectiveTemplateId) {
            console.warn("MSG91 Auth Key or Template ID is missing. Mocking sendNotificationSms.");
            return { type: "success", message: "Notification SMS sent successfully (Mock)" };
        }

        const payload = {
            template_id: templateId,
            short_url: "0",
            recipients: [
                {
                    mobiles: mobileNumber,
                    ...variables
                }
            ]
        };

        const response = await axios.post("https://control.msg91.com/api/v5/flow/", payload, {
            headers: {
                "authkey": authKey,
                "Content-Type": "application/json"
            }
        });

        // Async token consumption after successful API call
        if (merchantId && response?.data?.type === "success") {
            // Usually 1 standard SMS is 1 token. Depending on variable length, it could be more. 
            // For now, assuming 1 token per recipient.
            consumeSmsTokens(merchantId, 1).catch(err => console.error("Token tracking err:", err));
        }

        return response.data;
    } catch (error) {
        console.error("sendNotificationSms error:", error?.response?.data || error.message);
        return { type: "error", message: "Failed to send notification SMS", error: error?.response?.data };
    }
};
