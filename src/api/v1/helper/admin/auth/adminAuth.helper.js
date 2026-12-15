import prisma from '../../../config/db.js';
import { returnFormatter } from '../../../formatters/common.formatter.js';
import { writeAdminAuditLog } from '../audit/adminAudit.helper.js';
import {
    forgotPasswordCore,
    verifyOtpCore,
    resetPasswordCore,
} from '../../common/auth/forgotPasswordCore.helper.js';

export const forgotAdminPasswordHelper = async (payload = {}) => {
    const { email } = payload;
    const result = await forgotPasswordCore(
        email,
        ['SUPER_ADMIN', 'ADMIN', 'STAFF'],
        'admin'
    );

    if (!result.status && result.message === 'Email is not registered as an authorized admin account.') {
        return returnFormatter(false, 'Email is not registered.', null);
    }

    return result;
};

export const verifyAdminOtpHelper = async (payload = {}) => {
    const { sessionToken, otp } = payload;
    return verifyOtpCore(sessionToken, otp);
};

export const resetAdminPasswordHelper = async (payload = {}) => {
    const { token, newPassword } = payload;
    return resetPasswordCore(token, newPassword, async (decoded) => {
        await writeAdminAuditLog(prisma, {
            adminUser: decoded.id,
            module: 'RBAC',
            action: 'RESET_PASSWORD',
            entityId: decoded.id,
            description: 'Password reset successfully via OTP verification link',
            oldValue: { action: 'Trigger reset password' },
            newValue: { action: 'Password updated successfully' },
        });
    });
};
