$collectionPath = 'docs/postman/merchant-admin.collection.json'
$newReqsPath = 'scratch/new_finance_requests.json'

$collection = Get-Content -Raw -Path $collectionPath -Encoding utf8 | ConvertFrom-Json
$newReqs = Get-Content -Raw -Path $newReqsPath -Encoding utf8 | ConvertFrom-Json

$driverFolder = $collection.item | Where-Object { $_.name -eq 'Driver' }
$financeFolder = $driverFolder.item | Where-Object { $_.name -like '*9. Finance*' }

Write-Output "Found target folder: $($financeFolder.name)"

$currentNames = $financeFolder.item | ForEach-Object { $_.name }
$itemsToAdd = @()
foreach ($req in $newReqs) {
    if ($currentNames -notcontains $req.name) {
        $itemsToAdd += $req
        Write-Output "Adding: $($req.name)"
    } else {
        Write-Output "Skipping existing: $($req.name)"
    }
}

if ($itemsToAdd.Count -gt 0) {
    $financeFolder.item = [array]$financeFolder.item + $itemsToAdd
    $newJson = $collection | ConvertTo-Json -Depth 30
    [System.IO.File]::WriteAllText((Resolve-Path $collectionPath), $newJson, [System.Text.Encoding]::UTF8)
    Write-Output "SUCCESS: Added $($itemsToAdd.Count) requests to $($financeFolder.name)."
} else {
    Write-Output "All requests already present."
}
