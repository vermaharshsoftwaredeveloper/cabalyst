$c = Get-Content -Raw 'docs/postman/merchant-admin.collection.json' | ConvertFrom-Json
$d = $c.item | Where-Object { $_.name -eq 'Driver' }
foreach ($sub in $d.item) {
    Write-Output "Folder: $($sub.name) (items: $($sub.item.Count))"
}
