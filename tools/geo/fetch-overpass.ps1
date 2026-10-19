<#
  SUPERSEDED by tools/geo/fetch-overpass.mjs (Node). Windows PowerShell 5.1 could not negotiate TLS with
  overpass-api.de ("Could not create SSL/TLS secure channel"). Kept only for reference; use the Node script.

.SYNOPSIS
  Downloads OpenStreetMap data for the Wuse II grey-box through the public Overpass API.

.DESCRIPTION
  Two stages, so no coordinate is ever guessed:

  Stage "discovery"  - asks OSM about relation 12200353, every road named Aminu Kano Crescent,
                       Alexandria Crescent or Monrovia Street inside a generous search box around
                       central Abuja, and the named roads that touch Aminu Kano Crescent. The box is only a search area, not a claim about Wuse II.
                       Then run:  node tools/geo/discover.mjs   to read the answer.

  Stage "benchmark"  - downloads every road, building and named place inside a square window
                       around a centre YOU choose from the discovery report (-CenterLat/-CenterLon).

  Every download is saved with a .meta.json (query, server, UTC time, size, SHA-256) so the
  data's provenance is recorded. OpenStreetMap data is (c) OpenStreetMap contributors, ODbL.

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File tools\geo\fetch-overpass.ps1 -Stage discovery
  powershell -ExecutionPolicy Bypass -File tools\geo\fetch-overpass.ps1 -Stage benchmark -CenterLat 9.0xxxx -CenterLon 7.4xxxx
#>
param(
  [Parameter(Mandatory = $true)][ValidateSet('discovery', 'benchmark')][string]$Stage,
  [double]$CenterLat,
  [double]$CenterLon,
  [double]$HalfSizeMetres = 150,
  [string]$OutDir = 'data\wuse2\raw'
)

$ErrorActionPreference = 'Stop'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
$endpoints = @('https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter')
New-Item -ItemType Directory -Force -Path $OutDir | Out-Null
$inv = [Globalization.CultureInfo]::InvariantCulture
$utf8NoBom = New-Object Text.UTF8Encoding $false
# Windows PowerShell 5.1's "Set-Content -Encoding UTF8" adds a BOM; write plain UTF-8 instead.
function Write-Json([string]$Path, $Object) {
  if (-not [IO.Path]::IsPathRooted($Path)) { $Path = Join-Path (Get-Location).Path $Path }
  [IO.File]::WriteAllText($Path, ($Object | ConvertTo-Json -Depth 6), $utf8NoBom)
}

function Invoke-Overpass([string]$Name, [string]$Query) {
  $outFile = Join-Path $OutDir "$Name.json"
  foreach ($ep in $endpoints) {
    try {
      Write-Host "[$Name] POST $ep ..."
      Invoke-WebRequest -Uri $ep -Method Post -Body @{ data = $Query } -OutFile $outFile `
        -UserAgent 'NaijaLife3D-geo-pipeline/0.1 (https://github.com/craftclicksagency-crypto/Naija-life-3D)' -TimeoutSec 180
      $bytes = (Get-Item $outFile).Length
      if ($bytes -lt 50) { throw "response too small ($bytes bytes)" }
      $hash = (Get-FileHash $outFile -Algorithm SHA256).Hash
      $meta = [ordered]@{
        name = $Name; endpoint = $ep; retrievedUtc = (Get-Date).ToUniversalTime().ToString('o')
        bytes = $bytes; sha256 = $hash; query = $Query
        licence = 'ODbL 1.0'; attribution = '(c) OpenStreetMap contributors'
      }
      Write-Json (Join-Path $OutDir "$Name.meta.json") $meta
      Write-Host "[$Name] saved $outFile ($bytes bytes)" -ForegroundColor Green
      return
    } catch {
      Write-Host "[$Name] failed on ${ep}: $($_.Exception.Message)" -ForegroundColor Yellow
    }
  }
  throw "[$Name] every Overpass endpoint failed."
}

if ($Stage -eq 'discovery') {
  # 1. What is relation 12200353? Tags and bounding box only.
  Invoke-Overpass 'discovery-relation' '[out:json][timeout:60];rel(12200353);out tags bb;'
  # 2. The three streets, searched by name in a generous box around central Abuja (south,west,north,east).
  $q = '[out:json][timeout:120];way["highway"]["name"~"Aminu Kano Crescent|Alexandria Crescent|Monrovia",i](8.95,7.30,9.20,7.70);out body geom;'
  Invoke-Overpass 'discovery-streets' $q
  # 3. Aminu Kano Crescent plus every NAMED road within 30 m of it, so real junctions can be found from shared nodes.
  $q2 = '[out:json][timeout:120];way["highway"]["name"~"Aminu Kano Crescent",i](8.95,7.30,9.20,7.70)->.akc;(.akc;way(around.akc:30)["highway"]["name"];);out body geom;'
  Invoke-Overpass 'discovery-akc-junctions' $q2
  Write-Host ''
  Write-Host 'Next: node tools/geo/discover.mjs' -ForegroundColor Cyan
}

if ($Stage -eq 'benchmark') {
  if (-not $PSBoundParameters.ContainsKey('CenterLat') -or -not $PSBoundParameters.ContainsKey('CenterLon')) {
    throw 'Stage benchmark needs -CenterLat and -CenterLon taken from the discovery report.'
  }
  $dLat = $HalfSizeMetres / 111320.0
  $dLon = $HalfSizeMetres / (111320.0 * [Math]::Cos($CenterLat * [Math]::PI / 180.0))
  $south = ($CenterLat - $dLat).ToString('0.0000000', $inv); $north = ($CenterLat + $dLat).ToString('0.0000000', $inv)
  $west  = ($CenterLon - $dLon).ToString('0.0000000', $inv); $east  = ($CenterLon + $dLon).ToString('0.0000000', $inv)
  $bbox = "($south,$west,$north,$east)"
  $template = '[out:json][timeout:180];(way["highway"]BBOX;way["building"]BBOX;relation["building"]BBOX;nwr["name"]["amenity"]BBOX;nwr["name"]["shop"]BBOX;nwr["name"]["tourism"]BBOX;nwr["name"]["office"]BBOX;);out body geom;'
  $q = $template.Replace('BBOX', $bbox)
  Invoke-Overpass 'benchmark-window' $q
  # Record the window so the build step uses the same centre.
  Write-Json (Join-Path $OutDir 'benchmark-window.params.json') ([ordered]@{ centerLat = $CenterLat; centerLon = $CenterLon; halfSizeMetres = $HalfSizeMetres; bbox = $bbox })
  Write-Host ''
  Write-Host 'Next: node tools/geo/build-world.mjs' -ForegroundColor Cyan
}
