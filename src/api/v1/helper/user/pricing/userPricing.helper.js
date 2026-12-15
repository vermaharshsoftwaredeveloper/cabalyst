import { returnFormatter } from '../../../formatters/common.formatter.js';
import { resolveApplicablePricingRule } from './userPricingResolver.helper.js';

export async function getApplicableUserPricingHelper(query = {}, merchantId = null) {
    const result = await resolveApplicablePricingRule({
        merchantId,
        countryId: query.countryId || null,
        stateId: query.stateId || null,
        cityId: query.cityId || null,
        serviceTypeId: query.serviceTypeId || null,
        vehicleCategoryId: query.vehicleCategoryId || null,
    });

    if (!result.status) {
        return result;
    }

    return returnFormatter(true, 'Applicable pricing fetched successfully', result.data);
}
