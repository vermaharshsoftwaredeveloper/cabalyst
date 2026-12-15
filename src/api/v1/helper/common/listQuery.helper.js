import { normalizeEndOfDay, normalizeStartOfDay } from '../../utils/dateRange.util.js';

export const parseListQuery = (query = {}, { defaultLimit = 20, maxLimit = 100 } = {}) => {
    const page = Math.max(Number.parseInt(query.page, 10) || 1, 1);
    const limit = Math.min(Math.max(Number.parseInt(query.limit, 10) || defaultLimit, 1), maxLimit);
    const search = String(query.search || '').trim();
    const fromDate = normalizeStartOfDay(query.fromDate);
    const toDate = normalizeEndOfDay(query.toDate);

    return {
        page,
        limit,
        search,
        skip: (page - 1) * limit,
        fromDate,
        toDate,
    };
};

export const buildPagination = ({ page, limit, total }) => ({
    page,
    limit,
    total,
    totalPages: Math.max(Math.ceil(total / limit), 1),
});
