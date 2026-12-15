export function ruleFormatter(reqData) {
    const {
        name,
        ruleType,
        promoCodeId,
        conditions,
        actions,
        priority,
        isActive
    } = reqData.body || {};

    let data = {
        name,
        ruleType,
        promoCodeId,
        conditions,
        actions,
        priority,
        isActive
    };

    return data;
}

export function updateRuleFormatter(reqData) {
    const {
        name,
        conditions,
        actions,
        priority,
        isActive
    } = reqData.body || {};

    let data = {
        name,
        conditions,
        actions,
        priority,
        isActive
    };

    return data;
}