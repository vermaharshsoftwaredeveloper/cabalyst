const fs = require('fs');
const path = require('path');
const csv = require('csv-parser');

const csvFilePath = path.join(__dirname, 'rto_list.csv'); // Your downloaded CSV file
const jsonFilePath = path.join(__dirname, 'rtoData.json');
const rtoData = {};

console.log('Starting conversion from RTO CSV to JSON...');

fs.createReadStream(csvFilePath)
  .pipe(csv())
  .on('data', (row) => {
    // --- THIS LOGIC IS CUSTOMIZED FOR YOUR CSV FILE ---
    const stateName = row['State'];
    const place = row['Place'];
    const regNo = row['RegNo'];
    // ----------------------------------------------------

    if (stateName && place && regNo) {
      // Extract the primary city name by taking the first part before a comma or slash
      const cityName = place.split(/[,/]/)[0].trim();
      
      // Extract just the number part of the RTO code (e.g., "AP01" -> "01")
      const rtoCode = regNo.slice(2);

      if (!rtoData[stateName]) {
        rtoData[stateName] = {};
      }
      
      // Add the city and its RTO code
      rtoData[stateName][cityName] = rtoCode;
    }
  })
  .on('end', () => {
    fs.writeFile(jsonFilePath, JSON.stringify(rtoData, null, 2), (err) => {
      if (err) {
        return console.error('Error writing JSON file:', err);
      }
      console.log(`✅ Successfully created ${jsonFilePath} with all RTO data.`);
    });
  })
  .on('error', (error) => {
    console.error('Error reading CSV file:', error.message);
  });