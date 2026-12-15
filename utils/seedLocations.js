import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import prisma from '../src/api/v1/config/db.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Map of standard Indian State codes to Full Names
const stateCodeMap = {
    "AN": "Andaman and Nicobar Islands",
    "AP": "Andhra Pradesh",
    "AR": "Arunachal Pradesh",
    "AS": "Assam",
    "BR": "Bihar",
    "CH": "Chandigarh",
    "CG": "Chhattisgarh",
    "DN": "Dadra and Nagar Haveli and Daman and Diu",
    "DD": "Daman and Diu",
    "DL": "Delhi",
    "GA": "Goa",
    "GJ": "Gujarat",
    "HR": "Haryana",
    "HP": "Himachal Pradesh",
    "JK": "Jammu and Kashmir",
    "JH": "Jharkhand",
    "KA": "Karnataka",
    "KL": "Kerala",
    "LA": "Ladakh",
    "LD": "Lakshadweep",
    "MP": "Madhya Pradesh",
    "MH": "Maharashtra",
    "MN": "Manipur",
    "ML": "Meghalaya",
    "MZ": "Mizoram",
    "NL": "Nagaland",
    "OR": "Odisha",
    "PY": "Puducherry",
    "PB": "Punjab",
    "RJ": "Rajasthan",
    "SK": "Sikkim",
    "TN": "Tamil Nadu",
    "TS": "Telangana",
    "TR": "Tripura",
    "UP": "Uttar Pradesh",
    "UK": "Uttarakhand",
    "WB": "West Bengal"
};

async function seedLocations() {
    console.log("Starting location seed process...");

    try {
        // 1. Check or Create Country (India)
        console.log("1. Checking/Creating Country: India...");
        let country = await prisma.countryDirectory.findUnique({
            where: { code: 'IN' }
        });

        if (!country) {
            country = await prisma.countryDirectory.create({
                data: {
                    name: 'India',
                    code: 'IN',
                    language: 'en',
                    currencyCode: 'INR',
                    currencySymbol: '₹',
                    countryCodeNumber: '+91',
                    isActive: true
                }
            });
            console.log(`✅ Created Country: India (ID: ${country.countryId})`);
        } else {
            console.log(`ℹ️ Country India already exists (ID: ${country.countryId})`);
        }

        // 2. Read indiaData.json
        const dataPath = path.join(__dirname, 'indiaData.json');
        console.log(`2. Reading data file from ${dataPath}...`);
        
        if (!fs.existsSync(dataPath)) {
            console.error("❌ indiaData.json not found in utils folder!");
            process.exit(1);
        }

        const rawData = fs.readFileSync(dataPath, 'utf8');
        const indiaData = JSON.parse(rawData);

        console.log(`Found ${Object.keys(indiaData).length} states in data file.`);

        // 3. Process States & Cities
        for (const [stateCode, cities] of Object.entries(indiaData)) {
            if (!cities || cities.length === 0) continue; // Skip empty states like 'AN'

            const stateName = stateCodeMap[stateCode] || stateCode;
            
            // Check or Create State
            let state = await prisma.state.findUnique({
                where: { name: stateName }
            });

            if (!state) {
                // If finding by name fails, try by code (to prevent duplicates if name changed)
                const existingByCode = await prisma.state.findFirst({
                    where: { code: stateCode }
                });

                if (existingByCode) {
                    state = existingByCode;
                } else {
                    state = await prisma.state.create({
                        data: {
                            id: crypto.randomUUID(), 
                            name: stateName,
                            code: stateCode,
                            countryId: country.countryId
                        }
                    });
                    console.log(`  ✅ Created State: ${stateName} (${stateCode})`);
                }
            }

            // Create Cities for this State
            let createdCityCount = 0;
            for (const cityObj of cities) {
                const { name, latitude, longitude } = cityObj;

                if (!name) continue;

                // Check if city already exists in this state to avoid unique constraint errors
                const existingCity = await prisma.city.findFirst({
                    where: { 
                        name: name.trim(), 
                        stateId: state.id 
                    }
                });

                if (!existingCity) {
                    await prisma.city.create({
                        data: {
                            id: crypto.randomUUID(),
                            name: name.trim(),
                            latitude: latitude ? Number(latitude) : null,
                            longitude: longitude ? Number(longitude) : null,
                            stateId: state.id,
                            isActive: true
                        }
                    });
                    createdCityCount++;
                }
            }
            if (createdCityCount > 0) {
                 console.log(`    🏙️ Inserted ${createdCityCount} new cities for ${stateName}`);
            }
        }

        console.log("🎉 Seeding completed successfully!");

    } catch (error) {
        console.error("❌ Error during seeding:", error);
    } finally {
        await prisma.$disconnect();
    }
}

seedLocations();
