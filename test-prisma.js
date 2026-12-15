import prisma from './src/api/v1/config/db.js';

async function test() {
    const search = "Chhatrapati Shivaji Maharaj International Airport (BOM)";
    const exactCodeMatch = search.match(/\(([^)]+)\)$/);
    const codeQuery = exactCodeMatch ? exactCodeMatch[1].trim() : search;
    const nameQuery = exactCodeMatch ? search.replace(/\([^)]+\)$/, "").trim() : search;

    console.log("codeQuery:", codeQuery);
    console.log("nameQuery:", nameQuery);

    const where = {
        isActive: true,
        status: "ACTIVE",
        OR: [
            { name: { contains: nameQuery, mode: "insensitive" } },
            { code: { contains: codeQuery, mode: "insensitive" } }
        ]
    };

    console.log("WHERE CLAUSE:", JSON.stringify(where, null, 2));

    const result = await prisma.airport.findMany({ where });
    console.log("Found:", result.length);
    console.log(result);
}

test().catch(console.error).finally(() => process.exit(0));
