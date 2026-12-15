$c = Get-Content -Raw 'docs/postman/merchant-admin.collection.json' | ConvertFrom-Json
$d = $c.item | Where-Object { $_.name -eq 'Driver' }
$f8 = $d.item | Where-Object { $_.name -like '*8.*' }
Write-Output "--- Folder 8 ---"
foreach ($req in $f8.item) {
    Write-Output "  [$($req.request.method)] $($req.name) -> $($req.request.url.raw)"
}

$f9 = $d.item | Where-Object { $_.name -like '*9.*' }
Write-Output "--- Folder 9 ---"
foreach ($req in $f9.item) {
    Write-Output "  [$($req.request.method)] $($req.name) -> $($req.request.url.raw)"
}
