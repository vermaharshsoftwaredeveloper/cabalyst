import jwt from 'jsonwebtoken';
import bcrypt from 'bcrypt';
import prisma from '../../../config/db.js';
import { returnFormatter } from '../../../formatters/common.formatter.js';
import { sendOtpEmail } from '../../../utills/mail.js';
import { isActiveAccount } from '../../rbac/rbac.helper.js';

export const forgotPasswordCore = async (email, allowedRoles = [], portalName = 'User') => {
    try {
        if (!email) {
            return returnFormatter(false, 'Email is required.', null);
        }

        const user = await prisma.user.findFirst({
            where: {
                email: String(email).trim().toLowerCase(),
                isDeleted: false,
            },
            include: {
                employeeProfile: true,
                merchant: true,
                merchantEmployeeProfile: true,
                passengerProfile: true,
                driverProfile: true,
            },
        });

        if (!user || !user.userRole) {
            return returnFormatter(false, 'Email is not registered.', null);
        }

        const role = String(user.userRole).toUpperCase();
        const isRoleAllowed = allowedRoles.map(r => String(r).toUpperCase()).includes(role);

        if (!isRoleAllowed) {
            return returnFormatter(false, `Email is not registered as an authorized ${portalName} account.`, null);
        }

        if (!isActiveAccount(user)) {
            return returnFormatter(false, 'Account is inactive or blocked.', null);
        }

        // Generate 6-digit OTP
        const otp = Math.floor(100000 + Math.random() * 900000).toString();

        // Encode OTP + email into a short-lived session token (10 min)
        const sessionToken = jwt.sign(
            { otp, email: user.email, purpose: 'otp-session' },
            process.env.JWT_SECRET,
            { expiresIn: '10m' },
        );

        // Send OTP email
        await sendOtpEmail(user.email, otp);

        return returnFormatter(true, 'OTP sent to your registered email address.', {
            sessionToken,
        });
    } catch (error) {
        console.error(`forgotPasswordCore error for ${portalName}:`, error);
        return returnFormatter(false, 'Failed to process forgot password request.', error.message);
    }
};

export const verifyOtpCore = async (sessionToken, otp) => {
    try {
        if (!sessionToken || !otp) {
            return returnFormatter(false, 'Session token and OTP are required.', null);
        }

        let decoded;
        try {
            decoded = jwt.verify(sessionToken, process.env.JWT_SECRET);
        } catch (error) {
            return returnFormatter(false, 'Session expired or invalid. Please request a new OTP.', null);
        }

        if (!decoded || decoded.purpose !== 'otp-session') {
            return returnFormatter(false, 'Invalid session token.', null);
        }

        if (String(decoded.otp) !== String(otp)) {
            return returnFormatter(false, 'Incorrect OTP. Please try again.', null);
        }

        const user = await prisma.user.findFirst({
            where: {
                email: decoded.email,
                isDeleted: false,
            },
        });

        if (!user) {
            return returnFormatter(false, 'User not found.', null);
        }

        // Issue a short-lived reset token (5 min)
        const resetToken = jwt.sign(
            { id: user.uid, email: user.email, purpose: 'password-reset' },
            process.env.JWT_SECRET,
            { expiresIn: '5m' },
        );

        return returnFormatter(true, 'OTP verified successfully.', {
            resetToken,
        });
    } catch (error) {
        console.error('verifyOtpCore error:', error);
        return returnFormatter(false, 'Failed to verify OTP.', error.message);
    }
};

export const resetPasswordCore = async (token, newPassword, auditCallback = async () => {}) => {
    try {
        if (!token || !newPassword) {
            return returnFormatter(false, 'Token and new password are required.', null);
        }

        if (String(newPassword).length < 6) {
            return returnFormatter(false, 'New password must be at least 6 characters long.', null);
        }

        let decoded;
        try {
            decoded = jwt.verify(token, process.env.JWT_SECRET);
        } catch (error) {
            return returnFormatter(false, 'Reset token expired or invalid. Please start again.', null);
        }

        if (!decoded || !decoded.id || decoded.purpose !== 'password-reset') {
            return returnFormatter(false, 'Invalid reset token.', null);
        }

        const hashedPassword = await bcrypt.hash(String(newPassword), 10);
        
        await prisma.user.update({
            where: { uid: decoded.id },
            data: { password: hashedPassword },
        });

        // Trigger dynamic audit logging
        if (typeof auditCallback === 'function') {
            await auditCallback(decoded);
        }

        return returnFormatter(true, 'Password has been reset successfully.', null);
    } catch (error) {
        console.error('resetPasswordCore error:', error);
        return returnFormatter(false, 'Failed to reset password.', error.message);
    }
};
