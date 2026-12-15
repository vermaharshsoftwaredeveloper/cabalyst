const fs = require('fs');

const POSTMAN_FILE = 'docs/postman/merchant-admin.collection.json';

const raw = fs.readFileSync(POSTMAN_FILE, 'utf-8');
const collection = JSON.parse(raw);

const autocompleteItem = {
    name: "Google Locations Autocomplete (Cached)",
    request: {
        method: "GET",
        header: [
            { key: "Authorization", value: "Bearer {{merchant_token}}", type: "text" }
        ],
        url: {
            raw: "{{base_url}}/v1/user/commonLocation/autocomplete?query=Mumbai",
            host: ["{{base_url}}"],
            path: ["v1", "user", "commonLocation", "autocomplete"],
            query: [
                { key: "query", value: "Mumbai", description: "Search term of at least 3 characters." }
            ]
        }
    }
};

const detailsItem = {
    name: "Google Location Details (Cached)",
    request: {
        method: "GET",
        header: [
            { key: "Authorization", value: "Bearer {{merchant_token}}", type: "text" }
        ],
        url: {
            raw: "{{base_url}}/v1/user/commonLocation/details?placeId=ChIJwe1EZjDG5zsRaYxkjY_tpF0",
            host: ["{{base_url}}"],
            path: ["v1", "user", "commonLocation", "details"],
            query: [
                { key: "placeId", value: "ChIJwe1EZjDG5zsRaYxkjY_tpF0", description: "Google Place ID" }
            ]
        }
    }
};

// Find the "User" folder -> "Common Location" folder (or just add a new folder)
let userFolder = collection.item.find(i => i.name === "User" || i.name === "User Side APIs" || i.name.toLowerCase().includes('user'));
if (!userFolder) {
    userFolder = { name: "User APIs", item: [] };
    collection.item.push(userFolder);
}

let locationFolder = userFolder.item.find(i => i.name.toLowerCase().includes('location') || i.name.toLowerCase().includes('common'));
if (!locationFolder) {
    locationFolder = { name: "Common Location", item: [] };
    userFolder.item.push(locationFolder);
}

locationFolder.item.push(autocompleteItem);
locationFolder.item.push(detailsItem);

fs.writeFileSync(POSTMAN_FILE, JSON.stringify(collection, null, 2));
console.log("Successfully added endpoints to Postman collection.");
