$filePath = 'docs/postman/merchant-admin.collection.json'
$rawJson = Get-Content -Raw -Path $filePath -Encoding utf8
$collection = ConvertFrom-Json $rawJson

$driverFolder = $collection.item | Where-Object { $_.name -eq 'Driver' }
$financeFolder = $driverFolder.item | Where-Object { $_.name -like '*9. Finance*' }

Write-Output "Found: $($financeFolder.name)"

$newRequests = @(
    @{
        name = "Get Available Gateways for Wallet Top-up"
        description = "### Get Available Gateways for Wallet Top-up`nRetrieves active payment gateways configured by the driver's merchant for wallet top-up.`n`n- **Route:** `GET /v1/driverFinance/wallet/gateways`"
        request = @{
            method = "GET"
            header = @(
                @{ key = "Authorization"; value = "Bearer {{driverToken}}" }
                @{ key = "x-merchant-id"; value = "{{merchantId}}" }
            )
            url = @{
                raw = "{{baseUrl}}/v1/driverFinance/wallet/gateways"
                host = @("{{baseUrl}}")
                path = @("v1", "driverFinance", "wallet", "gateways")
            }
        }
    },
    @{
        name = "Initiate Driver Wallet Top-up"
        description = "### Initiate Driver Wallet Top-up`nInitiates wallet top-up payment session via merchant's configured gateway (e.g. Razorpay, Cashfree).`n`n- **Route:** `POST /v1/driverFinance/wallet/topup/initiate`"
        request = @{
            method = "POST"
            header = @(
                @{ key = "Content-Type"; value = "application/json" }
                @{ key = "Authorization"; value = "Bearer {{driverToken}}" }
                @{ key = "x-merchant-id"; value = "{{merchantId}}" }
            )
            url = @{
                raw = "{{baseUrl}}/v1/driverFinance/wallet/topup/initiate"
                host = @("{{baseUrl}}")
                path = @("v1", "driverFinance", "wallet", "topup", "initiate")
            }
            body = @{
                mode = "raw"
                raw = "{`n  `"amount`": 500,`n  `"gatewayCode`": `"razorpay`"`n}"
                options = @{ raw = @{ language = "json" } }
            }
        }
    },
    @{
        name = "Verify Driver Wallet Top-up"
        description = "### Verify Driver Wallet Top-up`nVerifies gateway checkout signatures, claims payment atomically, and credits driver wallet balance.`n`n- **Route:** `POST /v1/driverFinance/wallet/topup/verify`"
        request = @{
            method = "POST"
            header = @(
                @{ key = "Content-Type"; value = "application/json" }
                @{ key = "Authorization"; value = "Bearer {{driverToken}}" }
                @{ key = "x-merchant-id"; value = "{{merchantId}}" }
            )
            url = @{
                raw = "{{baseUrl}}/v1/driverFinance/wallet/topup/verify"
                host = @("{{baseUrl}}")
                path = @("v1", "driverFinance", "wallet", "topup", "verify")
            }
            body = @{
                mode = "raw"
                raw = "{`n  `"transactionId`": `"WALLET_drv1234567_1740000000000_123`",`n  `"razorpay_payment_id`": `"pay_test_xyz123`",`n  `"razorpay_order_id`": `"order_test_abc456`",`n  `"razorpay_signature`": `"signature_hash_here`"`n}"
                options = @{ raw = @{ language = "json" } }
            }
        }
    },
    @{
        name = "Request Driver Wallet Withdrawal (Bank Transfer)"
        description = "### Request Driver Wallet Withdrawal (Bank Transfer)`nRequests wallet balance payout to driver's bank account via IMPS/NEFT.`n`n- **Route:** `POST /v1/driverFinance/wallet/withdraw`"
        request = @{
            method = "POST"
            header = @(
                @{ key = "Content-Type"; value = "application/json" }
                @{ key = "Authorization"; value = "Bearer {{driverToken}}" }
                @{ key = "x-merchant-id"; value = "{{merchantId}}" }
            )
            url = @{
                raw = "{{baseUrl}}/v1/driverFinance/wallet/withdraw"
                host = @("{{baseUrl}}")
                path = @("v1", "driverFinance", "wallet", "withdraw")
            }
            body = @{
                mode = "raw"
                raw = "{`n  `"amount`": 500,`n  `"method`": `"BANK_TRANSFER`",`n  `"accountNumber`": `"123456789012`",`n  `"ifsc`": `"HDFC0001234`",`n  `"accountHolderName`": `"John Doe`",`n  `"bankName`": `"HDFC Bank`"`n}"
                options = @{ raw = @{ language = "json" } }
            }
        }
    },
    @{
        name = "Request Driver Wallet Withdrawal (UPI)"
        description = "### Request Driver Wallet Withdrawal (UPI)`nRequests wallet balance payout to driver's UPI VPA address.`n`n- **Route:** `POST /v1/driverFinance/wallet/withdraw`"
        request = @{
            method = "POST"
            header = @(
                @{ key = "Content-Type"; value = "application/json" }
                @{ key = "Authorization"; value = "Bearer {{driverToken}}" }
                @{ key = "x-merchant-id"; value = "{{merchantId}}" }
            )
            url = @{
                raw = "{{baseUrl}}/v1/driverFinance/wallet/withdraw"
                host = @("{{baseUrl}}")
                path = @("v1", "driverFinance", "wallet", "withdraw")
            }
            body = @{
                mode = "raw"
                raw = "{`n  `"amount`": 500,`n  `"method`": `"UPI`",`n  `"upiId`": `"driver@oksbi`"`n}"
                options = @{ raw = @{ language = "json" } }
            }
        }
    },
    @{
        name = "Get Driver Withdrawal History"
        description = "### Get Driver Withdrawal History`nFetches paginated list of driver payout withdrawal requests and settlement statuses.`n`n- **Route:** `GET /v1/driverFinance/wallet/withdraw/history?page=1&limit=10&status=ALL`"
        request = @{
            method = "GET"
            header = @(
                @{ key = "Authorization"; value = "Bearer {{driverToken}}" }
                @{ key = "x-merchant-id"; value = "{{merchantId}}" }
            )
            url = @{
                raw = "{{baseUrl}}/v1/driverFinance/wallet/withdraw/history?page=1&limit=10&status=ALL"
                host = @("{{baseUrl}}")
                path = @("v1", "driverFinance", "wallet", "withdraw", "history")
                query = @(
                    @{ key = "page"; value = "1" }
                    @{ key = "limit"; value = "10" }
                    @{ key = "status"; value = "ALL"; description = "Allowed values: ALL | PROCESSING | COMPLETED | FAILED" }
                )
            }
        }
    }
)

$currentNames = $financeFolder.item | ForEach-Object { $_.name }
$itemsToAdd = @()
foreach ($newReq in $newRequests) {
    if ($currentNames -notcontains $newReq.name) {
        $itemsToAdd += [PSCustomObject]$newReq
    } else {
        Write-Output "Already exists: $($newReq.name)"
    }
}

if ($itemsToAdd.Count -gt 0) {
    $financeFolder.item = [array]$financeFolder.item + $itemsToAdd
    $collectionJson = $collection | ConvertTo-Json -Depth 20
    [System.IO.File]::WriteAllText((Resolve-Path $filePath), $collectionJson, [System.Text.Encoding]::UTF8)
    Write-Output "Successfully added $($itemsToAdd.Count) requests to Postman collection."
} else {
    Write-Output "No new requests to add."
}
