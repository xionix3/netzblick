# Installiert das Paket, das scripts/msix.sh für den Microsoft Store baut, und startet es wie aus dem Startmenü.
# Signiert wird mit einem Zertifikat, das nur auf diesem Rechner gilt. In echt signiert der Store.
param([Parameter(Mandatory)][string]$Paket)
$ErrorActionPreference = 'Stop'
$kit = Get-ChildItem 'C:\Program Files (x86)\Windows Kits\10\bin\10.*\x64\signtool.exe' | Sort-Object { [version]$_.Directory.Parent.Name } | Select-Object -Last 1
[xml]$manifest = Get-Content 'src-tauri\msix\AppxManifest.xml' -Raw -Encoding UTF8
$name = $manifest.Package.Identity.Name
$cert = New-SelfSignedCertificate -Type Custom -Subject $manifest.Package.Identity.Publisher -KeyUsage DigitalSignature -FriendlyName 'Netzblick-Test' `
  -CertStoreLocation 'Cert:\CurrentUser\My' -TextExtension @('2.5.29.37={text}1.3.6.1.5.5.7.3.3', '2.5.29.19={text}')
$cer = Join-Path $env:RUNNER_TEMP 'netzblick-test.cer'
Export-Certificate -Cert $cert -FilePath $cer | Out-Null
Import-Certificate -FilePath $cer -CertStoreLocation 'Cert:\LocalMachine\TrustedPeople' | Out-Null
& $kit.FullName sign /fd SHA256 /sha1 $cert.Thumbprint $Paket
if ($LASTEXITCODE) { exit $LASTEXITCODE }
Add-AppxPackage -Path $Paket
$app = Get-AppxPackage -Name $name
Write-Host "Installiert: $($app.PackageFullName)"
Start-Process "shell:AppsFolder\$($app.PackageFamilyName)!$($manifest.Package.Applications.Application.Id)"
Start-Sleep -Seconds 8
$running = Get-Process -Name netzblick -ErrorAction SilentlyContinue
if (-not $running) { Write-Host 'Netzblick läuft nicht'; exit 1 }
$running | ForEach-Object { Write-Host "Läuft: $($_.Path)" }
