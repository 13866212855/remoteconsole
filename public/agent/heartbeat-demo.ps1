<#
.SYNOPSIS
  校园远程协助控制台 - 透明 Agent 心跳演示脚本

.DESCRIPTION
  该脚本只向控制台发送设备心跳并显示待处理任务数量。
  它不会下载、安装或执行任何远程任务，适合用于验证设备接入码和内网连通性。
  生产环境请使用经过代码签名、具备设备密钥、最小权限和完整审计的正式 Agent。

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File .\heartbeat-demo.ps1 -ServerUrl "https://support.school.local" -EnrollmentCode "EN-310001"
#>

param(
  [string]$ServerUrl = "http://localhost:3000",

  [Parameter(Mandatory = $true)]
  [string]$EnrollmentCode,

  [int]$IntervalSeconds = 60
)

$ErrorActionPreference = "Stop"

Write-Host "==========================================================" -ForegroundColor Cyan
Write-Host " 校园远程协助控制台 · 透明心跳演示" -ForegroundColor Cyan
Write-Host " 仅上报在线状态，不执行远程命令" -ForegroundColor Cyan
Write-Host "==========================================================" -ForegroundColor Cyan
Write-Host "服务器: $ServerUrl"
Write-Host "接入码: $EnrollmentCode"
Write-Host "按 Ctrl+C 停止。`n"

while ($true) {
  $payload = @{
    enrollmentCode = $EnrollmentCode
    agentVersion   = "heartbeat-demo-1.0"
  } | ConvertTo-Json

  try {
    $response = Invoke-RestMethod `
      -Method Post `
      -Uri "$ServerUrl/api/agent/heartbeat" `
      -ContentType "application/json; charset=utf-8" `
      -Body $payload

    $pendingCount = 0
    if ($response.pendingJobs) {
      $pendingCount = @($response.pendingJobs).Count
    }

    Write-Host (
      "[{0}] {1} 心跳成功，状态={2}，待处理任务={3}" -f
      (Get-Date -Format "yyyy-MM-dd HH:mm:ss"),
      $response.device.name,
      $response.device.status,
      $pendingCount
    ) -ForegroundColor Green
  }
  catch {
    Write-Warning ("心跳失败: {0}" -f $_.Exception.Message)
  }

  Start-Sleep -Seconds $IntervalSeconds
}
