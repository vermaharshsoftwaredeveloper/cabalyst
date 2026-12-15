$c = Get-Content -Raw 'docs/postman/merchant-admin.collection.json' | ConvertFrom-Json
$d = $c.item | Where-Object { $_.name -eq 'Driver' }
$finance = $d.item | Where-Object { $_.name -like '*Finance*' -or $_.name -like '*6.*' }

Write-Output "Found folder: $($finance.name)"
foreach ($req in $finance.item) {
    Write-Output "  [$($req.request.method)] $($req.name) -> $($req.request.url.raw)"
}
