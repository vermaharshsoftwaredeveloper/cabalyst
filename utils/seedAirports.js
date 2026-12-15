import fs from 'fs';
import path from 'path';
import readline from 'readline';
import { fileURLToPath } from 'url';
import prisma from '../src/api/v1/config/db.js';
import crypto from 'crypto';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function seedAirports() {
    console.log("✈️ Starting Airport seeding process...");
    const csvFilePath = path.join(__dirname, 'airports.csv');
    
    if (!fs.existsSync(csvFilePath)) {
        console.error("❌ airports.csv not found in utils folder!");
        process.exit(1);
    }

    const fileStream = fs.createReadStream(csvFilePath);
    const rl = readline.createInterface({
        input: fileStream,
        crlfDelay: Infinity
    });

    let isHeader = true;
    let headers = [];
    let count = 0;

    for await (const line of rl) {
        // Basic CSV parse handling quotes
        const row = line.match(/(?:\"([^\"]*)\"|([^,]+|))/g).map(val => val.replace(/^"|"$/g, '').trim());

        if (isHeader) {
            headers = row;
            isHeader = false;
            continue;
        }

        const data = {};
        headers.forEach((header, index) => {
            data[header] = row[index];
        });

        // Filter: We only want Indian airports that are Medium or Large, AND they must have an IATA code (like DEL, BOM)
        if (data['iso_country'] === 'IN' && 
           (data['type'] === 'large_airport' || data['type'] === 'medium_airport') && 
           data['iata_code']) {
            
            const iataCode = data['iata_code'];
            const name = data['name'];
            const city = data['municipality'];
            // iso_region is usually something like "IN-DL", so we can split it to get state code if needed
            const stateCode = data['iso_region'] ? data['iso_region'].replace('IN-', '') : 'Unknown';
            const latitude = parseFloat(data['latitude_deg']);
            const longitude = parseFloat(data['longitude_deg']);

            // 1. Upsert the Airport (so we can re-run this without crashing)
            const airport = await prisma.airport.upsert({
                where: { code: iataCode },
                update: {
                    name,
                    city,
                    state: stateCode,
                    latitude,
                    longitude
                },
                create: {
                    id: crypto.randomUUID(),
                    name,
                    code: iataCode,
                    city,
                    state: stateCode,
                    country: "India",
                    latitude,
                    longitude,
                    isActive: true,
                    status: "ACTIVE"
                }
            });

            // 2. Create some default Terminals if they don't exist
            // Since the CSV doesn't specify terminals, we provide a generic T1 & T2 for realism
            const defaultTerminals = ["Terminal 1", "Terminal 2"];
            
            for (const tName of defaultTerminals) {
                const existingTerminal = await prisma.airportTerminal.findUnique({
                    where: {
                        airportId_name: {
                            airportId: airport.id,
                            name: tName
                        }
                    }
                });

                if (!existingTerminal) {
                    await prisma.airportTerminal.create({
                        data: {
                            id: crypto.randomUUID(),
                            airportId: airport.id,
                            name: tName,
                            code: tName === "Terminal 1" ? "T1" : "T2",
                            isActive: true,
                            status: "ACTIVE"
                        }
                    });
                }
            }

            console.log(`✅ Seeded: ${name} (${iataCode}) in ${city}`);
            count++;
        }
    }

    console.log(`🎉 Successfully seeded ${count} major Indian airports with terminals!`);
    await prisma.$disconnect();
}

seedAirports();
