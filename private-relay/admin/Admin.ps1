$ErrorActionPreference='Stop'
$manage=Join-Path $PSScriptRoot 'manage.ps1'
$states=@{pending='待使用';bound='已绑定';revoked='已撤销';expired='已过期'}
function Show-RelayMembers {
    $members=@(& $manage list)
    $active=@($members|Where-Object {$_.Status -in @('pending','bound')})
    if(!$active.Count){Write-Host '没有待使用或已绑定的邀请。';return}
    $active|ForEach-Object{
        [PSCustomObject]@{编号=$_.Id;成员=$_.Name;授权=$states[$_.Status];主机尾号=$_.HostSuffix;'KiB/s'=$_.KiBps;
        '上传 MiB'=[math]::Round($_.Uploaded/1MB,2);'下载 MiB'=[math]::Round($_.Downloaded/1MB,2);
        '邀请过期时间'=$_.InviteExpires}
    }|Format-Table -AutoSize|Out-Host
}
function Start-RelayMenu {
    Write-Host 'Oh My Paseo  ·  中继管理'
    Write-Host "$($env:OMP_RELAY_HOST):443    仅管理员使用，勿转发此工具。"
    Show-RelayMembers
    while($true){
        Write-Host ''
        Write-Host '1  生成邀请     2  查看流量     3  调整限速     4  撤销授权     0  退出'
        $choice=Read-Host '选择'
        try {
            switch ($choice){
                '0' {return}
                '1' {
                    $label=Read-Host '备注（1 到 32 位英文、数字、下划线或短横线）'
                    $issued=& $manage issue -Label $label
                    Write-Host "编号 $($issued.Id)    每台主机合计 1024 KiB/s    首次绑定截止 $($issued.Expires)"
                    Write-Host '下方邀请码只显示一次。请单独发给一人，不要发送手机配对码。'
                    Write-Host $issued.Code -ForegroundColor Cyan
                    $issued=$null
                }
                '2' {Show-RelayMembers}
                '3' {
                    $id=[int](Read-Host '成员编号')
                    $rate=[int](Read-Host '上下行合计 KiB/s（16 到 102400）')
                    $null=& $manage limit -Id $id -KiB $rate
                    Write-Host "编号 $id 已调整为 $rate KiB/s。"
                }
                '4' {
                    $id=[int](Read-Host '要撤销的编号')
                    $row=@(& $manage list|Where-Object {$_.Id -eq $id -and $_.Status -in @('pending','bound')})
                    if($row.Count -ne 1){Write-Host '未找到有效邀请。';continue}
                    if((Read-Host "这会断开 $($row[0].Name) 的中继。重新输入编号 $id 确认") -ceq "$id"){
                        $null=& $manage revoke -Id $id
                        Write-Host '已撤销。再次接入需要新的邀请码。'
                    }
                }
                default {Write-Host '请输入 0 到 4。'}
            }
        }catch{Write-Host '操作未确认。请检查输入、网络及阿里云 CLI 配置，再查看列表。' -ForegroundColor Yellow}
    }
}
try { Start-RelayMenu }catch{ Write-Host '无法获取授权列表，请检查网络和阿里云 CLI 登录。' -ForegroundColor Yellow; exit 1 }
