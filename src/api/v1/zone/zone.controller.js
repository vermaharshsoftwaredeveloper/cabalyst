import * as ZoneService from './zone.service.js';
import responseHelper from '../helper/response.helper.js';
import { CreateZoneDTO } from './zone.dto.js';

export const getMyZones = async (req, res) => {
    try {
        const cityId = req.query.cityId || req.body.cityId;
        const query = {
            page: req.query.page,
            limit: req.query.limit,
            search: req.query.search,
        };

        const result = await ZoneService.getZonesByCity(cityId, query);
        return responseHelper.success(res, 'Zones fetched successfully', result);
    } catch (error) {
        console.error('❌ Fetch Zones Error:', error);
        return responseHelper.unknownError(res, error);
    }
};

export const createZone = async (req, res) => {
    try {
        const zoneDTO = new CreateZoneDTO({ ...req.body, query: req.query });

        const result = await ZoneService.createZone(zoneDTO);

        return responseHelper.created(res, 'Zone created successfully.', result);
    } catch (error) {
        console.error('❌ Create Zone Error:', error.message);
        return responseHelper.unknownError(res, error);
    }
};

export const deleteZone = async (req, res) => {
    try {
        const cityId = req.query.cityId || req.body.cityId;

        await ZoneService.deleteZone(cityId, req.params.zoneId);
        return responseHelper.success(res, 'Zone deleted successfully.', {});
    } catch (error) {
        return responseHelper.unknownError(res, error);
    }
};
