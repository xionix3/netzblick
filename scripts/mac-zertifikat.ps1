<#
  Diese Datei enthaelt absichtlich nur ASCII-Zeichen: Windows PowerShell 5 liest UTF-8 ohne Kennung falsch.
  Netzblick fuer den Mac signieren: einmalig das Zertifikat "Developer ID Application" besorgen.
  Laeuft unter Windows mit Bordmitteln (PowerShell). Der geheime Schluessel entsteht auf diesem PC und verlaesst ihn nur
  in zwei GitHub-Secrets, die du selbst eintraegst.

  Schritt 1:  .\scripts\mac-zertifikat.ps1
              erzeugt die Anfrage netzblick-mac.csr auf dem Schreibtisch und oeffnet die Seite von Apple.
              Dort: "Developer ID Application" waehlen, die Datei hochladen, das Zertifikat (.cer) herunterladen.
  Schritt 2:  .\scripts\mac-zertifikat.ps1 -Zertifikat "$HOME\Downloads\developerID_application.cer"
              legt Zertifikat und Kennwort nacheinander in die Zwischenablage, zum Einfuegen in GitHub:
              Repository -> Settings -> Secrets and variables -> Actions
                APPLE_CERTIFICATE            (erste Zwischenablage)
                APPLE_CERTIFICATE_PASSWORD   (zweite Zwischenablage)
#>
param([string]$Zertifikat = '')
$ErrorActionPreference = 'Stop'
$desk = [Environment]::GetFolderPath('Desktop')

if (-not $Zertifikat) {
  $inf = Join-Path $env:TEMP 'netzblick-mac.inf'
  $csr = Join-Path $desk 'netzblick-mac.csr'
  @'
[Version]
Signature="$Windows NT$"

[NewRequest]
Subject = "CN=Netzblick Developer ID, C=AT"
KeyLength = 2048
KeySpec = 1
Exportable = TRUE
MachineKeySet = FALSE
RequestType = PKCS10
HashAlgorithm = SHA256
ProviderName = "Microsoft Enhanced RSA and AES Cryptographic Provider"
'@ | Set-Content -Path $inf -Encoding ASCII
  if (Test-Path $csr) { Remove-Item $csr }
  certreq -new -q $inf $csr | Out-Null
  Remove-Item $inf
  Write-Host ''
  Write-Host "Anfrage erzeugt: $csr"
  Write-Host 'Gleich oeffnet sich die Seite von Apple. Dort:'
  Write-Host '  1. "Developer ID Application" auswaehlen, Continue'
  Write-Host '  2. Profiltyp "G2 Sub-CA" lassen, die Datei netzblick-mac.csr hochladen, Continue'
  Write-Host '  3. Download: die Datei developerID_application.cer speichern'
  Write-Host 'Danach Schritt 2:'
  Write-Host '  .\scripts\mac-zertifikat.ps1 -Zertifikat "$HOME\Downloads\developerID_application.cer"'
  Start-Process 'https://developer.apple.com/account/resources/certificates/add'
  exit 0
}

if (-not (Test-Path $Zertifikat)) { throw "Datei nicht gefunden: $Zertifikat" }
$imported = Import-Certificate -FilePath $Zertifikat -CertStoreLocation Cert:\CurrentUser\My
$thumb = $imported.Thumbprint
# Zertifikat mit dem Schluessel aus Schritt 1 verbinden
certutil -user -repairstore My $thumb | Out-Null
$cert = Get-Item "Cert:\CurrentUser\My\$thumb"
if (-not $cert.HasPrivateKey) { throw 'Zu diesem Zertifikat gibt es hier keinen Schluessel. Schritt 1 muss auf diesem PC und mit diesem Benutzer gelaufen sein.' }
if ($cert.Subject -notmatch 'Developer ID Application') { throw "Das ist kein Developer-ID-Application-Zertifikat: $($cert.Subject)" }

$bytes = New-Object byte[] 24
[Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
$plain = [Convert]::ToBase64String($bytes) -replace '[+/=]', 'x'
$pw = ConvertTo-SecureString $plain -AsPlainText -Force
$pfx = Join-Path $env:TEMP 'netzblick-mac.pfx'
# TripleDES_SHA1: so kann der Schluesselbund am Mac die Datei lesen
Export-PfxCertificate -Cert $cert -FilePath $pfx -Password $pw -ChainOption EndEntityCertOnly -CryptoAlgorithmOption TripleDES_SHA1 | Out-Null
$b64 = [Convert]::ToBase64String([IO.File]::ReadAllBytes($pfx))
Remove-Item $pfx

Write-Host ''
Write-Host "Zertifikat: $($cert.Subject)"
Write-Host "Gueltig bis: $($cert.NotAfter.ToString('dd.MM.yyyy'))"
Write-Host ''
Set-Clipboard -Value $b64
Read-Host 'In der Zwischenablage liegt jetzt das Zertifikat. In GitHub als Secret APPLE_CERTIFICATE einfuegen, dann hier Enter druecken'
Set-Clipboard -Value $plain
Read-Host 'In der Zwischenablage liegt jetzt das Kennwort. In GitHub als Secret APPLE_CERTIFICATE_PASSWORD einfuegen, dann hier Enter druecken'
Set-Clipboard -Value ' '
$csr = Join-Path $desk 'netzblick-mac.csr'
if (Test-Path $csr) { Remove-Item $csr }
Write-Host ''
Write-Host 'Fertig. Zertifikat und Schluessel bleiben zusaetzlich in deinem Windows-Zertifikatsspeicher (certmgr.msc -> Eigene Zertifikate).'
Write-Host 'Das ist deine Sicherung: nicht loeschen, das Zertifikat gilt fuenf Jahre.'
