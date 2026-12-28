# Publish the API and client together, and verify the actual IIS endpoint.
param(
    [Parameter(Mandatory=$true)][string]$ReleaseDirectory,
    [string]$Origin = 'https://37.148.206.74',
    [switch]$OptimizeStaticCompression
)
$ErrorActionPreference = 'Stop'
function Invoke-CrmVerification {
    param([string]$Script, [string[]]$NodeArguments = @())
    Get-Command node -ErrorAction Stop | Out-Null
    $crmSavedPreference = $ErrorActionPreference
    try {
        # Native dependency warnings on stderr must not masquerade as a failed
        # verifier in Windows PowerShell; actual nonzero exits still stop release.
        $ErrorActionPreference = 'Continue'
        & node $Script @NodeArguments
        $crmVerifierExit = $LASTEXITCODE
    } finally { $ErrorActionPreference = $crmSavedPreference }
    if ($crmVerifierExit -ne 0) { throw "Verification failed: $(Split-Path -Leaf $Script)" }
}
$crmRelease = [System.IO.Path]::GetFullPath($ReleaseDirectory)
$crmVerify = Join-Path $PSScriptRoot 'check-published-crm.cjs'
& (Join-Path $PSScriptRoot 'deploy-client-build.ps1') -ReleaseDirectory $crmRelease -ValidateOnly
$crmService = Get-Service -Name 'NodeCRMBackend'
Restart-Service -InputObject $crmService
$crmService.WaitForStatus([System.ServiceProcess.ServiceControllerStatus]::Running, [TimeSpan]::FromSeconds(30))
Invoke-CrmVerification -Script $crmVerify -NodeArguments @('--backend-only')
Invoke-CrmVerification -Script (Join-Path $PSScriptRoot 'check-dashboard-sales.cjs')
if ($OptimizeStaticCompression) { & (Join-Path $PSScriptRoot 'enable-crm-static-compression.ps1') }
& (Join-Path $PSScriptRoot 'deploy-client-build.ps1') -ReleaseDirectory $crmRelease
Invoke-CrmVerification -Script (Join-Path $PSScriptRoot 'warm-client-assets.cjs') -NodeArguments @('--origin', $Origin, '--release-dir', $crmRelease)
Invoke-CrmVerification -Script $crmVerify -NodeArguments @('--origin', $Origin, '--release-dir', $crmRelease)
Write-Output 'Published and verified both NodeCRMBackend and the complete client release.'
