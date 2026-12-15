import prisma from "../../../config/db.js";

/**
 * Searches the CachedLocation table for matches to save Google Places API calls.
 * @param {string} query The search string (e.g. "Mumbai")
 * @returns {Array} List of matched cached locations
 */
export const searchCachedLocations = async (query) => {
    if (!query || query.trim().length < 3) return [];

    try {
        const searchTerm = query.trim();
        
        // Search by mainText or city or formattedAddress
        const cachedResults = await prisma.cachedLocation.findMany({
            where: {
                OR: [
                    { mainText: { contains: searchTerm, mode: "insensitive" } },
                    { city: { contains: searchTerm, mode: "insensitive" } },
                    { formattedAddress: { contains: searchTerm, mode: "insensitive" } }
                ]
            },
            orderBy: {
                hitCount: 'desc' // Return the most popular searches first!
            },
            take: 5 // Limit to top 5 so we don't overwhelm the UI
        });

        return cachedResults;
    } catch (error) {
        console.error("Error searching cached locations:", error);
        return [];
    }
};

/**
 * Saves a new location to the cache from Google Details response, or retrieves it if it exists.
 * @param {Object} placeData The formatted data to save
 */
export const cacheLocationDetails = async (placeData) => {
    if (!placeData || !placeData.placeId) return null;

    try {
        // Upsert ensures we either create it, or if it exists, we increment the hitCount!
        const cached = await prisma.cachedLocation.upsert({
            where: { placeId: placeData.placeId },
            update: {
                hitCount: { increment: 1 },
                // Optionally update coordinates if Google changed them
                latitude: placeData.latitude,
                longitude: placeData.longitude
            },
            create: {
                placeId: placeData.placeId,
                provider: placeData.provider || "GOOGLE",
                mainText: placeData.mainText,
                secondaryText: placeData.secondaryText,
                formattedAddress: placeData.formattedAddress,
                latitude: placeData.latitude,
                longitude: placeData.longitude,
                city: placeData.city,
                state: placeData.state,
                country: placeData.country,
                postalCode: placeData.postalCode,
                types: placeData.types || [],
                hitCount: 1
            }
        });

        return cached;
    } catch (error) {
        console.error("Error caching location details:", error);
        return null;
    }
};
