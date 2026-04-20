param(
    [int]$Port = 8000
)

$prefix = "http://localhost:$Port/"
$listener = New-Object System.Net.HttpListener
$listener.Prefixes.Add($prefix)
$started = $false
try {
    $listener.Start()
    $started = $true
    Write-Output "Evenza server running at $prefix"
} catch {
    Write-Output "No se pudo iniciar el servidor en $prefix. Es posible que el puerto esté en uso. Prueba con otro, por ejemplo: powershell -ExecutionPolicy Bypass -File scripts/serve.ps1 -Port 8001"
    exit 1
}

Add-Type -AssemblyName System.Web

function Get-ContentType($path) {
    switch -regex ($path) {
        ".*\.html$" { return 'text/html' }
        ".*\.css$" { return 'text/css' }
        ".*\.js$" { return 'application/javascript' }
        ".*\.png$" { return 'image/png' }
        ".*\.jpg$|.*\.jpeg$" { return 'image/jpeg' }
        ".*\.svg$" { return 'image/svg+xml' }
        ".*\.json$" { return 'application/json' }
        default { return 'application/octet-stream' }
    }
}

$root = Get-Location
$dataDir = Join-Path $root 'data'
if (-not (Test-Path $dataDir)) { New-Item -ItemType Directory -Path $dataDir | Out-Null }
$usersFile = Join-Path $dataDir 'users.json'
$sessionsFile = Join-Path $dataDir 'sessions.json'
$plansFile = Join-Path $dataDir 'plans.json'
if (-not (Test-Path $usersFile)) { '{}' | Set-Content -Path $usersFile }
if (-not (Test-Path $sessionsFile)) { '{}' | Set-Content -Path $sessionsFile }
if (-not (Test-Path $plansFile)) { '{}' | Set-Content -Path $plansFile }

function Load-Json($path) {
    try {
        $raw = Get-Content -Path $path -Raw
        if ([string]::IsNullOrWhiteSpace($raw)) { return [pscustomobject]@{} }
        $json = $raw | ConvertFrom-Json
        if ($null -eq $json) { return [pscustomobject]@{} }
        return $json
    } catch {
        return [pscustomobject]@{}
    }
}
function Save-Json($path, $obj) { ($obj | ConvertTo-Json -Depth 20 -Compress) | Set-Content -Path $path }
function Set-ObjectProperty($obj, [string]$name, $value) {
    if ($obj.PSObject.Properties.Name -contains $name) {
        $obj.$name = $value
    } else {
        $obj | Add-Member -NotePropertyName $name -NotePropertyValue $value
    }
}
function ConvertTo-JsonArrayText($items) {
    $arr = @($items)
    if ($arr.Count -eq 0) { return '[]' }
    if ($arr.Count -eq 1) { return '[' + (($arr[0] | ConvertTo-Json -Depth 20 -Compress)) + ']' }
    return ($arr | ConvertTo-Json -Depth 20 -Compress)
}
function Write-JsonText($response, [string]$jsonText) {
    if ([string]::IsNullOrWhiteSpace($jsonText)) { $jsonText = '{}' }
    $bytes = [Text.Encoding]::UTF8.GetBytes($jsonText)
    $response.ContentType = 'application/json'
    $response.ContentLength64 = $bytes.Length
    $response.OutputStream.Write($bytes, 0, $bytes.Length)
    $response.OutputStream.Close()
}

function New-Salt {
    $saltBytes = New-Object 'System.Byte[]' 16
    $rng = New-Object System.Security.Cryptography.RNGCryptoServiceProvider
    $rng.GetBytes($saltBytes)
    [Convert]::ToBase64String($saltBytes)
}
function Hash-Password([string]$password, [string]$salt) {
    $saltBytes = [Convert]::FromBase64String($salt)
    $pbkdf2 = New-Object System.Security.Cryptography.Rfc2898DeriveBytes($password, $saltBytes, 100000)
    [Convert]::ToBase64String($pbkdf2.GetBytes(32))
}
function Verify-Password([string]$password, [string]$salt, [string]$hash) {
    (Hash-Password -password $password -salt $salt) -eq $hash
}

function Get-SessionToken() { [Guid]::NewGuid().ToString('N') }
function Read-Cookie($request, [string]$name) {
    $cookieHeader = $request.Headers['Cookie']
    if (-not $cookieHeader) { return $null }
    foreach ($p in ($cookieHeader -split ';')) {
        $kv = $p.Trim() -split '='
        if ($kv.Length -ge 2 -and $kv[0] -eq $name) { return $kv[1] }
    }
    return $null
}
function Set-Cookie($response, [string]$name, [string]$value, [int]$maxAgeSeconds = 0) {
    $cookie = "$name=$value; Path=/; HttpOnly; SameSite=Lax"
    if ($maxAgeSeconds -gt 0) { $cookie = "$cookie; Max-Age=$maxAgeSeconds" }
    $response.Headers['Set-Cookie'] = $cookie
}
function Remove-Sessions-ForUser([string]$username) {
    $sessions = Load-Json $sessionsFile
    $changed = $false
    foreach ($p in @($sessions.PSObject.Properties)) {
        if ($p.Value -and $p.Value.username -eq $username) {
            $sessions.PSObject.Properties.Remove($p.Name) | Out-Null
            $changed = $true
        }
    }
    if ($changed) { Save-Json $sessionsFile $sessions }
}

function Get-SessionUser($request) {
    $token = Read-Cookie -request $request -name 'eventix_session'
    if (-not $token) { return $null }
    $sessions = Load-Json $sessionsFile
    if (-not ($sessions.PSObject.Properties.Name -contains $token)) { return $null }
    $s = $sessions.($token)
    $now = [DateTimeOffset]::Now.ToUnixTimeMilliseconds()
    if ($now -ge [int64]$s.expires) { return $null }
    return [string]$s.username
}

try {
    while ($true) {
        $context = $listener.GetContext()
        $request = $context.Request
        $response = $context.Response

        $localPath = $request.Url.LocalPath.TrimStart('/')
        if ([string]::IsNullOrWhiteSpace($localPath)) { $localPath = 'index.html' }
        $fullPath = Join-Path $root $localPath

        # ===== API: Auth =====
        if ($localPath -eq 'api/auth/register' -and $request.HttpMethod -eq 'POST') {
            $body = (New-Object IO.StreamReader($request.InputStream, $request.ContentEncoding)).ReadToEnd()
            $data = $null
            try { $data = $body | ConvertFrom-Json } catch {}
            $username = if ($data -and $data.username) { ([string]$data.username).Trim() } else { '' }
            $password = if ($data -and $data.password) { [string]$data.password } else { '' }
            if ([string]::IsNullOrWhiteSpace($username) -or [string]::IsNullOrWhiteSpace($password)) {
                $response.StatusCode = 400
                $bytes = [Text.Encoding]::UTF8.GetBytes('Bad Request')
                $response.ContentLength64 = $bytes.Length
                $response.OutputStream.Write($bytes, 0, $bytes.Length)
                $response.OutputStream.Close()
                continue
            }
            $users = Load-Json $usersFile
            if ($users.PSObject.Properties.Name -contains $username) {
                $response.StatusCode = 409
                $bytes = [Text.Encoding]::UTF8.GetBytes('Conflict')
                $response.ContentLength64 = $bytes.Length
                $response.OutputStream.Write($bytes, 0, $bytes.Length)
                $response.OutputStream.Close()
                continue
            }
            $salt = New-Salt
            $hash = Hash-Password -password $password -salt $salt
            $id = [Guid]::NewGuid().ToString()
            Set-ObjectProperty $users $username @{ id=$id; username=$username; salt=$salt; hash=$hash; role='user' }
            Save-Json $usersFile $users
            $response.StatusCode = 201
            $json = (@{ id=$id; username=$username; role='user'; ok=$true } | ConvertTo-Json -Compress)
            $bytes = [Text.Encoding]::UTF8.GetBytes($json)
            $response.ContentType = 'application/json'
            $response.ContentLength64 = $bytes.Length
            $response.OutputStream.Write($bytes, 0, $bytes.Length)
            $response.OutputStream.Close()
            continue
        }

        if ($localPath -eq 'api/auth/login' -and $request.HttpMethod -eq 'POST') {
            $body = (New-Object IO.StreamReader($request.InputStream, $request.ContentEncoding)).ReadToEnd()
            $data = $null
            try { $data = $body | ConvertFrom-Json } catch {}
            $username = if ($data -and $data.username) { ([string]$data.username).Trim() } else { '' }
            $password = if ($data -and $data.password) { [string]$data.password } else { '' }
            if ([string]::IsNullOrWhiteSpace($username) -or [string]::IsNullOrWhiteSpace($password)) { $response.StatusCode = 400; $response.OutputStream.Close(); continue }
            $users = Load-Json $usersFile
            if (-not ($users.PSObject.Properties.Name -contains $username)) { $response.StatusCode = 401; $response.OutputStream.Close(); continue }
            $u = $users.($username)
            if (-not (Verify-Password -password $password -salt ([string]$u.salt) -hash ([string]$u.hash))) { $response.StatusCode = 401; $response.OutputStream.Close(); continue }
            $token = Get-SessionToken
            $expires = [DateTimeOffset]::Now.AddDays(7).ToUnixTimeMilliseconds()
            $sessions = Load-Json $sessionsFile
            Set-ObjectProperty $sessions $token @{ user_id = $u.id; username = $u.username; expires = $expires }
            Save-Json $sessionsFile $sessions
            Set-Cookie -response $response -name 'eventix_session' -value $token -maxAgeSeconds (7*24*60*60)
            $response.StatusCode = 200
            $json = (@{ ok = $true; username = $u.username; role = if ($u.role) { [string]$u.role } else { 'user' } } | ConvertTo-Json -Compress)
            $bytes = [Text.Encoding]::UTF8.GetBytes($json)
            $response.ContentType = 'application/json'
            $response.ContentLength64 = $bytes.Length
            $response.OutputStream.Write($bytes, 0, $bytes.Length)
            $response.OutputStream.Close()
            continue
        }

        if ($localPath -eq 'api/auth/logout' -and $request.HttpMethod -eq 'POST') {
            $token = Read-Cookie -request $request -name 'eventix_session'
            if ($token) {
                $sessions = Load-Json $sessionsFile
                if ($sessions.PSObject.Properties.Name -contains $token) {
                    $sessions.PSObject.Properties.Remove($token) | Out-Null
                    Save-Json $sessionsFile $sessions
                }
                Set-Cookie -response $response -name 'eventix_session' -value '' -maxAgeSeconds 0
            }
            $response.StatusCode = 200
            $json = (@{ ok = $true } | ConvertTo-Json -Compress)
            $bytes = [Text.Encoding]::UTF8.GetBytes($json)
            $response.ContentType = 'application/json'
            $response.ContentLength64 = $bytes.Length
            $response.OutputStream.Write($bytes, 0, $bytes.Length)
            $response.OutputStream.Close()
            continue
        }

        if ($localPath -eq 'api/auth/me') {
            $token = Read-Cookie -request $request -name 'eventix_session'
            $sessions = Load-Json $sessionsFile
            $s = $null
            if ($token -and ($sessions.PSObject.Properties.Name -contains $token)) { $s = $sessions.($token) }
            $now = [DateTimeOffset]::Now.ToUnixTimeMilliseconds()
            if (-not $s -or $now -ge [int64]$s.expires) { $response.StatusCode = 401; $response.OutputStream.Close(); continue }
            $users = Load-Json $usersFile
            $u = $users.($s.username)
            $role = $u.role
            if (-not $role) { $role = 'user' }
            $json = (@{ username = $u.username; role = $role } | ConvertTo-Json -Compress)
            $bytes = [Text.Encoding]::UTF8.GetBytes($json)
            $response.ContentType = 'application/json'
            $response.ContentLength64 = $bytes.Length
            $response.OutputStream.Write($bytes, 0, $bytes.Length)
            $response.OutputStream.Close()
            continue
        }

        if ($localPath -eq 'api/plans' -and $request.HttpMethod -eq 'GET') {
            $username = Get-SessionUser -request $request
            if (-not $username) { $response.StatusCode = 401; $response.OutputStream.Close(); continue }
            $plansDb = Load-Json $plansFile
            $userPlans = @()
            if ($plansDb.PSObject.Properties.Name -contains $username) { $userPlans = @($plansDb.$username) }
            $list = @()
            foreach ($plan in @($userPlans | Sort-Object updated_at -Descending)) {
                $list += @{
                    id = [string]$plan.id
                    name = [string]$plan.name
                    event_name = [string]$plan.event_name
                    updated_at = [int64]$plan.updated_at
                }
            }
            $json = ConvertTo-JsonArrayText $list
            Write-JsonText $response $json
            continue
        }

        if ($localPath -eq 'api/plans' -and $request.HttpMethod -eq 'POST') {
            $username = Get-SessionUser -request $request
            if (-not $username) { $response.StatusCode = 401; $response.OutputStream.Close(); continue }
            $body = (New-Object IO.StreamReader($request.InputStream, $request.ContentEncoding)).ReadToEnd()
            $data = $null
            try { $data = $body | ConvertFrom-Json } catch {}
            if (-not $data -or -not $data.name -or -not $data.payload) { $response.StatusCode = 400; $response.OutputStream.Close(); continue }

            $plansDb = Load-Json $plansFile
            $userPlans = @()
            if ($plansDb.PSObject.Properties.Name -contains $username) { $userPlans = @($plansDb.$username) }

            $planId = if ($data.id) { [string]$data.id } else { [Guid]::NewGuid().ToString('N') }
            $updatedAt = [DateTimeOffset]::Now.ToUnixTimeMilliseconds()
            $planRecord = @{
                id = $planId
                name = [string]$data.name
                event_name = if ($data.event_name) { [string]$data.event_name } else { [string]$data.name }
                updated_at = $updatedAt
                payload = $data.payload
            }

            $nextPlans = @()
            $replaced = $false
            foreach ($plan in $userPlans) {
                if ([string]$plan.id -eq $planId) {
                    $nextPlans += $planRecord
                    $replaced = $true
                } else {
                    $nextPlans += $plan
                }
            }
            if (-not $replaced) {
                $nextPlans = @($planRecord) + @($nextPlans)
            }
            Set-ObjectProperty $plansDb $username @($nextPlans)
            Save-Json $plansFile $plansDb

            $json = (@{
                id = $planId
                name = [string]$planRecord.name
                event_name = [string]$planRecord.event_name
                updated_at = $updatedAt
            } | ConvertTo-Json -Compress)
            $bytes = [Text.Encoding]::UTF8.GetBytes($json)
            $response.ContentType = 'application/json'
            $response.ContentLength64 = $bytes.Length
            $response.OutputStream.Write($bytes, 0, $bytes.Length)
            $response.OutputStream.Close()
            continue
        }

        if ($localPath -like 'api/plans/*' -and $request.HttpMethod -eq 'GET') {
            $username = Get-SessionUser -request $request
            if (-not $username) { $response.StatusCode = 401; $response.OutputStream.Close(); continue }
            $parts = $localPath -split '/'
            $planId = $parts[2]
            if (-not $planId) { $response.StatusCode = 400; $response.OutputStream.Close(); continue }
            $plansDb = Load-Json $plansFile
            $userPlans = @()
            if ($plansDb.PSObject.Properties.Name -contains $username) { $userPlans = @($plansDb.$username) }
            $planFound = $null
            foreach ($plan in $userPlans) {
                if ([string]$plan.id -eq $planId) { $planFound = $plan; break }
            }
            if (-not $planFound) { $response.StatusCode = 404; $response.OutputStream.Close(); continue }
            $json = ($planFound | ConvertTo-Json -Depth 20 -Compress)
            $bytes = [Text.Encoding]::UTF8.GetBytes($json)
            $response.ContentType = 'application/json'
            $response.ContentLength64 = $bytes.Length
            $response.OutputStream.Write($bytes, 0, $bytes.Length)
            $response.OutputStream.Close()
            continue
        }

        if ($localPath -like 'api/plans/*' -and $request.HttpMethod -eq 'DELETE') {
            $username = Get-SessionUser -request $request
            if (-not $username) { $response.StatusCode = 401; $response.OutputStream.Close(); continue }
            $parts = $localPath -split '/'
            $planId = $parts[2]
            if (-not $planId) { $response.StatusCode = 400; $response.OutputStream.Close(); continue }
            $plansDb = Load-Json $plansFile
            $userPlans = @()
            if ($plansDb.PSObject.Properties.Name -contains $username) { $userPlans = @($plansDb.$username) }
            $nextPlans = @()
            $removed = $false
            foreach ($plan in $userPlans) {
                if ([string]$plan.id -eq $planId) {
                    $removed = $true
                } else {
                    $nextPlans += $plan
                }
            }
            if (-not $removed) { $response.StatusCode = 404; $response.OutputStream.Close(); continue }
            Set-ObjectProperty $plansDb $username @($nextPlans)
            Save-Json $plansFile $plansDb
            $response.StatusCode = 204
            $response.OutputStream.Close()
            continue
        }

        # ===== API: Vendors Search (requiere sesión iniciada) =====
        if ($localPath -eq 'api/vendors/search' -and $request.HttpMethod -eq 'POST') {
            $username = Get-SessionUser -request $request
            if (-not $username) { $response.StatusCode = 401; $response.OutputStream.Close(); continue }
            $body = (New-Object IO.StreamReader($request.InputStream, $request.ContentEncoding)).ReadToEnd()
            $data = $null
            try { $data = $body | ConvertFrom-Json } catch {}
            $queries = @()
            if ($data -and $data.queries) { $queries = @($data.queries) }
            $location = ''
            if ($data -and $data.location) { $location = [string]$data.location }
            $categories = @()
            if ($data -and $data.categories) { $categories = @($data.categories) }
            $provider = 'links'
            if ($data -and $data.provider) { $provider = [string]$data.provider }

            function Build-SearchLinks([string]$q) {
                $enc = [System.Web.HttpUtility]::UrlEncode($q)
                $results = @()
                $results += @{ title = "Google"; url = "https://www.google.com/search?q=$enc" }
                $results += @{ title = "Google Maps"; url = "https://www.google.com/maps/search/$enc" }
                $results += @{ title = "DuckDuckGo"; url = "https://duckduckgo.com/?q=$enc" }
                $results += @{ title = "Bing"; url = "https://www.bing.com/search?q=$enc" }
                return $results
            }

            $groups = @()
            # Dataset simple de sugerencias locales por ciudad y categoría
            function Normalize([string]$s) {
                if (-not $s) { return '' }
                $t = $s.ToLower()
                $repl = @{ 'á'='a'; 'é'='e'; 'í'='i'; 'ó'='o'; 'ú'='u'; 'ñ'='n' }
                foreach ($k in $repl.Keys) { $t = $t.Replace($k, $repl[$k]) }
                return $t.Trim()
            }
            $city = Normalize $location
            $vendorsByCity = @{
                'madrid' = @{
                    'decoracion'=@('Ambientarte Madrid','Eventos Deco Madrid','Señalética Centro');
                    'catering'=@('Catering Madrid Norte','Sabores de Madrid','La Mesa de Chamberí');
                    'audiovisual'=@('AV Madrid Pro','Luz&Sonido Centro','Pantallas Gran Vía');
                    'seguridad'=@('SegurEvent Madrid','Vallas Capital','Guardianes Centro');
                    'transporte'=@('LogiMadrid','Transportes Centro','Carga Exprés Madrid');
                    'otros'=@('Permisos Madrid','Licencias Ciudad','Imprevistos Capital')
                };
                'barcelona' = @{
                    'decoracion'=@('Deco BCN','Ambient Events Barcelona','Senyalètica Pro');
                    'catering'=@('Càtering Barcelona','Sabors del Born','Taula & Vi');
                    'audiovisual'=@('AV Barcelona','Llum&So','Pantalles BCN');
                    'seguridad'=@('SegurEvent BCN','Vallats Ràpids','Guardies Eixample');
                    'transporte'=@('LogiBCN','Transports Ciutat','Càrrega Exprés');
                    'otros'=@('Permisos BCN','Llicències Ciutat','Imprevistos BCN')
                };
                'valencia' = @{
                    'decoracion'=@('Deco València','Ambient Turia','Senyalètica VLC');
                    'catering'=@('Catering València','Sabors Turia','Taula & Vi VLC');
                    'audiovisual'=@('AV Turia','Llum&So VLC','Pantalles València');
                    'seguridad'=@('SegurEvent VLC','Valles Ràpids','Guardies Turia');
                    'transporte'=@('LogiVLC','Transports Turia','Càrrega Exprés VLC');
                    'otros'=@('Permisos VLC','Llicències Turia','Imprevistos València')
                };
                'sevilla' = @{
                    'decoracion'=@('Deco Sevilla','Ambiente Triana','Señalética Hispalense');
                    'catering'=@('Catering Sevilla','Sabores del Sur','La Mesa del Arenal');
                    'audiovisual'=@('AV Sevilla','Luz&Sonido Sur','Pantallas Hispalense');
                    'seguridad'=@('SegurEvent Sevilla','Vallas Sur','Guardianes Triana');
                    'transporte'=@('LogiSevilla','Transportes Sur','Carga Exprés Sevilla');
                    'otros'=@('Permisos Sevilla','Licencias Sur','Imprevistos Hispalense')
                };
                'zaragoza' = @{
                    'decoracion'=@('Deco Zaragoza','Ambientarte Ebro','Señalética Pilar');
                    'catering'=@('Catering Zaragoza','Sabores del Ebro','La Mesa de la Aljafería');
                    'audiovisual'=@('AV Zaragoza','Luz&Sonido Ebro','Pantallas Zaragoza');
                    'seguridad'=@('SegurEvent Zaragoza','Vallas Ebro','Guardianes Pilar');
                    'transporte'=@('LogiZaragoza','Transportes Ebro','Carga Exprés Zaragoza');
                    'otros'=@('Permisos Zaragoza','Licencias Ebro','Imprevistos Pilar')
                };
                'málaga' = @{
                    'decoracion'=@('Deco Málaga','Ambientarte Costa','Señalética Soho');
                    'catering'=@('Catering Málaga','Sabores de la Costa','La Mesa del Soho');
                    'audiovisual'=@('AV Málaga','Luz&Sonido Costa','Pantallas Málaga');
                    'seguridad'=@('SegurEvent Málaga','Vallas Costa','Guardianes Centro');
                    'transporte'=@('LogiMálaga','Transportes Costa','Carga Exprés Málaga');
                    'otros'=@('Permisos Málaga','Licencias Costa','Imprevistos Soho')
                };
                'murcia' = @{
                    'decoracion'=@('Deco Murcia','Ambientarte Segura','Señalética Murcia');
                    'catering'=@('Catering Murcia','Sabores del Segura','La Mesa de Murcia');
                    'audiovisual'=@('AV Murcia','Luz&Sonido Segura','Pantallas Murcia');
                    'seguridad'=@('SegurEvent Murcia','Vallas Segura','Guardianes Centro');
                    'transporte'=@('LogiMurcia','Transportes Segura','Carga Exprés Murcia');
                    'otros'=@('Permisos Murcia','Licencias Segura','Imprevistos Murcia')
                };
                'bilbao' = @{
                    'decoracion'=@('Deco Bilbao','Ambientarte Nervión','Señalética Ensanche');
                    'catering'=@('Catering Bilbao','Sabores del Norte','La Mesa de Indautxu');
                    'audiovisual'=@('AV Bilbao','Luz&Sonido Nervión','Pantallas Bilbao');
                    'seguridad'=@('SegurEvent Bilbao','Vallas Norte','Guardianes Ensanche');
                    'transporte'=@('LogiBilbao','Transportes Norte','Carga Exprés Bilbao');
                    'otros'=@('Permisos Bilbao','Licencias Norte','Imprevistos Bilbao')
                };
                'alicante' = @{
                    'decoracion'=@('Deco Alicante','Ambientarte Costa Blanca','Señalética Lucentum');
                    'catering'=@('Catering Alicante','Sabores de la Costa Blanca','La Mesa de Lucentum');
                    'audiovisual'=@('AV Alicante','Luz&Sonido Costa Blanca','Pantallas Alicante');
                    'seguridad'=@('SegurEvent Alicante','Vallas Costa Blanca','Guardianes Centro');
                    'transporte'=@('LogiAlicante','Transportes Costa Blanca','Carga Exprés Alicante');
                    'otros'=@('Permisos Alicante','Licencias Costa Blanca','Imprevistos Lucentum')
                };
                'córdoba' = @{
                    'decoracion'=@('Deco Córdoba','Ambientarte Mezquita','Señalética Judería');
                    'catering'=@('Catering Córdoba','Sabores del Guadalquivir','La Mesa de la Judería');
                    'audiovisual'=@('AV Córdoba','Luz&Sonido Guadalquivir','Pantallas Córdoba');
                    'seguridad'=@('SegurEvent Córdoba','Vallas Guadalquivir','Guardianes Centro');
                    'transporte'=@('LogiCórdoba','Transportes Guadalquivir','Carga Exprés Córdoba');
                    'otros'=@('Permisos Córdoba','Licencias Guadalquivir','Imprevistos Córdoba')
                };
                'valladolid' = @{
                    'decoracion'=@('Deco Valladolid','Ambientarte Pisuerga','Señalética Centro');
                    'catering'=@('Catering Valladolid','Sabores del Pisuerga','La Mesa de Valladolid');
                    'audiovisual'=@('AV Valladolid','Luz&Sonido Pisuerga','Pantallas Valladolid');
                    'seguridad'=@('SegurEvent Valladolid','Vallas Pisuerga','Guardianes Centro');
                    'transporte'=@('LogiValladolid','Transportes Pisuerga','Carga Exprés Valladolid');
                    'otros'=@('Permisos Valladolid','Licencias Pisuerga','Imprevistos Valladolid')
                };
                'vigo' = @{
                    'decoracion'=@('Deco Vigo','Ambientarte Rías','Señalética Casco Vello');
                    'catering'=@('Catering Vigo','Sabores das Rías','A Mesa do Berbés');
                    'audiovisual'=@('AV Vigo','Luz&Son Son Atlántico','Pantallas Vigo');
                    'seguridad'=@('SegurEvent Vigo','Valos Rías','Garda Atlántico');
                    'transporte'=@('LogiVigo','Transportes Atlántico','Carga Exprés Vigo');
                    'otros'=@('Permisos Vigo','Licenzas Atlántico','Imprevistos Vigo')
                };
                'gijón' = @{
                    'decoracion'=@('Deco Gijón','Ambientarte Cimavilla','Señalética Atlántica');
                    'catering'=@('Catering Gijón','Sabores de Asturias','La Mesa de Cimavilla');
                    'audiovisual'=@('AV Gijón','Luz&Sonido Atlántico','Pantallas Gijón');
                    'seguridad'=@('SegurEvent Gijón','Vallas Atlántico','Guardianes Centro');
                    'transporte'=@('LogiGijón','Transportes Atlántico','Carga Exprés Gijón');
                    'otros'=@('Permisos Gijón','Licencias Atlántico','Imprevistos Gijón')
                }
            }

            function Build-GenericCityVendorNames([string[]]$categories, [string]$location) {
                $resGroups = @()
                foreach ($cat in $categories) {
                    $names = @()
                    switch ($cat) {
                        'catering' { $names = @("Catering $location","Sabores de $location","La Mesa de $location") }
                        'decoracion' { $names = @("Deco $location","Ambientarte $location","Señalética $location") }
                        'audiovisual' { $names = @("AV $location Pro","Luz&Sonido $location","Pantallas $location") }
                        'seguridad' { $names = @("SegurEvent $location","Vallas $location","Guardianes $location") }
                        'transporte' { $names = @("Transportes $location","Logística $location","Carga Exprés $location") }
                        default { $names = @("Permisos $location","Licencias $location","Imprevistos $location") }
                    }
                    $results = @()
                    foreach ($n in $names) {
                        $enc = [System.Web.HttpUtility]::UrlEncode($n)
                        $results += @{ title = $n; url = "https://www.google.com/search?q=$enc" }
                    }
                    $resGroups += @{ query = "Sugerencias locales: $cat en $location"; results = $results }
                }
                return ,$resGroups
            }

            # Sugerencias locales (dataset ciudades conocidas o generador dinámico)
            if ($city) {
                # Si no hay categorías, intenta inferir desde queries
                if (-not $categories -or $categories.Count -eq 0) {
                    $categories = @()
                    foreach ($q in $queries) {
                        $qnorm = (Normalize $q)
                        if ($qnorm -match 'catering') { $categories += 'catering' }
                        if ($qnorm -match 'decor') { $categories += 'decoracion' }
                        if ($qnorm -match 'sonido|luces|pantallas|audiovisual') { $categories += 'audiovisual' }
                        if ($qnorm -match 'seguridad|vallas') { $categories += 'seguridad' }
                        if ($qnorm -match 'transporte|logistica') { $categories += 'transporte' }
                        if ($qnorm -match 'licencia|permiso') { $categories += 'otros' }
                    }
                    $categories = @([System.Linq.Enumerable]::Distinct([System.Collections.Generic.List[string]]$categories))
                }
                if ($vendorsByCity.ContainsKey($city)) {
                    $cityVendors = $vendorsByCity.$city
                    foreach ($cat in $categories) {
                        if ($cityVendors.ContainsKey($cat)) {
                            $names = $cityVendors.$cat
                            $res = @()
                            foreach ($n in $names) {
                                $enc = [System.Web.HttpUtility]::UrlEncode("$n $location")
                                $res += @{ title = $n; url = "https://www.google.com/search?q=$enc" }
                            }
                            $groups += @{ query = "Sugerencias locales: $cat en $location"; results = $res }
                        }
                    }
                } else {
                    $genGroups = Build-GenericCityVendorNames -categories $categories -location $location
                    foreach ($g in $genGroups) { $groups += $g }
                }
            }

            foreach ($q in $queries) {
                $res = Build-SearchLinks -q ([string]$q)
                $groups += @{ query = $q; results = $res }
            }
            $jsonOut = ConvertTo-JsonArrayText $groups
            Write-JsonText $response $jsonOut
            continue
        }

        # ===== Gateo de páginas protegidas por login =====
        if ((($localPath -eq 'marketing.html') -or ($localPath -eq 'planificacion.html') -or ($localPath -eq 'mis-eventos.html'))) {
            $username = Get-SessionUser -request $request
            if (-not $username) { 
                $response.StatusCode = 302
                $response.AddHeader('Location', '/login.html?next=/' + $localPath)
                $response.OutputStream.Close()
                continue 
            }
        }

        # ===== Static files =====
        if ($localPath -match '\.\.' ) { $response.StatusCode = 400; $response.OutputStream.Close(); continue }
        if (Test-Path $fullPath) {
            $bytes = [System.IO.File]::ReadAllBytes($fullPath)
            $response.ContentType = Get-ContentType $fullPath
            $response.ContentLength64 = $bytes.Length
            $response.OutputStream.Write($bytes, 0, $bytes.Length)
        } else {
            $response.StatusCode = 404
            $bytes = [System.Text.Encoding]::UTF8.GetBytes("Not Found: $localPath")
            $response.ContentLength64 = $bytes.Length
            $response.OutputStream.Write($bytes, 0, $bytes.Length)
        }
        $response.OutputStream.Close()
    }
}
finally {
    if ($listener -and $listener.IsListening) { $listener.Stop() }
    if ($listener) { $listener.Close() }
}
