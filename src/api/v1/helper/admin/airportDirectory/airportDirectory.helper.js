import prisma from "../../../config/db.js";
import { returnFormatter } from "../../../formatters/common.formatter.js";

export const getAllAirportDirectoriesHelper = async (query = {}) => {
    const search = query.search ? String(query.search).trim() : "";

    const where = {
        isActive: true,
        status: "ACTIVE",
    };

    if (search) {
        // If the frontend sends "Airport Name (CODE)", we extract the code and name
        const exactCodeMatch = search.match(/\(([^)]+)\)$/);
        const codeQuery = exactCodeMatch ? exactCodeMatch[1].trim() : search;
        const nameQuery = exactCodeMatch ? search.replace(/\([^)]+\)$/, "").trim() : search;

        console.log("DEBUG SEARCH QUERY:", { search, exactCodeMatch, codeQuery, nameQuery });

        where.OR = [
            { name: { contains: nameQuery, mode: "insensitive" } },
            { code: { contains: codeQuery, mode: "insensitive" } },
            { code: { contains: search, mode: "insensitive" } },
            { city: { contains: nameQuery, mode: "insensitive" } },
            { state: { contains: nameQuery, mode: "insensitive" } },
            { country: { contains: nameQuery, mode: "insensitive" } },
        ];
    }

    const airports = await prisma.airport.findMany({
        where,
        include: {
            terminals: {
                where: {
                    isActive: true,
                    status: "ACTIVE",
                },
                select: {
                    id: true,
                    name: true,
                    code: true,
                    description: true,
                },
                orderBy: {
                    name: "asc",
                },
            },
        },
        orderBy: {
            name: "asc",
        },
    });

    const formattedAirports = airports.map((airport) => ({
        id: airport.id,
        name: airport.name,
        code: airport.code,
        city: airport.city,
        state: airport.state,
        country: airport.country,
        address: airport.address,
        latitude: airport.latitude ? Number(airport.latitude) : null,
        longitude: airport.longitude ? Number(airport.longitude) : null,
        terminals: airport.terminals || [],
    }));

    return returnFormatter(true, "Airports directory fetched successfully", formattedAirports);
};
