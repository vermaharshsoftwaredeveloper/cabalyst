import fs from 'fs';

const collection = JSON.parse(fs.readFileSync('docs/postman/merchant-admin.collection.json', 'utf8'));
const driverFolder = collection.item.find(i => i.name === 'Driver');

if (!driverFolder) {
    console.log('Driver folder not found');
    process.exit(1);
}

const financeFolder = driverFolder.item.find(i => i.name.includes('Finance') || i.name.includes('6.'));
if (!financeFolder) {
    console.log('Finance folder not found. Available subfolders:');
    driverFolder.item.forEach((sub, idx) => console.log(`${idx}: ${sub.name}`));
} else {
    console.log('Found finance folder:', financeFolder.name);
    console.log('Items inside:');
    financeFolder.item.forEach((req, idx) => {
        console.log(`  ${idx + 1}. [${req.request?.method || 'FOLDER'}] ${req.name} -> ${req.request?.url?.raw || ''}`);
    });
}
