[CmdletBinding()]
param(
    [ValidateSet('list','issue','limit','revoke')][string]$Action='list',
    [ValidatePattern('^[a-zA-Z0-9_-]{1,32}$')][string]$Label,
    [ValidateRange(1,2147483647)][int]$Id,
    [ValidateRange(16,102400)][int]$KiB=1024,
    [ValidateRange(1,168)][int]$Hours=24,
    [string]$Aliyun
)
$ErrorActionPreference='Stop'
if (!$Aliyun) {
    $Aliyun=Join-Path $PSScriptRoot 'cli\aliyun.exe'
    if (!(Test-Path -LiteralPath $Aliyun)) { $Aliyun=(Get-Command aliyun.exe -ErrorAction Stop).Source }
}
$ali=$Aliyun
if ($Action -eq 'issue' -and !$Label) {throw 'Provide a label (letters, digits, hyphen or underscore).'}
if ($Action -in @('revoke','limit') -and !$Id) {throw 'Provide a member ID.'}
$reg=$env:OMP_RELAY_REGION
$domain=$env:OMP_RELAY_HOST
if (!$reg -or $reg -cnotmatch '\A[a-z][a-z0-9-]{1,62}\z') {throw 'Set OMP_RELAY_REGION to the ECS region.'}
if (!$domain -or $domain -notmatch '\A(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}\z') {throw 'Set OMP_RELAY_HOST to the relay DNS name.'}
$addresses=@([Net.Dns]::GetHostAddresses($domain)|Where-Object AddressFamily -eq 'InterNetwork')
if ($addresses.Count -ne 1) {throw 'Expected exactly one relay IPv4 address.'}
$ip=$addresses[0].IPAddressToString
$instances=(& $ali ecs DescribeInstances --RegionId $reg --PageSize 100 |Out-String|ConvertFrom-Json).Instances.Instance
$chosen=@($instances|Where-Object {$_.Status -eq 'Running' -and ($_.PublicIpAddress.IpAddress -contains $ip -or $_.EipAddress.IpAddress -eq $ip)})
if(!$ip -or $chosen.Count -ne 1){throw "No unique ECS host for requested domain"}
$ecsId=$chosen[0].InstanceId
function Invoke-RelayOps([string]$script) {
 $enc=[Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes(($script -replace "\r","")))
 $reply=& $ali ecs RunCommand --RegionId $reg --Type RunShellScript --InstanceId.1 $ecsId --Name OhMyPaseo-Management --Timeout 90 --CommandContent $enc --ContentEncoding Base64 |Out-String|ConvertFrom-Json
 if(!$reply.InvokeId){throw 'ECS RunCommand failed'}
 for($i=0;$i -lt 36;$i++){
 Start-Sleep -Milliseconds 1500
 $output=& $ali ecs DescribeInvocationResults --RegionId $reg --InvokeId $reply.InvokeId --InstanceId $ecsId |Out-String|ConvertFrom-Json
 $state=$output.Invocation.InvocationResults.InvocationResult|Select-Object -First 1
 if($state.InvocationStatus -in @('Success','Failed','Stopped','Timeout','Finished','PartialFailed') -or $state.InvokeRecordStatus -in @('Finished','Failed','Stopped','Timeout','Success')){
 [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($state.Output))
 if($state.ExitCode -ne 0){throw "Remote command exited $($state.ExitCode)"}
 return
 }
 }
 throw 'ECS poll timeout'
}

# Cloud Assistant retains command history. Only send a digest to ECS.
$cmd='runuser -u omp-relay -- /usr/bin/python3 -IB /opt/omp-relay/gateway.py '
switch($Action){
  'list' { $cmd+='list' }
  'issue' {
    $bytes=New-Object byte[] 24
    $rng=[Security.Cryptography.RandomNumberGenerator]::Create()
    try {$rng.GetBytes($bytes)} finally {$rng.Dispose()}
    $invite='omp_'+[Convert]::ToBase64String($bytes).Replace('+','-').Replace('/','_')
    $sha=[Security.Cryptography.SHA256]::Create()
    try {$hash=[BitConverter]::ToString($sha.ComputeHash([Text.Encoding]::ASCII.GetBytes($invite))).Replace('-','').ToLowerInvariant()} finally {$sha.Dispose()}
    $cmd+="issue --hash $hash --kib $KiB --hours $Hours -- $Label"
  }
  'limit' { $cmd+="limit $Id $KiB" }
  'revoke' { $cmd+="revoke $Id" }
}
$json=Invoke-RelayOps $cmd
$result=$json|ConvertFrom-Json
if($Action -eq 'list'){
  foreach($row in $result) {
    [PSCustomObject]@{Id=$row.id;Name=$row.label;Status=$row.state;HostSuffix=$row.host;KiBps=$row.kib;Uploaded=$row.sent;Downloaded=$row.received;InviteExpires=if($row.state -eq 'pending'){[DateTimeOffset]::FromUnixTimeSeconds($row.expires).LocalDateTime}else{$null}}
  }
}elseif($Action -eq 'issue'){
  if(!$result.id){throw 'No invite issued'}
  [PSCustomObject]@{Id=$result.id;Name=$Label;Endpoint="$($domain):443";Code=$invite;Expires=[DateTimeOffset]::FromUnixTimeSeconds($result.expires).LocalDateTime}
}else{$result}
