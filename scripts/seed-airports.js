import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

const airportsData = [
    {
        name: "Indira Gandhi International Airport",
        code: "DEL",
        city: "New Delhi",
        state: "Delhi",
        country: "India",
        address: "New Delhi, Delhi 110037",
        latitude: 28.5562,
        longitude: 77.1000,
        terminals: [
            { name: "Terminal 1", code: "T1", description: "Domestic Terminal" },
            { name: "Terminal 2", code: "T2", description: "Domestic Terminal" },
            { name: "Terminal 3", code: "T3", description: "International & Domestic Terminal" }
        ]
    },
    {
        name: "Chhatrapati Shivaji Maharaj International Airport",
        code: "BOM",
        city: "Mumbai",
        state: "Maharashtra",
        country: "India",
        address: "Sahar Rd, Andheri East, Mumbai, Maharashtra 400099",
        latitude: 19.0896,
        longitude: 72.8656,
        terminals: [
            { name: "Terminal 1", code: "T1", description: "Domestic Terminal (Santacruz)" },
            { name: "Terminal 2", code: "T2", description: "International & Domestic Terminal (Sahar)" }
        ]
    },
    {
        name: "Kempegowda International Airport",
        code: "BLR",
        city: "Bengaluru",
        state: "Karnataka",
        country: "India",
        address: "Devanahalli, Bengaluru, Karnataka 560300",
        latitude: 13.1986,
        longitude: 77.7066,
        terminals: [
            { name: "Terminal 1", code: "T1", description: "Domestic & International Terminal" },
            { name: "Terminal 2", code: "T2", description: "New Garden Terminal" }
        ]
    },
    {
        name: "Rajiv Gandhi International Airport",
        code: "HYD",
        city: "Hyderabad",
        state: "Telangana",
        country: "India",
        address: "Shamshabad, Hyderabad, Telangana 500409",
        latitude: 17.2403,
        longitude: 78.4294,
        terminals: [
            { name: "Main Terminal", code: "T1", description: "Integrated Terminal" }
        ]
    },
    {
        name: "Chennai International Airport",
        code: "MAA",
        city: "Chennai",
        state: "Tamil Nadu",
        country: "India",
        address: "Grand Southern Trunk Rd, Meenambakkam, Chennai, Tamil Nadu 600027",
        latitude: 12.9941,
        longitude: 80.1709,
        terminals: [
            { name: "Terminal 1", code: "T1", description: "Kamraj Domestic Terminal" },
            { name: "Terminal 2", code: "T2", description: "Anna International Terminal" },
            { name: "Terminal 4", code: "T4", description: "New Domestic Terminal" }
        ]
    },
    {
        name: "Netaji Subhash Chandra Bose International Airport",
        code: "CCU",
        city: "Kolkata",
        state: "West Bengal",
        country: "India",
        address: "Dum Dum, Kolkata, West Bengal 700052",
        latitude: 22.6547,
        longitude: 88.4467,
        terminals: [
            { name: "Integrated Terminal", code: "T1", description: "Integrated Domestic & International" }
        ]
    },
    {
        name: "Sardar Vallabhbhai Patel International Airport",
        code: "AMD",
        city: "Ahmedabad",
        state: "Gujarat",
        country: "India",
        address: "Hansol, Ahmedabad, Gujarat 380003",
        latitude: 23.0772,
        longitude: 72.6347,
        terminals: [
            { name: "Terminal 1", code: "T1", description: "Domestic Terminal" },
            { name: "Terminal 2", code: "T2", description: "International Terminal" }
        ]
    },
    {
        name: "Pune Airport",
        code: "PNQ",
        city: "Pune",
        state: "Maharashtra",
        country: "India",
        address: "Lohegaon, Pune, Maharashtra 411032",
        latitude: 18.5822,
        longitude: 73.9197,
        terminals: [
            { name: "Terminal 1", code: "T1", description: "Old Passenger Terminal" },
            { name: "Terminal 2", code: "T2", description: "New Integrated Terminal" }
        ]
    },
    {
        name: "Dabolim Airport",
        code: "GOI",
        city: "Dabolim",
        state: "Goa",
        country: "India",
        address: "Dabolim, Goa 403801",
        latitude: 15.3800,
        longitude: 73.8300,
        terminals: [
            { name: "Integrated Terminal", code: "T1", description: "Integrated Domestic & International Terminal" }
        ]
    },
    {
        name: "Manohar International Airport",
        code: "GOX",
        city: "Mopa",
        state: "Goa",
        country: "India",
        address: "Mopa, Pernem Taluka, North Goa, Goa 403512",
        latitude: 15.7289,
        longitude: 73.8642,
        terminals: [
            { name: "Passenger Terminal 1", code: "T1", description: "Passenger Terminal" }
        ]
    },
    {
        name: "Cochin International Airport",
        code: "COK",
        city: "Kochi",
        state: "Kerala",
        country: "India",
        address: "Airport Rd, Nedumbassery, Kochi, Kerala 683111",
        latitude: 10.1520,
        longitude: 76.4019,
        terminals: [
            { name: "Terminal 1", code: "T1", description: "Domestic Terminal" },
            { name: "Terminal 2", code: "T2", description: "Executive Terminal" },
            { name: "Terminal 3", code: "T3", description: "International Terminal" }
        ]
    },
    {
        name: "Lokpriya Gopinath Bordoloi International Airport",
        code: "GAU",
        city: "Guwahati",
        state: "Assam",
        country: "India",
        address: "Borjhar, Guwahati, Assam 781015",
        latitude: 26.1061,
        longitude: 91.5859,
        terminals: [
            { name: "Domestic Terminal", code: "T1", description: "Domestic Flights" },
            { name: "International Terminal", code: "T2", description: "International Flights" }
        ]
    },
    {
        name: "Jaipur International Airport",
        code: "JAI",
        city: "Jaipur",
        state: "Rajasthan",
        country: "India",
        address: "Sanganer, Jaipur, Rajasthan 302029",
        latitude: 26.8242,
        longitude: 75.8122,
        terminals: [
            { name: "Terminal 1", code: "T1", description: "International Cargo & Passenger" },
            { name: "Terminal 2", code: "T2", description: "Domestic Passenger Terminal" }
        ]
    },
    {
        name: "Chaudhary Charan Singh International Airport",
        code: "LKO",
        city: "Lucknow",
        state: "Uttar Pradesh",
        country: "India",
        address: "Amausi, Lucknow, Uttar Pradesh 226009",
        latitude: 26.7606,
        longitude: 80.8893,
        terminals: [
            { name: "Terminal 1", code: "T1", description: "Old International Terminal" },
            { name: "Terminal 2", code: "T2", description: "Domestic Terminal" },
            { name: "Terminal 3", code: "T3", description: "New Integrated Terminal" }
        ]
    },
    {
        name: "Raja Bhoj Airport",
        code: "BHO",
        city: "Bhopal",
        state: "Madhya Pradesh",
        country: "India",
        address: "Airport Rd, Gandhi Nagar, Bhopal, Madhya Pradesh 462036",
        latitude: 23.2875,
        longitude: 77.3375,
        terminals: [
            { name: "Integrated Terminal", code: "T1", description: "Integrated Passenger Terminal" }
        ]
    }
];

async function main() {
    console.log("Starting airport seeding...");

    for (const airportInfo of airportsData) {
        const { terminals, ...data } = airportInfo;

        // Check if the airport code already exists
        let airport = await prisma.airport.findUnique({
            where: { code: data.code }
        });

        if (!airport) {
            airport = await prisma.airport.create({
                data: {
                    ...data,
                    terminals: {
                        create: terminals
                    }
                }
            });
            console.log(`Created Airport: ${airport.name} (${airport.code})`);
        } else {
            console.log(`Airport already exists: ${airport.name} (${airport.code})`);

            // Seed missing terminals if the airport already exists
            for (const terminalInfo of terminals) {
                const existingTerminal = await prisma.airportTerminal.findFirst({
                    where: {
                        airportId: airport.id,
                        name: terminalInfo.name
                    }
                });

                if (!existingTerminal) {
                    await prisma.airportTerminal.create({
                        data: {
                            airportId: airport.id,
                            name: terminalInfo.name,
                            code: terminalInfo.code,
                            description: terminalInfo.description
                        }
                    });
                    console.log(`  Added Terminal: ${terminalInfo.name} for ${airport.code}`);
                }
            }
        }
    }

    console.log("Airport seeding completed successfully!");
}

main()
    .catch((error) => {
        console.error("Airport seeding failed:", error);
        process.exit(1);
    })
    .finally(async () => {
        await prisma.$disconnect();
    });
