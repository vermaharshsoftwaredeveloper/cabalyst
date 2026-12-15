import { PrismaClient } from "@prisma/client";
import { randomUUID } from "crypto";
const prisma = new PrismaClient();

const realData = {
    country: {
        countryId: "9a424555-7418-4cea-9e63-bb987be91e59",
        name: "India",
        code: "IN",
        language: "Hindi/English",
        currencyCode: "INR",
        currencySymbol: "₹",
        countryCodeNumber: "+91",
        isActive: true,
    },
    states: [
        { name: "Madhya Pradesh", code: "MP" },
        { name: "Maharashtra", code: "MH" },
        { name: "Karnataka", code: "KA" },
        { name: "Delhi", code: "DL" },
        { name: "Uttar Pradesh", code: "UP" },
        { name: "Rajasthan", code: "RJ" },
        { name: "Gujarat", code: "GJ" },
    ],
    cities: {
        "MP": [
            { name: "Indore", latitude: 22.7196, longitude: 75.8577 },
            { name: "Bhopal", latitude: 23.2599, longitude: 77.4126 },
            { name: "Jabalpur", latitude: 23.1815, longitude: 79.9864 },
            { name: "Gwalior", latitude: 26.2183, longitude: 78.1828 },
            { name: "Ujjain", latitude: 23.1760, longitude: 75.7885 },
        ],
        "MH": [
            { name: "Mumbai", latitude: 19.0760, longitude: 72.8777 },
            { name: "Pune", latitude: 18.5204, longitude: 73.8567 },
            { name: "Nagpur", latitude: 21.1458, longitude: 79.0882 },
        ],
        "KA": [
            { name: "Bengaluru", latitude: 12.9716, longitude: 77.5946 },
            { name: "Mysuru", latitude: 12.2958, longitude: 76.6394 },
        ],
        "DL": [
            { name: "New Delhi", latitude: 28.6139, longitude: 77.2090 },
        ],
        "UP": [
            { name: "Lucknow", latitude: 26.8467, longitude: 80.9462 },
            { name: "Noida", latitude: 28.5355, longitude: 77.3910 },
            { name: "Kanpur", latitude: 26.4499, longitude: 80.3319 },
        ]
    },
    serviceTypes: [
        { name: "Local Ride", code: "LOCAL" },
        { name: "Rental Cab", code: "RENTAL" },
        { name: "Outstation Ride", code: "OUTSTATION" },
        { name: "Airport Transfer", code: "AIRPORT" },
        { name: "Parcel Delivery", code: "PARCEL" },
    ]
};

async function main() {
    console.log("Starting directory seeding...");

    // 1. Seed Country (India)
    let country = await prisma.countryDirectory.findFirst({
        where: { code: realData.country.code }
    });

    if (!country) {
        country = await prisma.countryDirectory.create({
            data: realData.country
        });
        console.log(`Created Country: ${country.name}`);
    } else {
        console.log(`Country already exists: ${country.name}`);
    }

    const countryId = country.countryId || '9a424555-7418-4cea-9e63-bb987be91e59';

    // 2. Seed States
    const stateCodeMap = new Map();
    for (const stateData of realData.states) {
        let state = await prisma.state.findFirst({
            where: {
                countryId: countryId,
                code: stateData.code
            }
        });

        if (!state) {
            state = await prisma.state.create({
                data: {
                    id: randomUUID(),
                    name: stateData.name,
                    code: stateData.code,
                    countryId: countryId
                }
            });
            console.log(`Created State: ${state.name} (${state.code})`);
        } else {
            console.log(`State already exists: ${state.name} (${state.code})`);
        }

        stateCodeMap.set(stateData.code, state.id);
    }

    // 3. Seed Cities
    for (const [stateCode, cities] of Object.entries(realData.cities)) {
        const stateId = stateCodeMap.get(stateCode);
        if (!stateId) {
            console.warn(`No state found in map for code: ${stateCode}`);
            continue;
        }

        for (const cityData of cities) {
            let city = await prisma.city.findFirst({
                where: {
                    stateId: stateId,
                    name: { equals: cityData.name, mode: "insensitive" }
                }
            });

            if (!city) {
                city = await prisma.city.create({
                    data: {
                        id: randomUUID(),
                        name: cityData.name,
                        latitude: cityData.latitude,
                        longitude: cityData.longitude,
                        stateId: stateId,
                        isActive: true
                    }
                });
                console.log(`Created City: ${city.name} under state ${stateCode}`);
            } else {
                console.log(`City already exists: ${city.name} under state ${stateCode}`);
            }
        }
    }

    // 4. Seed Service Types
    console.log("Seeding service types...");
    for (const serviceData of realData.serviceTypes) {
        let serviceType = await prisma.serviceTypeMaster.findFirst({
            where: { code: serviceData.code }
        });

        if (!serviceType) {
            serviceType = await prisma.serviceTypeMaster.create({
                data: {
                    id: randomUUID(),
                    name: serviceData.name,
                    code: serviceData.code,
                    isActive: true
                }
            });
            console.log(`Created Service Type: ${serviceType.name} (${serviceType.code})`);
        } else {
            console.log(`Service Type already exists: ${serviceType.name} (${serviceType.code})`);
        }
    }

    console.log("Directory & Service Type seeding completed successfully!");
}

main()
    .catch((e) => {
        console.error("Seeding failed:", e);
        process.exit(1);
    })
    .finally(async () => {
        await prisma.$disconnect();
    });
