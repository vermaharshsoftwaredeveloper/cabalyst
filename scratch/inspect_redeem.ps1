$c = Get-Content -Raw 'docs/postman/merchant-admin.collection.json' | ConvertFrom-Json
$d = $c.item | Where-Object { $_.name -eq 'Driver' }
$f9 = $d.item | Where-Object { $_.name -like '*9.*' }
$redeemReq = $f9.item | Where-Object { $_.name -like '*Redeem*' }
Write-Output ($redeemReq | ConvertTo-Json -Depth 10)
