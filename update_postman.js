import fs from 'fs';

const adminCollectionPath = 'docs/postman/rideswift-admin.collection.json';
const merchantCollectionPath = 'docs/postman/merchant-admin.collection.json';

function updateAdminCollection() {
    if (!fs.existsSync(adminCollectionPath)) return;
    const data = JSON.parse(fs.readFileSync(adminCollectionPath));
    
    // Locate the main Admin folder if wrapped
    let adminFolder = data.item.find(item => item.name === 'Admin');
    let targetItems = adminFolder ? adminFolder.item : data.item;
    
    let addedAdminSuggestion = false;
    let addedWallet = false;
    
    const findAndAdd = (items) => {
        for (let item of items) {
            if (item.name === "Admin Auth") {
                if (item.item && !item.item.some(req => req.name === "Admin Me")) {
                    item.item.push({
                        "name": "Admin Me",
                        "request": {
                            "method": "GET",
                            "header": [
                                { "key": "Authorization", "value": "Bearer {{adminToken}}" }
                            ],
                            "url": {
                                "raw": "{{baseUrl}}/v1/auth/me",
                                "host": ["{{baseUrl}}"],
                                "path": ["v1", "auth", "me"]
                            }
                        }
                    });
                }
            }
            if (item.name === "Admin Vehicle Rules" || item.name === "Manage Vehicles" || item.name === "Vehicles") {
                if (item.item && !item.item.some(req => req.name === "Update Category Suggestion")) {
                    item.item.push({
                        "name": "Update Category Suggestion",
                        "request": {
                            "method": "PUT",
                            "header": [
                                { "key": "Content-Type", "value": "application/json" }
                            ],
                            "body": {
                                "mode": "raw",
                                "raw": "{\n  \"name\": \"E-Rickshaw 4 Seater\",\n  \"seatingCapacity\": 4,\n  \"description\": \"Updated spelling and capacity\"\n}"
                            },
                            "url": {
                                "raw": "{{baseUrl}}/v1/admin/vehicles/suggestions/update/:id",
                                "host": ["{{baseUrl}}"],
                                "path": ["v1", "admin", "vehicles", "suggestions", "update", ":id"],
                                "variable": [
                                    { "key": "id", "value": "suggestion_id_here" }
                                ]
                            }
                        }
                    });
                }
                addedAdminSuggestion = true;
            }
            if (item.name === "Admin Merchant Management" || item.name === "Manage Merchants" || item.name === "Merchants") {
                if (item.item && !item.item.some(req => req.name === "Get Merchant Wallet Overview")) {
                    item.item.push(
                        {
                            "name": "Get Merchant Wallet Overview",
                            "request": {
                                "method": "GET",
                                "header": [],
                                "url": {
                                    "raw": "{{baseUrl}}/v1/admin/manage-merchants/wallet/overview/:merchantId",
                                    "host": ["{{baseUrl}}"],
                                    "path": ["v1", "admin", "manage-merchants", "wallet", "overview", ":merchantId"],
                                    "variable": [
                                        { "key": "merchantId", "value": "merchant_uuid_here" }
                                    ]
                                }
                            }
                        },
                        {
                            "name": "Add Funds to Merchant Wallet",
                            "request": {
                                "method": "POST",
                                "header": [
                                    { "key": "Content-Type", "value": "application/json" }
                                ],
                                "body": {
                                    "mode": "raw",
                                    "raw": "{\n  \"amount\": 500,\n  \"description\": \"Admin manual recharge\",\n  \"referenceId\": \"TXN123456\"\n}"
                                },
                                "url": {
                                    "raw": "{{baseUrl}}/v1/admin/manage-merchants/wallet/add-funds/:merchantId",
                                    "host": ["{{baseUrl}}"],
                                    "path": ["v1", "admin", "manage-merchants", "wallet", "add-funds", ":merchantId"],
                                    "variable": [
                                        { "key": "merchantId", "value": "merchant_uuid_here" }
                                    ]
                                }
                            }
                        },
                        {
                            "name": "Get Merchant Wallet Transactions",
                            "request": {
                                "method": "GET",
                                "header": [],
                                "url": {
                                    "raw": "{{baseUrl}}/v1/admin/manage-merchants/wallet/transactions/:merchantId?page=1&limit=10",
                                    "host": ["{{baseUrl}}"],
                                    "path": ["v1", "admin", "manage-merchants", "wallet", "transactions", ":merchantId"],
                                    "query": [
                                        { "key": "page", "value": "1" },
                                        { "key": "limit", "value": "10" }
                                    ],
                                    "variable": [
                                        { "key": "merchantId", "value": "merchant_uuid_here" }
                                    ]
                                }
                            }
                        }
                    );
                }
                addedWallet = true;
            }
            if (item.name === "Admin RBAC") {
                if (item.item) {
                    if (!item.item.some(req => req.name === "Get Admin User Details")) {
                        item.item.push({
                            "name": "Get Admin User Details",
                            "request": {
                                "method": "GET",
                                "header": [
                                    { "key": "Authorization", "value": "Bearer {{adminToken}}" }
                                ],
                                "url": {
                                    "raw": "{{baseUrl}}/v1/rbac/users/:id",
                                    "host": ["{{baseUrl}}"],
                                    "path": ["v1", "rbac", "users", ":id"],
                                    "variable": [
                                        { "key": "id", "value": "{{adminUserId}}" }
                                    ]
                                }
                            }
                        });
                    }
                    if (!item.item.some(req => req.name === "Update Admin User")) {
                        item.item.push({
                            "name": "Update Admin User",
                            "request": {
                                "method": "PATCH",
                                "header": [
                                    { "key": "Content-Type", "value": "application/json" },
                                    { "key": "Authorization", "value": "Bearer {{adminToken}}" }
                                ],
                                "body": {
                                    "mode": "raw",
                                    "raw": "{\n  \"fullName\": \"Updated Name\",\n  \"designation\": \"Senior Operations Manager\"\n}"
                                },
                                "url": {
                                    "raw": "{{baseUrl}}/v1/rbac/users/:id",
                                    "host": ["{{baseUrl}}"],
                                    "path": ["v1", "rbac", "users", ":id"],
                                    "variable": [
                                        { "key": "id", "value": "{{adminUserId}}" }
                                    ]
                                }
                            }
                        });
                    }
                }
            }
            if (item.name === "Admin Audit Logs") {
                if (item.item && !item.item.some(req => req.name === "Clear Audit Logs")) {
                    item.item.push({
                        "name": "Clear Audit Logs",
                        "request": {
                            "method": "DELETE",
                            "header": [
                                { "key": "Authorization", "value": "Bearer {{adminToken}}" }
                            ],
                            "url": {
                                "raw": "{{baseUrl}}/v1/rbac/audit-logs",
                                "host": ["{{baseUrl}}"],
                                "path": ["v1", "rbac", "audit-logs"]
                            }
                        }
                    });
                }
            }
            if (item.item) {
                findAndAdd(item.item);
            }
        }
    };
    
    findAndAdd(targetItems);
    
    if (!addedWallet) {
        targetItems.push({
            "name": "Manage Merchants - Wallet & Tokens",
            "item": [
                {
                    "name": "Get Merchant Wallet Overview",
                    "request": {
                        "method": "GET",
                        "header": [],
                        "url": {
                            "raw": "{{baseUrl}}/v1/admin/manage-merchants/wallet/overview/:merchantId",
                            "host": ["{{baseUrl}}"],
                            "path": ["v1", "admin", "manage-merchants", "wallet", "overview", ":merchantId"],
                            "variable": [{ "key": "merchantId", "value": "merchant_uuid_here" }]
                        }
                    }
                },
                {
                    "name": "Add Funds to Merchant Wallet",
                    "request": {
                        "method": "POST",
                        "header": [{ "key": "Content-Type", "value": "application/json" }],
                        "body": {
                            "mode": "raw",
                            "raw": "{\n  \"amount\": 500,\n  \"description\": \"Admin manual recharge\",\n  \"referenceId\": \"TXN123456\"\n}"
                        },
                        "url": {
                            "raw": "{{baseUrl}}/v1/admin/manage-merchants/wallet/add-funds/:merchantId",
                            "host": ["{{baseUrl}}"],
                            "path": ["v1", "admin", "manage-merchants", "wallet", "add-funds", ":merchantId"],
                            "variable": [{ "key": "merchantId", "value": "merchant_uuid_here" }]
                        }
                    }
                },
                {
                    "name": "Get Merchant Wallet Transactions",
                    "request": {
                        "method": "GET",
                        "header": [],
                        "url": {
                            "raw": "{{baseUrl}}/v1/admin/manage-merchants/wallet/transactions/:merchantId?page=1&limit=10",
                            "host": ["{{baseUrl}}"],
                            "path": ["v1", "admin", "manage-merchants", "wallet", "transactions", ":merchantId"],
                            "query": [
                                { "key": "page", "value": "1" },
                                { "key": "limit", "value": "10" }
                            ],
                            "variable": [{ "key": "merchantId", "value": "merchant_uuid_here" }]
                        }
                    }
                }
            ]
        });
    }

    if (!addedAdminSuggestion) {
        targetItems.push({
            "name": "Vehicles - Suggestions",
            "item": [
                {
                    "name": "Update Category Suggestion",
                    "request": {
                        "method": "PUT",
                        "header": [{ "key": "Content-Type", "value": "application/json" }],
                        "body": {
                            "mode": "raw",
                            "raw": "{\n  \"name\": \"E-Rickshaw 4 Seater\",\n  \"seatingCapacity\": 4,\n  \"description\": \"Updated spelling and capacity\"\n}"
                        },
                        "url": {
                            "raw": "{{baseUrl}}/v1/admin/vehicles/suggestions/update/:id",
                            "host": ["{{baseUrl}}"],
                            "path": ["v1", "admin", "vehicles", "suggestions", "update", ":id"],
                            "variable": [{ "key": "id", "value": "suggestion_id_here" }]
                        }
                    }
                }
            ]
        });
    }

    // Add Billings Module
    let addedBillings = targetItems.some(item => item.name === "Admin Billings & Invoices");
    
    if (!addedBillings) {
        targetItems.push({
            "name": "Admin Billings & Invoices",
            "item": [
                {
                    "name": "Get Billings Overview",
                    "request": {
                        "method": "GET",
                        "header": [],
                        "url": {
                            "raw": "{{baseUrl}}/v1/admin/billings/overview?startDate=2024-05-01&endDate=2024-06-30",
                            "host": ["{{baseUrl}}"],
                            "path": ["v1", "admin", "billings", "overview"],
                            "query": [
                                { "key": "startDate", "value": "2024-05-01" },
                                { "key": "endDate", "value": "2024-06-30" },
                                { "key": "planId", "value": "", "disabled": true }
                            ]
                        }
                    }
                },
                {
                    "name": "Get Invoices List",
                    "request": {
                        "method": "GET",
                        "header": [],
                        "url": {
                            "raw": "{{baseUrl}}/v1/admin/billings/invoices?page=1&limit=10&status=ALL",
                            "host": ["{{baseUrl}}"],
                            "path": ["v1", "admin", "billings", "invoices"],
                            "query": [
                                { "key": "page", "value": "1" },
                                { "key": "limit", "value": "10" },
                                { "key": "status", "value": "ALL" },
                                { "key": "search", "value": "", "disabled": true },
                                { "key": "planId", "value": "", "disabled": true }
                            ]
                        }
                    }
                },
                {
                    "name": "Export Invoices Report",
                    "request": {
                        "method": "GET",
                        "header": [],
                        "url": {
                            "raw": "{{baseUrl}}/v1/admin/billings/export",
                            "host": ["{{baseUrl}}"],
                            "path": ["v1", "admin", "billings", "export"]
                        }
                    }
                },
                {
                    "name": "Download Invoice PDF",
                    "request": {
                        "method": "GET",
                        "header": [],
                        "url": {
                            "raw": "{{baseUrl}}/v1/admin/billings/invoices/:id/download",
                            "host": ["{{baseUrl}}"],
                            "path": ["v1", "admin", "billings", "invoices", ":id", "download"],
                            "variable": [{ "key": "id", "value": "invoice_id_here" }]
                        }
                    }
                }
            ]
        });
    }

    // Add Audit Logs Module
    let addedAuditLogs = targetItems.some(item => item.name === "Admin Audit Logs");
    
    if (!addedAuditLogs) {
        targetItems.push({
            "name": "Admin Audit Logs",
            "item": [
                {
                    "name": "Get Audit Logs List",
                    "request": {
                        "method": "GET",
                        "header": [],
                        "url": {
                            "raw": "{{baseUrl}}/v1/admin/rbac/audit-logs?page=1&limit=20&status=SUCCESS",
                            "host": ["{{baseUrl}}"],
                            "path": ["v1", "admin", "rbac", "audit-logs"],
                            "query": [
                                { "key": "page", "value": "1" },
                                { "key": "limit", "value": "20" },
                                { "key": "search", "value": "", "disabled": true },
                                { "key": "status", "value": "SUCCESS" },
                                { "key": "fromDate", "value": "", "disabled": true },
                                { "key": "toDate", "value": "", "disabled": true }
                            ]
                        }
                    }
                },
                {
                    "name": "Export Audit Logs",
                    "request": {
                        "method": "GET",
                        "header": [],
                        "url": {
                            "raw": "{{baseUrl}}/v1/admin/rbac/audit-logs/export?status=ALL",
                            "host": ["{{baseUrl}}"],
                            "path": ["v1", "admin", "rbac", "audit-logs", "export"],
                            "query": [
                                { "key": "search", "value": "", "disabled": true },
                                { "key": "status", "value": "ALL" },
                                { "key": "fromDate", "value": "", "disabled": true },
                                { "key": "toDate", "value": "", "disabled": true }
                            ]
                        }
                    }
                },
                {
                    "name": "Get Single Audit Log",
                    "request": {
                        "method": "GET",
                        "header": [],
                        "url": {
                            "raw": "{{baseUrl}}/v1/admin/rbac/audit-logs/:id",
                            "host": ["{{baseUrl}}"],
                            "path": ["v1", "admin", "rbac", "audit-logs", ":id"],
                            "variable": [{ "key": "id", "value": "audit_log_id_here" }]
                        }
                    }
                }
            ]
        });
    }
    
    // Filter Admin collection to keep ONLY authorized admin modules
    const allowedAdminFolders = [
        "Admin Auth",
        "Admin Dashboard",
        "Admin Merchant Management",
        "Manage Merchants",
        "Manage Merchants - Wallet & Tokens",
        "Manage SaaS Plans",
        "Admin Billings & Invoices",
        "Admin RBAC",
        "Admin Audit Logs",
        "Admin Vehicle Rules",
        "Manage Vehicles",
        "Vehicles",
        "Vehicles - Suggestions",
        "Admin Notifications",
        "Common & Utilities"
    ];
    
    let filteredItems = targetItems.filter(item => allowedAdminFolders.includes(item.name) || item.name.includes("Admin") || item.name.includes("Vehicle") || item.name.includes("Merchant"));
    // Explicitly remove unauthorized folders if any remain
    const disallowedAdminFolders = [
        "Global Users", "Global Drivers", "Country Directory", "State Directory", 
        "City Directory", "Market Country", "Language Directory", "Geofence Zones", 
        "Commissions", "Admin Rules", "Platform Revenue"
    ];
    filteredItems = filteredItems.filter(item => !disallowedAdminFolders.some(dis => item.name.includes(dis)));

    if (adminFolder) {
        adminFolder.item = filteredItems;
        data.item = [adminFolder];
    } else {
        data.item = filteredItems;
    }

    fs.writeFileSync(adminCollectionPath, JSON.stringify(data, null, 2));
    console.log("Updated Admin Postman Collection");
}

function updateMerchantCollection() {
    if (!fs.existsSync(merchantCollectionPath)) return;
    const data = JSON.parse(fs.readFileSync(merchantCollectionPath));
    
    let merchantFolder = data.item.find(item => item.name === 'Merchant');
    let targetItems = merchantFolder ? merchantFolder.item : data.item;
    
    let addedMerchantCategory = targetItems.some(item => item.name === "Merchant Vehicle Categories & Customization");
    if (!addedMerchantCategory) {
        targetItems.push({
            "name": "Merchant Vehicle Categories & Customization",
            "item": [
                {
                    "name": "Get Merchant Vehicle Categories",
                    "request": {
                        "method": "GET",
                        "header": [],
                        "url": {
                            "raw": "{{baseUrl}}/v1/merchant/vehicles/categories",
                            "host": ["{{baseUrl}}"],
                            "path": ["v1", "merchant", "vehicles", "categories"]
                        }
                    }
                },
                {
                    "name": "Update Merchant Vehicle Category (Clone/Override)",
                    "request": {
                        "method": "PUT",
                        "header": [{ "key": "Content-Type", "value": "application/json" }],
                        "body": {
                            "mode": "raw",
                            "raw": "{\n  \"name\": \"Sedan Custom\",\n  \"vehicleType\": \"FOUR_WHEELER\",\n  \"seatingCapacity\": 5\n}"
                        },
                        "url": {
                            "raw": "{{baseUrl}}/v1/merchant/vehicles/categories/update/:id",
                            "host": ["{{baseUrl}}"],
                            "path": ["v1", "merchant", "vehicles", "categories", "update", ":id"],
                            "variable": [{ "key": "id", "value": "category_id_here" }]
                        }
                    }
                },
                {
                    "name": "Get Merchant Vehicle Category Rules",
                    "request": {
                        "method": "GET",
                        "header": [],
                        "url": {
                            "raw": "{{baseUrl}}/v1/merchant/vehicles/categories/:id/rules",
                            "host": ["{{baseUrl}}"],
                            "path": ["v1", "merchant", "vehicles", "categories", ":id", "rules"],
                            "variable": [{ "key": "id", "value": "category_id_here" }]
                        }
                    }
                }
            ]
        });
    }
    
    // Add Geographic & Directory Masters to Merchant Collection
    let addedGeographicMasters = targetItems.some(item => item.name === "Geographic & Directory Masters");
    if (!addedGeographicMasters) {
        targetItems.push({
            "name": "Geographic & Directory Masters",
            "item": [
                {
                    "name": "Country Directory - Get All",
                    "request": {
                        "method": "GET",
                        "header": [],
                        "url": {
                            "raw": "{{baseUrl}}/v1/merchant/countryDirectory/get-all?page=1&limit=10&fromDate=2026-06-01&toDate=2026-06-24",
                            "host": ["{{baseUrl}}"],
                            "path": ["v1", "merchant", "countryDirectory", "get-all"],
                            "query": [{ "key": "page", "value": "1" }, { "key": "limit", "value": "10" }, { "key": "fromDate", "value": "2026-06-01" }, { "key": "toDate", "value": "2026-06-24" }]
                        }
                    }
                },
                {
                    "name": "State Directory - Get All",
                    "request": {
                        "method": "GET",
                        "header": [],
                        "url": {
                            "raw": "{{baseUrl}}/v1/merchant/stateDirectory/get-all?page=1&limit=10&fromDate=2026-06-01&toDate=2026-06-24",
                            "host": ["{{baseUrl}}"],
                            "path": ["v1", "merchant", "stateDirectory", "get-all"],
                            "query": [{ "key": "page", "value": "1" }, { "key": "limit", "value": "10" }, { "key": "fromDate", "value": "2026-06-01" }, { "key": "toDate", "value": "2026-06-24" }]
                        }
                    }
                },
                {
                    "name": "City Directory - Get All",
                    "request": {
                        "method": "GET",
                        "header": [],
                        "url": {
                            "raw": "{{baseUrl}}/v1/merchant/cityDirectory/get-all?page=1&limit=10&fromDate=2026-06-01&toDate=2026-06-24",
                            "host": ["{{baseUrl}}"],
                            "path": ["v1", "merchant", "cityDirectory", "get-all"],
                            "query": [{ "key": "page", "value": "1" }, { "key": "limit", "value": "10" }, { "key": "fromDate", "value": "2026-06-01" }, { "key": "toDate", "value": "2026-06-24" }]
                        }
                    }
                },
                {
                    "name": "Market Country - Get All",
                    "request": {
                        "method": "GET",
                        "header": [],
                        "url": {
                            "raw": "{{baseUrl}}/v1/merchant/marketCountry/get-all?page=1&limit=10&fromDate=2026-06-01&toDate=2026-06-24",
                            "host": ["{{baseUrl}}"],
                            "path": ["v1", "merchant", "marketCountry", "get-all"],
                            "query": [{ "key": "page", "value": "1" }, { "key": "limit", "value": "10" }, { "key": "fromDate", "value": "2026-06-01" }, { "key": "toDate", "value": "2026-06-24" }]
                        }
                    }
                },
                {
                    "name": "Language Directory - Get All",
                    "request": {
                        "method": "GET",
                        "header": [],
                        "url": {
                            "raw": "{{baseUrl}}/v1/merchant/languageDirectory/get-all?page=1&limit=10&fromDate=2026-06-01&toDate=2026-06-24",
                            "host": ["{{baseUrl}}"],
                            "path": ["v1", "merchant", "languageDirectory", "get-all"],
                            "query": [{ "key": "page", "value": "1" }, { "key": "limit", "value": "10" }, { "key": "fromDate", "value": "2026-06-01" }, { "key": "toDate", "value": "2026-06-24" }]
                        }
                    }
                },
                {
                    "name": "Geofence Zones - Get All",
                    "request": {
                        "method": "GET",
                        "header": [],
                        "url": {
                            "raw": "{{baseUrl}}/v1/merchant/zone/get-all?page=1&limit=10&fromDate=2026-06-01&toDate=2026-06-24",
                            "host": ["{{baseUrl}}"],
                            "path": ["v1", "merchant", "zone", "get-all"],
                            "query": [{ "key": "page", "value": "1" }, { "key": "limit", "value": "10" }, { "key": "fromDate", "value": "2026-06-01" }, { "key": "toDate", "value": "2026-06-24" }]
                        }
                    }
                }
            ]
        });
    }

    // Add System Rules, Revenue & Commissions to Merchant Collection
    let addedSystemRules = targetItems.some(item => item.name === "System Rules, Revenue & Commissions");
    if (!addedSystemRules) {
        targetItems.push({
            "name": "System Rules, Revenue & Commissions",
            "item": [
                {
                    "name": "Commissions - Get All",
                    "request": {
                        "method": "GET",
                        "header": [],
                        "url": {
                            "raw": "{{baseUrl}}/v1/merchant/commission/get-all?page=1&limit=10&fromDate=2026-06-01&toDate=2026-06-24",
                            "host": ["{{baseUrl}}"],
                            "path": ["v1", "merchant", "commission", "get-all"],
                            "query": [{ "key": "page", "value": "1" }, { "key": "limit", "value": "10" }, { "key": "fromDate", "value": "2026-06-01" }, { "key": "toDate", "value": "2026-06-24" }]
                        }
                    }
                },
                {
                    "name": "Admin Rules & Promos - Get All",
                    "request": {
                        "method": "GET",
                        "header": [],
                        "url": {
                            "raw": "{{baseUrl}}/v1/merchant/adminRule/get-all?page=1&limit=10&fromDate=2026-06-01&toDate=2026-06-24",
                            "host": ["{{baseUrl}}"],
                            "path": ["v1", "merchant", "adminRule", "get-all"],
                            "query": [{ "key": "page", "value": "1" }, { "key": "limit", "value": "10" }, { "key": "fromDate", "value": "2026-06-01" }, { "key": "toDate", "value": "2026-06-24" }]
                        }
                    }
                },
                {
                    "name": "Platform Revenue - Get Overview",
                    "request": {
                        "method": "GET",
                        "header": [],
                        "url": {
                            "raw": "{{baseUrl}}/v1/merchant/revenue/overview",
                            "host": ["{{baseUrl}}"],
                            "path": ["v1", "merchant", "revenue", "overview"]
                        }
                    }
                }
            ]
        });
    }

    // Add Merchant Vehicle Category Suggestions folder
    let addedMerchantSuggestions = targetItems.some(item => item.name === "Merchant Vehicle Category Suggestions");
    if (!addedMerchantSuggestions) {
        targetItems.push({
            "name": "Merchant Vehicle Category Suggestions",
            "item": [
                {
                    "name": "Submit New Category Suggestion",
                    "request": {
                        "method": "POST",
                        "header": [{ "key": "Content-Type", "value": "application/json" }],
                        "body": {
                            "mode": "raw",
                            "raw": "{\n  \"name\": \"E-Rickshaw Super\",\n  \"vehicleType\": \"THREE_WHEELER\",\n  \"seatingCapacity\": 4,\n  \"description\": \"Eco-friendly short distance electric vehicle\"\n}"
                        },
                        "url": {
                            "raw": "{{baseUrl}}/v1/merchant/vehicles/category-suggestions",
                            "host": ["{{baseUrl}}"],
                            "path": ["v1", "merchant", "vehicles", "category-suggestions"]
                        }
                    }
                },
                {
                    "name": "Get Category Suggestions List",
                    "request": {
                        "method": "GET",
                        "header": [],
                        "url": {
                            "raw": "{{baseUrl}}/v1/merchant/vehicles/category-suggestions?page=1&limit=10&status=PENDING&search=",
                            "host": ["{{baseUrl}}"],
                            "path": ["v1", "merchant", "vehicles", "category-suggestions"],
                            "query": [
                                { "key": "page", "value": "1" },
                                { "key": "limit", "value": "10" },
                                { "key": "status", "value": "PENDING" },
                                { "key": "search", "value": "" }
                            ]
                        }
                    }
                },
                {
                    "name": "Get Single Category Suggestion Details",
                    "request": {
                        "method": "GET",
                        "header": [],
                        "url": {
                            "raw": "{{baseUrl}}/v1/merchant/vehicles/category-suggestions/:id",
                            "host": ["{{baseUrl}}"],
                            "path": ["v1", "merchant", "vehicles", "category-suggestions", ":id"],
                            "variable": [{ "key": "id", "value": "suggestion_uuid_here" }]
                        }
                    }
                }
            ]
        });
    }

    // Add Merchant Billing & Accounts folder
    let addedMerchantBilling = targetItems.some(item => item.name === "Merchant Billing & Accounts");
    if (!addedMerchantBilling) {
        targetItems.push({
            "name": "Merchant Billing & Accounts",
            "item": [
                {
                    "name": "Get Billing Overview",
                    "request": {
                        "method": "GET",
                        "header": [{ "key": "Authorization", "value": "Bearer {{merchantToken}}" }],
                        "url": {
                            "raw": "{{baseUrl}}/v1/merchant/billing/overview",
                            "host": ["{{baseUrl}}"],
                            "path": ["v1", "merchant", "billing", "overview"]
                        }
                    }
                },
                {
                    "name": "Get Invoices List",
                    "request": {
                        "method": "GET",
                        "header": [{ "key": "Authorization", "value": "Bearer {{merchantToken}}" }],
                        "url": {
                            "raw": "{{baseUrl}}/v1/merchant/billing/invoices?page=1&limit=10&type=ALL&status=ALL&startDate=2026-02-01&endDate=2026-02-28&search=&fromDate=&toDate=",
                            "host": ["{{baseUrl}}"],
                            "path": ["v1", "merchant", "billing", "invoices"],
                            "query": [
                                { "key": "page", "value": "1" },
                                { "key": "limit", "value": "10" },
                                { "key": "type", "value": "ALL" },
                                { "key": "status", "value": "ALL" },
                                { "key": "startDate", "value": "2026-02-01" },
                                { "key": "endDate", "value": "2026-02-28" },
                                { "key": "search", "value": "" },
                                { "key": "fromDate", "value": "" },
                                { "key": "toDate", "value": "" }
                            ]
                        }
                    }
                },
                {
                    "name": "Export Invoices CSV",
                    "request": {
                        "method": "GET",
                        "header": [{ "key": "Authorization", "value": "Bearer {{merchantToken}}" }],
                        "url": {
                            "raw": "{{baseUrl}}/v1/merchant/billing/invoices/export?type=ALL&status=ALL",
                            "host": ["{{baseUrl}}"],
                            "path": ["v1", "merchant", "billing", "invoices", "export"],
                            "query": [
                                { "key": "type", "value": "ALL" },
                                { "key": "status", "value": "ALL" }
                            ]
                        }
                    }
                },
                {
                    "name": "Get Settlements List",
                    "request": {
                        "method": "GET",
                        "header": [{ "key": "Authorization", "value": "Bearer {{merchantToken}}" }],
                        "url": {
                            "raw": "{{baseUrl}}/v1/merchant/billing/settlements?page=1&limit=10&status=ALL&startDate=&endDate=&search=&fromDate=&toDate=",
                            "host": ["{{baseUrl}}"],
                            "path": ["v1", "merchant", "billing", "settlements"],
                            "query": [
                                { "key": "page", "value": "1" },
                                { "key": "limit", "value": "10" },
                                { "key": "status", "value": "ALL" },
                                { "key": "startDate", "value": "" },
                                { "key": "endDate", "value": "" },
                                { "key": "search", "value": "" },
                                { "key": "fromDate", "value": "" },
                                { "key": "toDate", "value": "" }
                            ]
                        }
                    }
                },
                {
                    "name": "Get Payouts List",
                    "request": {
                        "method": "GET",
                        "header": [{ "key": "Authorization", "value": "Bearer {{merchantToken}}" }],
                        "url": {
                            "raw": "{{baseUrl}}/v1/merchant/billing/payouts?page=1&limit=10&status=ALL&startDate=&endDate=&search=&fromDate=&toDate=",
                            "host": ["{{baseUrl}}"],
                            "path": ["v1", "merchant", "billing", "payouts"],
                            "query": [
                                { "key": "page", "value": "1" },
                                { "key": "limit", "value": "10" },
                                { "key": "status", "value": "ALL" },
                                { "key": "startDate", "value": "" },
                                { "key": "endDate", "value": "" },
                                { "key": "search", "value": "" },
                                { "key": "fromDate", "value": "" },
                                { "key": "toDate", "value": "" }
                            ]
                        }
                    }
                },
                {
                    "name": "Record Driver Payout",
                    "request": {
                        "method": "POST",
                        "header": [
                            { "key": "Content-Type", "value": "application/json" },
                            { "key": "Authorization", "value": "Bearer {{merchantToken}}" }
                        ],
                        "body": {
                            "mode": "raw",
                            "raw": "{\n  \"driverId\": \"driver_uuid_here\",\n  \"amount\": 150.00,\n  \"method\": \"BANK_TRANSFER\",\n  \"referenceId\": \"TXN987654321\"\n}"
                        },
                        "url": {
                            "raw": "{{baseUrl}}/v1/merchant/billing/payouts/create",
                            "host": ["{{baseUrl}}"],
                            "path": ["v1", "merchant", "billing", "payouts", "create"]
                        }
                    }
                }
            ]
        });
    }

    // Add Merchant Reports & Analytics folder
    let addedMerchantReports = targetItems.some(item => item.name === "Merchant Reports & Analytics");
    if (!addedMerchantReports) {
        targetItems.push({
            "name": "Merchant Reports & Analytics",
            "item": [
                {
                    "name": "Revenue Report",
                    "request": {
                        "method": "GET",
                        "header": [{ "key": "Authorization", "value": "Bearer {{merchantToken}}" }],
                        "url": {
                            "raw": "{{baseUrl}}/v1/merchant/reports/revenue?startDate=2026-02-01&endDate=2026-02-28",
                            "host": ["{{baseUrl}}"],
                            "path": ["v1", "merchant", "reports", "revenue"],
                            "query": [
                                { "key": "startDate", "value": "2026-02-01" },
                                { "key": "endDate", "value": "2026-02-28" }
                            ]
                        }
                    }
                },
                {
                    "name": "Trips Report",
                    "request": {
                        "method": "GET",
                        "header": [{ "key": "Authorization", "value": "Bearer {{merchantToken}}" }],
                        "url": {
                            "raw": "{{baseUrl}}/v1/merchant/reports/trips?startDate=2026-02-01&endDate=2026-02-28&search=",
                            "host": ["{{baseUrl}}"],
                            "path": ["v1", "merchant", "reports", "trips"],
                            "query": [
                                { "key": "startDate", "value": "2026-02-01" },
                                { "key": "endDate", "value": "2026-02-28" },
                                { "key": "search", "value": "" }
                            ]
                        }
                    }
                },
                {
                    "name": "Promocodes Report",
                    "request": {
                        "method": "GET",
                        "header": [{ "key": "Authorization", "value": "Bearer {{merchantToken}}" }],
                        "url": {
                            "raw": "{{baseUrl}}/v1/merchant/reports/promocodes?startDate=2026-02-01&endDate=2026-02-28&status=ALL&search=",
                            "host": ["{{baseUrl}}"],
                            "path": ["v1", "merchant", "reports", "promocodes"],
                            "query": [
                                { "key": "startDate", "value": "2026-02-01" },
                                { "key": "endDate", "value": "2026-02-28" },
                                { "key": "status", "value": "ALL" },
                                { "key": "search", "value": "" }
                            ]
                        }
                    }
                },
                {
                    "name": "Referrals Report",
                    "request": {
                        "method": "GET",
                        "header": [{ "key": "Authorization", "value": "Bearer {{merchantToken}}" }],
                        "url": {
                            "raw": "{{baseUrl}}/v1/merchant/reports/referrals?startDate=2026-02-01&endDate=2026-02-28&rewardStatus=ALL&referralType=ALL&search=",
                            "host": ["{{baseUrl}}"],
                            "path": ["v1", "merchant", "reports", "referrals"],
                            "query": [
                                { "key": "startDate", "value": "2026-02-01" },
                                { "key": "endDate", "value": "2026-02-28" },
                                { "key": "rewardStatus", "value": "ALL" },
                                { "key": "referralType", "value": "ALL" },
                                { "key": "search", "value": "" }
                            ]
                        }
                    }
                },
                {
                    "name": "Drivers Report",
                    "request": {
                        "method": "GET",
                        "header": [{ "key": "Authorization", "value": "Bearer {{merchantToken}}" }],
                        "url": {
                            "raw": "{{baseUrl}}/v1/merchant/reports/drivers?startDate=2026-02-01&endDate=2026-02-28&status=ALL&search=",
                            "host": ["{{baseUrl}}"],
                            "path": ["v1", "merchant", "reports", "drivers"],
                            "query": [
                                { "key": "startDate", "value": "2026-02-01" },
                                { "key": "endDate", "value": "2026-02-28" },
                                { "key": "status", "value": "ALL" },
                                { "key": "search", "value": "" }
                            ]
                        }
                    }
                },
                {
                    "name": "Cancelled Trips Report",
                    "request": {
                        "method": "GET",
                        "header": [{ "key": "Authorization", "value": "Bearer {{merchantToken}}" }],
                        "url": {
                            "raw": "{{baseUrl}}/v1/merchant/reports/cancelled?startDate=2026-02-01&endDate=2026-02-28&cancelledBy=ALL&bookingType=ALL&search=",
                            "host": ["{{baseUrl}}"],
                            "path": ["v1", "merchant", "reports", "cancelled"],
                            "query": [
                                { "key": "startDate", "value": "2026-02-01" },
                                { "key": "endDate", "value": "2026-02-28" },
                                { "key": "cancelledBy", "value": "ALL" },
                                { "key": "bookingType", "value": "ALL" },
                                { "key": "search", "value": "" }
                            ]
                        }
                    }
                },
                {
                    "name": "Export Report CSV",
                    "request": {
                        "method": "GET",
                        "header": [{ "key": "Authorization", "value": "Bearer {{merchantToken}}" }],
                        "url": {
                            "raw": "{{baseUrl}}/v1/merchant/reports/export?tab=revenue&startDate=2026-02-01&endDate=2026-02-28",
                            "host": ["{{baseUrl}}"],
                            "path": ["v1", "merchant", "reports", "export"],
                            "query": [
                                { "key": "tab", "value": "revenue" },
                                { "key": "startDate", "value": "2026-02-01" },
                                { "key": "endDate", "value": "2026-02-28" }
                            ]
                        }
                    }
                }
            ]
        });
    }

    // Add Merchant Payments & Ledger folder
    let addedMerchantPayments = targetItems.some(item => item.name === "Merchant Payments & Ledger");
    if (!addedMerchantPayments) {
        targetItems.push({
            "name": "Merchant Payments & Ledger",
            "item": [
                {
                    "name": "Get Payments Overview",
                    "request": {
                        "method": "GET",
                        "header": [{ "key": "Authorization", "value": "Bearer {{merchantToken}}" }],
                        "url": {
                            "raw": "{{baseUrl}}/v1/merchant/payments/overview?startDate=2026-02-01&endDate=2026-02-28",
                            "host": ["{{baseUrl}}"],
                            "path": ["v1", "merchant", "payments", "overview"],
                            "query": [
                                { "key": "startDate", "value": "2026-02-01" },
                                { "key": "endDate", "value": "2026-02-28" }
                            ]
                        }
                    }
                },
                {
                    "name": "Get Transactions Ledger",
                    "request": {
                        "method": "GET",
                        "header": [{ "key": "Authorization", "value": "Bearer {{merchantToken}}" }],
                        "url": {
                            "raw": "{{baseUrl}}/v1/merchant/payments/transactions?page=1&limit=10&type=ALL&search=&startDate=2026-02-01&endDate=2026-02-28",
                            "host": ["{{baseUrl}}"],
                            "path": ["v1", "merchant", "payments", "transactions"],
                            "query": [
                                { "key": "page", "value": "1" },
                                { "key": "limit", "value": "10" },
                                { "key": "type", "value": "ALL" },
                                { "key": "search", "value": "" },
                                { "key": "startDate", "value": "2026-02-01" },
                                { "key": "endDate", "value": "2026-02-28" }
                            ]
                        }
                    }
                },
                {
                    "name": "Export Transactions CSV",
                    "request": {
                        "method": "GET",
                        "header": [{ "key": "Authorization", "value": "Bearer {{merchantToken}}" }],
                        "url": {
                            "raw": "{{baseUrl}}/v1/merchant/payments/export?type=ALL&startDate=2026-02-01&endDate=2026-02-28",
                            "host": ["{{baseUrl}}"],
                            "path": ["v1", "merchant", "payments", "export"],
                            "query": [
                                { "key": "type", "value": "ALL" },
                                { "key": "startDate", "value": "2026-02-01" },
                                { "key": "endDate", "value": "2026-02-28" }
                            ]
                        }
                    }
                }
            ]
        });
    }

    // Add Merchant Payment Configuration folder
    let addedMerchantPaymentConfig = targetItems.some(item => item.name === "Merchant Payment Configuration");
    if (!addedMerchantPaymentConfig) {
        targetItems.push({
            "name": "Merchant Payment Configuration",
            "item": [
                {
                    "name": "Get Available Gateways",
                    "request": {
                        "method": "GET",
                        "header": [
                            { "key": "Authorization", "value": "Bearer {{merchantToken}}" }
                        ],
                        "url": {
                            "raw": "{{baseUrl}}/v1/merchant/payments/gateways",
                            "host": ["{{baseUrl}}"],
                            "path": ["v1", "merchant", "payments", "gateways"]
                        }
                    }
                },
                {
                    "name": "Test Gateway Credentials",
                    "request": {
                        "method": "POST",
                        "header": [
                            { "key": "Content-Type", "value": "application/json" },
                            { "key": "Authorization", "value": "Bearer {{merchantToken}}" }
                        ],
                        "body": {
                            "mode": "raw",
                            "raw": "{\n  \"gatewayCode\": \"razorpay\",\n  \"credentials\": {\n    \"keyId\": \"rzp_test_your_key_id\",\n    \"keySecret\": \"your_key_secret\"\n  }\n}"
                        },
                        "url": {
                            "raw": "{{baseUrl}}/v1/merchant/payments/gateways/test",
                            "host": ["{{baseUrl}}"],
                            "path": ["v1", "merchant", "payments", "gateways", "test"]
                        }
                    }
                },
                {
                    "name": "Save Gateway Config",
                    "request": {
                        "method": "POST",
                        "header": [
                            { "key": "Content-Type", "value": "application/json" },
                            { "key": "Authorization", "value": "Bearer {{merchantToken}}" }
                        ],
                        "body": {
                            "mode": "raw",
                            "raw": "{\n  \"gatewayCode\": \"razorpay\",\n  \"credentials\": {\n    \"keyId\": \"rzp_test_your_key_id\",\n    \"keySecret\": \"your_key_secret\",\n    \"webhookSecret\": \"your_webhook_secret\"\n  }\n}"
                        },
                        "url": {
                            "raw": "{{baseUrl}}/v1/merchant/payments/gateways/save",
                            "host": ["{{baseUrl}}"],
                            "path": ["v1", "merchant", "payments", "gateways", "save"]
                        }
                    }
                },
                {
                    "name": "Initiate Refund",
                    "request": {
                        "method": "POST",
                        "header": [
                            { "key": "Content-Type", "value": "application/json" },
                            { "key": "Authorization", "value": "Bearer {{merchantToken}}" }
                        ],
                        "body": {
                            "mode": "raw",
                            "raw": "{\n  \"transactionId\": \"your_transaction_uuid\",\n  \"amount\": 100.00,\n  \"reason\": \"Customer cancelled ride\"\n}"
                        },
                        "url": {
                            "raw": "{{baseUrl}}/v1/merchant/payments/refund",
                            "host": ["{{baseUrl}}"],
                            "path": ["v1", "merchant", "payments", "refund"]
                        }
                    }
                },
                {
                    "name": "Payment Gateway Webhook",
                    "request": {
                        "method": "POST",
                        "header": [
                            { "key": "Content-Type", "value": "application/json" }
                        ],
                        "body": {
                            "mode": "raw",
                            "raw": "{\n  \"event\": \"payment.captured\",\n  \"payload\": {\n    \"payment\": {\n      \"entity\": {\n        \"id\": \"pay_mock123\",\n        \"amount\": 10000,\n        \"status\": \"captured\",\n        \"order_id\": \"order_mock123\"\n      }\n    }\n  }\n}"
                        },
                        "url": {
                            "raw": "{{baseUrl}}/v1/common/payments/webhook/:gateway",
                            "host": ["{{baseUrl}}"],
                            "path": ["v1", "common", "payments", "webhook", ":gateway"],
                            "variable": [
                                { "key": "gateway", "value": "razorpay" }
                            ]
                        }
                    }
                }
            ]
        });
    }

    // Add Merchant Driver Subscriptions
    let addedDriverSubscriptionRule = targetItems.some(item => item.name === "Merchant Driver Subscriptions");
    if (!addedDriverSubscriptionRule) {
        targetItems.push({
            "name": "Merchant Driver Subscriptions",
            "item": [
                {
                    "name": "Create Driver Subscription Plan",
                    "request": {
                        "method": "POST",
                        "header": [
                            { "key": "Content-Type", "value": "application/json" },
                            { "key": "Authorization", "value": "Bearer {{merchantToken}}" }
                        ],
                        "body": {
                            "mode": "raw",
                            "raw": "{\n  \"vehicleCategoryId\": \"c1f72782-b7e5-4f38-965b-db0d71a17cb4\",\n  \"countryId\": \"ind-01\",\n  \"stateId\": \"dl-02\",\n  \"cityId\": \"delhi-03\",\n  \"dailyPrice\": 50.00,\n  \"weeklyPrice\": 300.00,\n  \"monthlyPrice\": 1200.00,\n  \"description\": \"Premium Sedan Subscription for Delhi NCR\"\n}"
                        },
                        "url": {
                            "raw": "{{baseUrl}}/v1/merchant/driver-subscriptions/plans",
                            "host": ["{{baseUrl}}"],
                            "path": ["v1", "merchant", "driver-subscriptions", "plans"]
                        }
                    }
                },
                {
                    "name": "Get Driver Subscription Plans",
                    "request": {
                        "method": "GET",
                        "header": [
                            { "key": "Authorization", "value": "Bearer {{merchantToken}}" }
                        ],
                        "url": {
                            "raw": "{{baseUrl}}/v1/merchant/driver-subscriptions/plans?isActive=true&cityId=&vehicleCategoryId=",
                            "host": ["{{baseUrl}}"],
                            "path": ["v1", "merchant", "driver-subscriptions", "plans"],
                            "query": [
                                { "key": "isActive", "value": "true" },
                                { "key": "cityId", "value": "" },
                                { "key": "vehicleCategoryId", "value": "" }
                            ]
                        }
                    }
                },
                {
                    "name": "Get Driver Subscription Plan Details",
                    "request": {
                        "method": "GET",
                        "header": [
                            { "key": "Authorization", "value": "Bearer {{merchantToken}}" }
                        ],
                        "url": {
                            "raw": "{{baseUrl}}/v1/merchant/driver-subscriptions/plans/:id",
                            "host": ["{{baseUrl}}"],
                            "path": ["v1", "merchant", "driver-subscriptions", "plans", ":id"],
                            "variable": [
                                { "key": "id", "value": "plan_uuid_here" }
                            ]
                        }
                    }
                },
                {
                    "name": "Update Driver Subscription Plan",
                    "request": {
                        "method": "PUT",
                        "header": [
                            { "key": "Content-Type", "value": "application/json" },
                            { "key": "Authorization", "value": "Bearer {{merchantToken}}" }
                        ],
                        "body": {
                            "mode": "raw",
                            "raw": "{\n  \"dailyPrice\": 60.00,\n  \"weeklyPrice\": 350.00,\n  \"monthlyPrice\": 1300.00,\n  \"description\": \"Updated Sedan Plan for Delhi NCR\",\n  \"isActive\": true\n}"
                        },
                        "url": {
                            "raw": "{{baseUrl}}/v1/merchant/driver-subscriptions/plans/:id",
                            "host": ["{{baseUrl}}"],
                            "path": ["v1", "merchant", "driver-subscriptions", "plans", ":id"],
                            "variable": [
                                { "key": "id", "value": "plan_uuid_here" }
                            ]
                        }
                    }
                },
                {
                    "name": "Delete Driver Subscription Plan",
                    "request": {
                        "method": "DELETE",
                        "header": [
                            { "key": "Authorization", "value": "Bearer {{merchantToken}}" }
                        ],
                        "url": {
                            "raw": "{{baseUrl}}/v1/merchant/driver-subscriptions/plans/:id",
                            "host": ["{{baseUrl}}"],
                            "path": ["v1", "merchant", "driver-subscriptions", "plans", ":id"],
                            "variable": [
                                { "key": "id", "value": "plan_uuid_here" }
                            ]
                        }
                    }
                },
                {
                    "name": "Get Driver Purchases History",
                    "request": {
                        "method": "GET",
                        "header": [
                            { "key": "Authorization", "value": "Bearer {{merchantToken}}" }
                        ],
                        "url": {
                            "raw": "{{baseUrl}}/v1/merchant/driver-subscriptions/purchases",
                            "host": ["{{baseUrl}}"],
                            "path": ["v1", "merchant", "driver-subscriptions", "purchases"]
                        }
                    }
                }
            ]
        });
    }

    // Add Driver Subscription on Driver side
    let driverFolder = data.item.find(item => item.name === 'Driver');
    if (driverFolder) {
        let driverItems = driverFolder.item;
        let addedDriverSubscription = driverItems.some(item => item.name === "Driver Subscription");
        if (!addedDriverSubscription) {
            driverItems.push({
                "name": "Driver Subscription",
                "item": [
                    {
                        "name": "Get Available Subscription Plans",
                        "request": {
                            "method": "GET",
                            "header": [
                                { "key": "Authorization", "value": "Bearer {{driverToken}}" }
                            ],
                            "url": {
                                "raw": "{{baseUrl}}/v1/driverSubscription/available",
                                "host": ["{{baseUrl}}"],
                                "path": ["v1", "driverSubscription", "available"]
                            }
                        }
                    },
                    {
                        "name": "Purchase Subscription Plan",
                        "request": {
                            "method": "POST",
                            "header": [
                                { "key": "Content-Type", "value": "application/json" },
                                { "key": "Authorization", "value": "Bearer {{driverToken}}" }
                            ],
                            "body": {
                                "mode": "raw",
                                "raw": "{\n  \"planId\": \"plan-uuid-here\",\n  \"type\": \"DAILY\"\n}"
                            },
                            "url": {
                                "raw": "{{baseUrl}}/v1/driverSubscription/purchase",
                                "host": ["{{baseUrl}}"],
                                "path": ["v1", "driverSubscription", "purchase"]
                            }
                        }
                    },
                    {
                        "name": "Get Active Subscription Details",
                        "request": {
                            "method": "GET",
                            "header": [
                                { "key": "Authorization", "value": "Bearer {{driverToken}}" }
                            ],
                            "url": {
                                "raw": "{{baseUrl}}/v1/driverSubscription/active",
                                "host": ["{{baseUrl}}"],
                                "path": ["v1", "driverSubscription", "active"]
                            }
                        }
                    }
                ]
            });
        }
    }

    if (merchantFolder) {
        merchantFolder.item = targetItems;
    }

    fs.writeFileSync(merchantCollectionPath, JSON.stringify(data, null, 2));
    console.log("Updated Merchant Postman Collection");
}


updateAdminCollection();
updateMerchantCollection();
