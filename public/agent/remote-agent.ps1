<#
.SYNOPSIS
  校园远程协助控制台 - Windows 远程控制 Agent

.DESCRIPTION
  在【已授权】的客户机上运行：定时心跳、领取并执行控制台下发的任务
  （屏幕截图、鼠标点击、键盘输入、组合热键、命令执行），并把结果回传控制台。

  ★ 合规与安全声明 ★
  1. 仅可在你本人管理、且使用者已知情同意的电脑上运行；不得用于未授权监控。
  2. 控制台必须使用 HTTPS（自签证书亦可），本脚本默认跳过证书校验以适配内网自签环境。
  3. 生产环境应增加设备密钥、任务签名、白名单命令与完整审计；本脚本为内网原型。
  4. 命令执行任务默认关闭，需显式传入 -AllowExec 才启用，防止误用。

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File .\remote-agent.ps1 `
    -ServerUrl "https://192.168.16.3:7909" -EnrollmentCode "EN-310011" -AllowExec

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File .\remote-agent.ps1 `
    -ServerUrl "https://192.168.16.3:7909" -EnrollmentCode "EN-310011" -PollSeconds 1 -ScreenshotSeconds 3
#>

param(
  [Parameter(Mandatory = $true)]
  [string]$ServerUrl,

  [Parameter(Mandatory = $true)]
  [string]$EnrollmentCode,

  [int]$PollSeconds = 1,

  [int]$ScreenshotSeconds = 3,

  [switch]$AllowExec,

  [string]$AgentVersion = "remote-agent-1.0"
)

$ErrorActionPreference = "Stop"

# 内网自签 HTTPS：跳过证书校验
try {
  [System.Net.ServicePointManager]::ServerCertificateValidationCallback = { $true }
} catch {
  Write-Warning "无法设置证书回调：$($_.Exception.Message)"
}
[System.Net.ServicePointManager]::SecurityProtocol = [System.Net.SecurityProtocolType]::Tls12

$ServerUrl = $ServerUrl.TrimEnd('/')

# 加载鼠标/键盘/截图所需的 .NET 类型
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing

Add-Type @"
using System;
using System.Runtime.InteropServices;
public class WinInput {
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int X, int Y);
  [DllImport("user32.dll")] public static extern void mouse_event(uint dwFlags, uint dx, uint dy, uint cButtons, UIntPtr dwExtraInfo);
  public const uint LEFTDOWN = 0x0002, LEFTUP = 0x0004, RIGHTDOWN = 0x0008, RIGHTUP = 0x0010;
  [DllImport("user32.dll")] public static extern bool GetCursorPos(out POINT lpPoint);
  public struct POINT { public int X; public int Y; }
}
"@

Write-Host "==========================================================" -ForegroundColor Cyan
Write-Host " 校园远程协助控制台 · Windows 远程控制 Agent" -ForegroundColor Cyan
Write-Host " 仅在已授权设备上运行，请勿用于未授权监控" -ForegroundColor Yellow
Write-Host "==========================================================" -ForegroundColor Cyan
Write-Host "服务器      : $ServerUrl"
Write-Host "接入码      : $EnrollmentCode"
Write-Host "命令执行    : $(if ($AllowExec) {'已启用 (-AllowExec)'} else {'已禁用'})"
Write-Host "按 Ctrl+C 停止。`n"

function Invoke-Api {
  param(
    [Parameter(Mandatory = $true)][string]$Path,
    [Parameter(Mandatory = $true)][string]$Method,
    [object]$Body
  )
  $args = @{
    Method      = $Method
    Uri         = "$ServerUrl$Path"
    ContentType = "application/json; charset=utf-8"
    TimeoutSec  = 20
  }
  if ($null -ne $Body) {
    $args.Body = ($Body | ConvertTo-Json -Depth 20 -Compress)
  }
  return Invoke-RestMethod @args
}

function Send-Screenshot {
  try {
    $bounds = [System.Windows.Forms.SystemInformation]::VirtualScreen
    $bmp = New-Object System.Drawing.Bitmap($bounds.Width, $bounds.Height)
    $graphics = [System.Drawing.Graphics]::FromImage($bmp)
    $graphics.CopyFromScreen($bounds.X, $bounds.Y, 0, 0, $bmp.Size)

    # 缩放到最长边 1280，转 JPEG，控制体积便于传输
    $maxEdge = 1280
    $scale = [Math]::Min(1, $maxEdge / [Math]::Max($bmp.Width, $bmp.Height))
    $w = [Math]::Max(1, [int]($bmp.Width * $scale))
    $h = [Math]::Max(1, [int]($bmp.Height * $scale))
    $resized = New-Object System.Drawing.Bitmap($w, $h)
    $g2 = [System.Drawing.Graphics]::FromImage($resized)
    $g2.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
    $g2.DrawImage($bmp, 0, 0, $w, $h)

    $ms = New-Object System.IO.MemoryStream
    $resized.Save($ms, [System.Drawing.Imaging.ImageFormat]::Jpeg)
    $base64 = [Convert]::ToBase64String($ms.ToArray())

    $g2.Dispose(); $graphics.Dispose(); $bmp.Dispose(); $resized.Dispose(); $ms.Dispose()

    Invoke-Api -Path "/api/agent/screen" -Method "POST" -Body @{
      enrollmentCode = $EnrollmentCode
      imageBase64    = $base64
      screenWidth    = $bounds.Width
      screenHeight   = $bounds.Height
    } | Out-Null
    return $true
  } catch {
    Write-Warning "截图上传失败: $($_.Exception.Message)"
    return $false
  }
}

function Convert-Point {
  param($payload, $actualW, $actualH)
  $px = [double]$payload.x
  $py = [double]$payload.y
  $sw = [double]$payload.screenWidth
  $sh = [double]$payload.screenHeight
  if ($sw -gt 0 -and $sh -gt 0 -and $actualW -gt 0 -and $actualH -gt 0) {
    $px = $px * $actualW / $sw
    $py = $py * $actualH / $sh
  }
  return @{ X = [int]$px; Y = [int]$py }
}

function Execute-Job {
  param($job)
  $type = [string]$job.type
  $payload = $job.payload
  if ($null -eq $payload) { $payload = @{} }

  switch ($type) {
    "mouse_click" {
      $bounds = [System.Windows.Forms.SystemInformation]::VirtualScreen
      $pt = Convert-Point -payload $payload -actualW $bounds.Width -actualH $bounds.Height
      [WinInput]::SetCursorPos($pt.X, $pt.Y) | Out-Null
      Start-Sleep -Milliseconds 120
      $button = ([string]$payload.button).ToLower()
      if ($button -eq "right") {
        [WinInput]::mouse_event([WinInput]::RIGHTDOWN, 0, 0, 0, [UIntPtr]::Zero)
        [WinInput]::mouse_event([WinInput]::RIGHTUP, 0, 0, 0, [UIntPtr]::Zero)
      } else {
        [WinInput]::mouse_event([WinInput]::LEFTDOWN, 0, 0, 0, [UIntPtr]::Zero)
        [WinInput]::mouse_event([WinInput]::LEFTUP, 0, 0, 0, [UIntPtr]::Zero)
      }
      return "鼠标已点击 ($($pt.X),$($pt.Y))"
    }
    "key_input" {
      $text = [string]$payload.text
      # 转义 SendKeys 特殊字符
      $escaped = $text -replace '([+^%~(){}\[\]])', '{$1}'
      [System.Windows.Forms.SendKeys]::SendWait($escaped)
      return "已输入文本（$($text.Length) 字符）"
    }
    "hotkey" {
      $keys = [string]$payload.keys
      $map = @{ "ctrl" = "^"; "alt" = "%"; "shift" = "+" }
      $combo = $keys
      foreach ($k in $map.Keys) { $combo = $combo -replace "(?i)$k", $map[$k] }
      [System.Windows.Forms.SendKeys]::SendWait($combo)
      return "已发送组合键: $keys"
    }
    "screenshot" {
      $ok = Send-Screenshot
      return $(if ($ok) { "截图已上传" } else { "截图上传失败" })
    }
    "exec_command" {
      if (-not $AllowExec) { throw "命令执行已被禁用（启动时需要 -AllowExec）" }
      $cmd = [string]$payload.command
      if ([string]::IsNullOrWhiteSpace($cmd)) { throw "命令为空" }
      $result = Invoke-Expression -Command $cmd 2>&1 | Out-String
      if ($result.Length -gt 4000) { $result = $result.Substring(0, 4000) }
      return "命令已执行：`n$result"
    }
    default {
      throw "不支持的任务类型: $type"
    }
  }
}

function Report-Job {
  param([string]$jobId, [string]$status, [string]$result)
  Invoke-Api -Path "/api/jobs/$jobId" -Method "PATCH" -Body @{
    status = $status
    result = $result
  } | Out-Null
}

$lastScreenshot = [DateTime]::MinValue
$cycle = 0

while ($true) {
  $cycle++
  try {
    # 心跳 + 领取任务
    $resp = Invoke-Api -Path "/api/agent/jobs" -Method "POST" -Body @{
      enrollmentCode = $EnrollmentCode
      agentVersion   = $AgentVersion
    }
    if ($resp.device) {
      Write-Host "[$([DateTime]::Now.ToString('HH:mm:ss'))] 心跳正常 · $($resp.device.name) · 待办 $($resp.jobs.Count)" -ForegroundColor Green
    }

    foreach ($job in $resp.jobs) {
      Write-Host "  -> 执行任务 [$($job.type)] $($job.title)" -ForegroundColor Yellow
      try {
        $result = Execute-Job -job $job
        Report-Job -jobId $job.id -status "completed" -result $result
        Write-Host "     完成: $result" -ForegroundColor Green
      } catch {
        $msg = $_.Exception.Message
        Report-Job -jobId $job.id -status "failed" -result $msg
        Write-Warning "     失败: $msg"
      }
    }

    # 定期上传屏幕截图，供管理端远程面板实时查看
    if (([DateTime]::Now - $lastScreenshot).TotalSeconds -ge $ScreenshotSeconds) {
      Send-Screenshot | Out-Null
      $lastScreenshot = [DateTime]::Now
    }
  } catch {
    Write-Warning "心跳失败: $($_.Exception.Message)"
  }

  Start-Sleep -Seconds $PollSeconds
}
