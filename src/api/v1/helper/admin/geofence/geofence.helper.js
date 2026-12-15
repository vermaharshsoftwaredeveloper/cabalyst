import prisma from "../../../config/db.js";
import { returnFormatter } from "../../../formatters/common.formatter.js";

export const createZoneHelper = async (body, merchantId = null) => {
    const { name, type = 'OPERATIONAL', notes, coordinates } = body;

    if (!merchantId) {
        return returnFormatter(false, 'Merchant context is required.');
    }

    if (!name || String(name).trim() === "") {
        return returnFormatter(false, 'Zone name is required.');
    }

    if (!coordinates || coordinates.length < 3) {
        return returnFormatter(false, 'A polygon boundary requires at least 3 coordinates.');
    }

    const pts = [...coordinates];
    const first = pts[0];
    const last = pts[pts.length - 1];

    if (first.lat !== last.lat || first.lng !== last.lng) {
        pts.push(first);
    }

    if (pts.length < 4) {
        return returnFormatter(false, 'Polygon must contain at least 4 coordinates (including closing coordinate).');
    }

    const polygonString = `POLYGON((` + pts.map((pt) => `${pt.lng} ${pt.lat}`).join(', ') + `))`;

    const areaResult = await prisma.$queryRaw`
      SELECT (ST_Area(ST_GeomFromText(${polygonString}, 4326)::geography) / 1000000) as sq_km;
    `;
    const areaSqKm = parseFloat(Number(areaResult[0]?.sq_km || 0).toFixed(2));

    const result = await prisma.$queryRaw`
      INSERT INTO "admin_geo_fence_zones" (id, merchant_id, name, type, notes, coordinates, boundary, "is_active", "created_at", "updated_at")
      VALUES (
        gen_random_uuid(),
        ${merchantId},
        ${name},
        ${type}::"AdminGeoFenceType",
        ${notes || null},
        ${JSON.stringify(pts)}::jsonb,
        ST_SetSRID(ST_GeomFromText(${polygonString}), 4326),
        true,
        NOW(), NOW()
      ) RETURNING id, "merchant_id" as "merchantId", name, type, "is_active" as "isActive", "created_at" as "createdAt";
    `;

    return returnFormatter(true, 'Geofence zone created successfully', {
        areaSqKm,
        zone: result[0],
    });
};

export const getZonesHelper = async (query = {}, merchantId = null) => {
    if (!merchantId) {
        return returnFormatter(false, 'Merchant context is required.');
    }

    const page = Math.max(Number(query.page || 1), 1);
    const limit = Math.max(Number(query.limit || 10), 1);
    const skip = (page - 1) * limit;
    const search = query.search ? `%${String(query.search).trim()}%` : null;

    let summaryResult;
    let zones;

    if (search) {
        summaryResult = await prisma.$queryRaw`
            SELECT 
                COUNT(*)::int as total,
                COUNT(CASE WHEN "is_active" = true THEN 1 END)::int as active,
                COUNT(CASE WHEN "is_active" = false THEN 1 END)::int as inactive
            FROM "admin_geo_fence_zones"
            WHERE "merchant_id" = ${merchantId} AND name ILIKE ${search};
        `;
        zones = await prisma.$queryRaw`
            SELECT id, "merchant_id" as "merchantId", name, type, "is_active" as "isActive", notes, coordinates, "created_at" as "createdAt",
                   ST_AsGeoJSON(boundary)::json as geojson
            FROM "admin_geo_fence_zones"
            WHERE "merchant_id" = ${merchantId} AND name ILIKE ${search}
            ORDER BY "created_at" DESC LIMIT ${limit} OFFSET ${skip};
        `;
    } else {
        summaryResult = await prisma.$queryRaw`
            SELECT 
                COUNT(*)::int as total,
                COUNT(CASE WHEN "is_active" = true THEN 1 END)::int as active,
                COUNT(CASE WHEN "is_active" = false THEN 1 END)::int as inactive
            FROM "admin_geo_fence_zones"
            WHERE "merchant_id" = ${merchantId};
        `;
        zones = await prisma.$queryRaw`
            SELECT id, "merchant_id" as "merchantId", name, type, "is_active" as "isActive", notes, coordinates, "created_at" as "createdAt",
                   ST_AsGeoJSON(boundary)::json as geojson
            FROM "admin_geo_fence_zones"
            WHERE "merchant_id" = ${merchantId}
            ORDER BY "created_at" DESC LIMIT ${limit} OFFSET ${skip};
        `;
    }

    const totalZones = summaryResult[0]?.total || 0;
    const activeZones = summaryResult[0]?.active || 0;
    const inactiveZones = summaryResult[0]?.inactive || 0;

    return returnFormatter(true, 'Geofence zones list fetched successfully', {
        summary: {
            totalZones,
            activeZones,
            inactiveZones,
        },
        records: zones,
        pagination: {
            page,
            limit,
            total: totalZones,
            totalPages: Math.ceil(totalZones / limit) || 1,
        },
    });
};

export const getZoneByIdHelper = async (id, merchantId = null) => {
    if (!id) {
        return returnFormatter(false, 'Zone ID is required.');
    }
    if (!merchantId) {
        return returnFormatter(false, 'Merchant context is required.');
    }

    const zones = await prisma.$queryRaw`
        SELECT id, "merchant_id" as "merchantId", name, type, "is_active" as "isActive", notes, coordinates, "created_at" as "createdAt",
               ST_AsGeoJSON(boundary)::json as geojson
        FROM "admin_geo_fence_zones"
        WHERE id = ${id} AND "merchant_id" = ${merchantId};
    `;

    if (!zones.length) {
        return returnFormatter(false, `Service Zone with ID ${id} not found.`);
    }

    return returnFormatter(true, 'Geofence zone details fetched successfully', zones[0]);
};

export const deleteZoneHelper = async (id, merchantId = null) => {
    if (!id) {
        return returnFormatter(false, 'Zone ID is required.');
    }
    if (!merchantId) {
        return returnFormatter(false, 'Merchant context is required.');
    }

    const deletedCount = await prisma.$executeRaw`
        DELETE FROM "admin_geo_fence_zones" WHERE id = ${id} AND "merchant_id" = ${merchantId};
    `;

    if (deletedCount === 0) {
        return returnFormatter(false, `Service Zone with ID ${id} not found.`);
    }

    return returnFormatter(true, 'Geofence zone deleted successfully', null);
};

export const checkPointInZoneHelper = async (lat, lng, merchantId = null) => {
    if (!merchantId) {
        return returnFormatter(false, 'Merchant context is required.');
    }
    if (lat === undefined || lng === undefined) {
        return returnFormatter(false, 'Latitude and Longitude are required.');
    }

    const parsedLat = parseFloat(lat);
    const parsedLng = parseFloat(lng);

    if (Number.isNaN(parsedLat) || Number.isNaN(parsedLng)) {
        return returnFormatter(false, 'Latitude and Longitude must be valid numbers.');
    }

    const zones = await prisma.$queryRaw`
        SELECT id, name, type
        FROM "admin_geo_fence_zones"
        WHERE "merchant_id" = ${merchantId} AND "is_active" = true
          AND ST_Contains(boundary, ST_SetSRID(ST_Point(${parsedLng}, ${parsedLat}), 4326));
    `;

    return returnFormatter(true, 'Point containment checked successfully', {
        isInside: zones.length > 0,
        zones,
    });
};

export const updateZoneHelper = async (id, body, merchantId = null) => {
    if (!id) {
        return returnFormatter(false, 'Zone ID is required.');
    }
    if (!merchantId) {
        return returnFormatter(false, 'Merchant context is required.');
    }

    const zoneExists = await prisma.$queryRaw`
        SELECT id FROM "admin_geo_fence_zones" WHERE id = ${id} AND "merchant_id" = ${merchantId};
    `;

    if (!zoneExists.length) {
        return returnFormatter(false, `Service Zone with ID ${id} not found.`);
    }

    const updates = [];
    const values = [];
    let areaSqKm;

    if (body.name !== undefined) {
        updates.push(`name = $${updates.length + 1}`);
        values.push(body.name);
    }

    if (body.type !== undefined) {
        updates.push(`type = $${updates.length + 1}::"AdminGeoFenceType"`);
        values.push(body.type);
    }

    if (body.isActive !== undefined) {
        updates.push(`"is_active" = $${updates.length + 1}`);
        values.push(Boolean(body.isActive));
    }

    if (body.notes !== undefined) {
        updates.push(`notes = $${updates.length + 1}`);
        values.push(body.notes || null);
    }

    if (body.coordinates !== undefined) {
        const pts = [...body.coordinates];
        if (pts.length < 3) {
            return returnFormatter(false, 'A polygon boundary requires at least 3 coordinates.');
        }
        const first = pts[0];
        const last = pts[pts.length - 1];
        if (first.lat !== last.lat || first.lng !== last.lng) {
            pts.push(first);
        }
        if (pts.length < 4) {
            return returnFormatter(false, 'Polygon must contain at least 4 coordinates (including closing coordinate).');
        }

        const polygonString = `POLYGON((` + pts.map((pt) => `${pt.lng} ${pt.lat}`).join(', ') + `))`;

        const areaResult = await prisma.$queryRawUnsafe(
            `SELECT (ST_Area(ST_GeomFromText($1, 4326)::geography) / 1000000) as sq_km`,
            polygonString
        );
        areaSqKm = parseFloat(Number(areaResult[0]?.sq_km || 0).toFixed(2));

        updates.push(`coordinates = $${updates.length + 1}::jsonb`);
        values.push(JSON.stringify(pts));

        updates.push(`boundary = ST_SetSRID(ST_GeomFromText($${updates.length + 1}), 4326)`);
        values.push(polygonString);
    }

    if (updates.length > 0) {
        const setClause = updates.join(', ') + `, "updated_at" = NOW()`;
        const sqlQuery = `UPDATE "admin_geo_fence_zones" SET ${setClause} WHERE id = $${updates.length + 1} AND "merchant_id" = $${updates.length + 2}`;
        await prisma.$executeRawUnsafe(sqlQuery, ...values, id, merchantId);
    }

    const updatedZoneResponse = await getZoneByIdHelper(id, merchantId);
    if (!updatedZoneResponse.status) {
        return updatedZoneResponse;
    }

    return returnFormatter(true, 'Geofence zone updated successfully', {
        ...(areaSqKm !== undefined ? { areaSqKm } : {}),
        zone: updatedZoneResponse.data,
    });
};
