$filePath = 'docs/postman/merchant-admin.collection.json'
$rawJson = Get-Content -Raw -Path $filePath -Encoding utf8
$collection = ConvertFrom-Json $rawJson

$driverFolder = $collection.item | Where-Object { $_.name -eq 'Driver' }
$financeFolder = $driverFolder.item | Where-Object { $_.name -like '*9. Finance*' }

Write-Output "Found: $($financeFolder.name)"

$bankReq = $financeFolder.item | Where-Object { $_.name -eq 'Request Driver Wallet Withdrawal (Bank Transfer)' }
if ($bankReq) {
    $bankReq.description = "### Request Driver Wallet Withdrawal (Bank Transfer)`nExecutes automated real-time wallet payout directly to driver's saved bank account via Merchant Gateway (IMPS/NEFT). Bank details are fetched automatically from backend profile.`n`n- **Route:** ``POST /v1/driverFinance/wallet/withdraw``"
    $bankReq.request.body.raw = "{`n  `"amount`": 500,`n  `"method`": `"BANK_TRANSFER`"`n}"
    Write-Output "Updated Bank Transfer withdrawal request body and description."
}

$upiReq = $financeFolder.item | Where-Object { $_.name -eq 'Request Driver Wallet Withdrawal (UPI)' }
if ($upiReq) {
    $upiReq.description = "### Request Driver Wallet Withdrawal (UPI)`nExecutes automated real-time wallet payout directly to driver's saved UPI VPA address via Merchant Gateway. UPI ID is fetched automatically from backend profile.`n`n- **Route:** ``POST /v1/driverFinance/wallet/withdraw``"
    $upiReq.request.body.raw = "{`n  `"amount`": 250,`n  `"method`": `"UPI`"`n}"
    Write-Output "Updated UPI withdrawal request body and description."
}

$collectionJson = $collection | ConvertTo-Json -Depth 25
[System.IO.File]::WriteAllText((Resolve-Path $filePath), $collectionJson, [System.Text.Encoding]::UTF8)
Write-Output "Postman collection successfully written to disk."
