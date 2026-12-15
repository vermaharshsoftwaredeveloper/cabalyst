import prisma from '../config/db.js';

export const getZonesByCity = async (cityId, query = {}) => {
    const page = Math.max(Number(query.page || 1), 1);
    const limit = Math.max(Number(query.limit || 10), 1);
    const skip = (page - 1) * limit;
    const search = query.search ? String(query.search).trim() : '';

    let countResult;
    let zones;

    if (search) {
        countResult = await prisma.$queryRaw`
            SELECT COUNT(*)::int as count
            FROM "ServiceZone"
            WHERE "cityId" = ${cityId} AND name ILIKE ${`%${search}%`};
        `;
        zones = await prisma.$queryRaw`
            SELECT id, name, "basePrice", "surgeMultiplier", "isActive", "createdAt",
                   ST_AsGeoJSON(boundary)::json as geojson
            FROM "ServiceZone"
            WHERE "cityId" = ${cityId} AND name ILIKE ${`%${search}%`}
            ORDER BY "createdAt" DESC
            LIMIT ${limit} OFFSET ${skip};
        `;
    } else {
        countResult = await prisma.$queryRaw`
            SELECT COUNT(*)::int as count
            FROM "ServiceZone"
            WHERE "cityId" = ${cityId};
        `;
        zones = await prisma.$queryRaw`
            SELECT id, name, "basePrice", "surgeMultiplier", "isActive", "createdAt",
                   ST_AsGeoJSON(boundary)::json as geojson
            FROM "ServiceZone"
            WHERE "cityId" = ${cityId}
            ORDER BY "createdAt" DESC
            LIMIT ${limit} OFFSET ${skip};
        `;
    }

    const total = countResult[0]?.count || 0;

    return {
        items: zones,
        pagination: {
            page,
            limit,
            total,
            totalPages: Math.ceil(total / limit) || 1,
        },
    };
};

// 2. Create Zone (With Spatial Math)
export const createZone = async (zoneDTO) => {
    const { name, basePrice = 0, surgeMultiplier = 1.0, coordinates, cityId } = zoneDTO;

    if (!coordinates || coordinates.length < 3) {
        const err = new Error('A polygon boundary requires at least 3 coordinates.');
        err.status = 400;
        throw err;
    }

    const pts = [...coordinates];
    const first = pts[0];
    const last = pts[pts.length - 1];

    // Automatically close the loop if the first and last points are not identical
    if (first.lat !== last.lat || first.lng !== last.lng) {
        pts.push(first);
    }

    // PostGIS requires a closed polygon to have at least 4 coordinates (3 distinct + 1 closed)
    if (pts.length < 4) {
        const err = new Error(
            'Polygon must contain at least 4 coordinates (including closing coordinate).',
        );
        err.status = 400;
        throw err;
    }

    // Convert the validated array into a PostGIS string
    const polygonString = `POLYGON((` + pts.map((pt) => `${pt.lng} ${pt.lat}`).join(', ') + `))`;

    // Calculate Area securely using parameterized queryRaw
    const areaMath = await prisma.$queryRaw`
        SELECT (ST_Area(ST_GeomFromText(${polygonString}, 4326)::geography) / 1000000) as sq_km;
    `;
    const areaSqKm = areaMath[0].sq_km;

    // Insert into DB securely using parameterized $queryRaw
    const result = await prisma.$queryRaw`
        INSERT INTO "ServiceZone" (id, name, "basePrice", "surgeMultiplier", boundary, "cityId", "createdAt", "updatedAt")
        VALUES (
            gen_random_uuid(), 
            ${name}, 
            ${basePrice}, 
            ${surgeMultiplier}, 
            ST_SetSRID(ST_GeomFromText(${polygonString}), 4326), 
            ${cityId}, 
            NOW(), NOW()
        ) RETURNING id, name;
    `;

    return { areaSqKm: parseFloat(Number(areaSqKm).toFixed(2)), zone: result[0] };
};

// 3. Delete Zone
export const deleteZone = async (cityId, zoneId) => {
    const deleted = await prisma.$executeRaw`
        DELETE FROM "ServiceZone" 
        WHERE id = ${zoneId} AND "cityId" = ${cityId};
    `;

    if (deleted === 0) {
        const error = new Error('Zone not found or unauthorized.');
        error.status = 404;
        throw error;
    }
    return true;
};
