const fs = require('fs').promises;
const axios = require('axios');
const path = require('path');

// --- FILE PATHS ---
// The final output file that will be created
const outputFile = path.join(__dirname, 'indiaData.json'); 
// The initial list of states and cities you want to process
const inputFile = path.join(__dirname, 'indiaData1.json'); 
// The RTO data file we just generated
const rtoDataFile = path.join(__dirname, 'rtoData.json');

// --- DATA ---
const stateCodeMap = {
  "Andhra Pradesh": "AP", "Arunachal Pradesh": "AR", "Assam": "AS", "Bihar": "BR", "Chhattisgarh": "CG",
  "Goa": "GA", "Gujarat": "GJ", "Haryana": "HR", "Himachal Pradesh": "HP", "Jharkhand": "JH",
  "Karnataka": "KA", "Kerala": "KL", "Madhya Pradesh": "MP", "Maharashtra": "MH", "Manipur": "MN",
  "Meghalaya": "ML", "Mizoram": "MZ", "Nagaland": "NL", "Odisha": "OD", "Punjab": "PB", "Rajasthan": "RJ",
  "Sikkim": "SK", "Tamil Nadu": "TN", "Telangana": "TG", "Tripura": "TR", "Uttar Pradesh": "UP",
  "Uttarakhand": "UK", "West Bengal": "WB", "Andaman and Nicobar Islands": "AN", "Chandigarh": "CH",
  "Dadra and Nagar Haveli and Daman and Diu": "DN", "Delhi": "DL", "Jammu and Kashmir": "JK", "Ladakh": "LA",
  "Lakshadweep": "LD", "Puducherry": "PY"
};

// Load the RTO data from the file we generated
const rtoData = require(rtoDataFile); 

const delay = (ms) => new Promise(resolve => setTimeout(resolve, ms));

async function createGeocodeWithRto() {
    console.log(`Reading base city list from ${inputFile}...`);

    try {
        const data = await fs.readFile(inputFile, 'utf8');
        const statesData = JSON.parse(data);
        const newData = {};

        console.log('Starting geocoding process with official RTO codes...');

        for (const stateFullName in statesData) {
            const stateId = stateCodeMap[stateFullName];
            if (!stateId) {
                console.warn(`\n--- WARNING: State code not found for "${stateFullName}". Skipping. ---`);
                continue;
            }

            console.log(`\n--- Processing State: ${stateFullName} (${stateId}) ---`);
            newData[stateId] = [];
            const cities = statesData[stateFullName];

            for (const city of cities) {
                // --- LOGIC TO GET CORRECT RTO CODE ---
                const rtoCode = rtoData[stateFullName]?.[city];
                
                let cityId;
                if (rtoCode) {
                    // Pad the RTO code with a leading zero if it's a single digit (e.g., 7 -> 07)
                    const paddedRtoCode = rtoCode.padStart(2, '0');
                    cityId = `${stateId}${paddedRtoCode}`;
                } else {
                    console.warn(`--> WARNING: RTO code for '${city}' in '${stateFullName}' not found. Skipping city.`);
                    continue; // Skip any city that isn't in our RTO data file
                }
                // --- END OF LOGIC ---

                try {
                    console.log(`FETCHING: ${cityId} - ${city}...`);
                    const query = `${city}, ${stateFullName}, India`;
                    const url = `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(query)}&format=json&limit=1`;
                    const response = await axios.get(url, {
                        headers: { 'User-Agent': 'MyApp/1.0 (youremail@provider.com)' }
                    });

                    let cityData;
                    if (response.data && response.data.length > 0) {
                        const location = response.data[0];
                        cityData = {
                            id: cityId,
                            name: city,
                            latitude: parseFloat(location.lat),
                            longitude: parseFloat(location.lon)
                        };
                        console.log(`    SUCCESS: Found coordinates for ${city}.`);
                    } else {
                        cityData = { id: cityId, name: city, latitude: null, longitude: null };
                        console.log(`    WARNING: Could not find coordinates for ${city}.`);
                    }
                    newData[stateId].push(cityData);
                } catch (error) {
                    console.error(`    ERROR: Failed to geocode ${city}. Error: ${error.message}`);
                    newData[stateId].push({ id: cityId, name: city, latitude: null, longitude: null });
                }
                
                await delay(1000); // Respect API limits
            }
        }

        await fs.writeFile(outputFile, JSON.stringify(newData, null, 2));
        console.log(`\n✅ Geocoding complete! Final data saved to ${outputFile}`);

    } catch (error) {
        console.error('An error occurred during the process:', error);
    }
}

// Run the main function
createGeocodeWithRto();