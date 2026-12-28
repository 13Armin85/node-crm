# Restart only the CRM backend and verify the actual API served through IIS.
#Requires -RunAsAdministrator
$ErrorActionPreference = 'Stop'
$crmBackend = Get-Service -Name 'NodeCRMBackend' -ErrorAction Stop
Restart-Service -InputObject $crmBackend -ErrorAction Stop
$crmBackend.WaitForStatus([System.ServiceProcess.ServiceControllerStatus]::Running, [TimeSpan]::FromSeconds(30))
$crmHealthy = $false
for ($crmAttempt = 0; $crmAttempt -lt 20; $crmAttempt++) {
    try {
        $crmResponse = Invoke-WebRequest -Uri 'http://127.0.0.1:5001/' -UseBasicParsing -TimeoutSec 2
        if ($crmResponse.StatusCode -eq 200) { $crmHealthy = $true; break }
    } catch { Start-Sleep -Seconds 1 }
}
if (-not $crmHealthy) { throw 'CRM backend did not become ready after restart.' }
$crmCheck = Join-Path $PSScriptRoot 'check-dashboard-sales.cjs'
$crmNode = (Get-Command node -ErrorAction Stop).Source
$crmSavedPreference = $ErrorActionPreference
try {
    $ErrorActionPreference = 'Continue'
    & $crmNode $crmCheck
    $crmVerificationExit = $LASTEXITCODE
} finally { $ErrorActionPreference = $crmSavedPreference }
if ($crmVerificationExit -ne 0) { throw 'Dashboard sales verification failed.' }
Write-Output 'CRM backend restarted; dashboard sales verified through the live API and IIS.'
