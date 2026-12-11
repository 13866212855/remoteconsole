@echo off
chcp 65001 >nul
setlocal enabledelayedexpansion

echo ========================================
echo [RemoteAgent] 构建可分发的客户机 Agent 程序
echo ========================================
echo.

set "SRC=%~dp0RemoteAgent"
set "OUT=%~dp0dist"
set "PUBLISH=%~dp0RemoteAgent\bin\Release\net9.0-windows\publish"

echo [1/4] 发布自包含程序（win-x64）...
dotnet publish "%SRC%\RemoteAgent.csproj" -c Release -r win-x64 --self-contained true -p:PublishSingleFile=true -p:EnableCompressionInSingleFile=true -o "%PUBLISH%"
if errorlevel 1 (
    echo [ERROR] 发布失败。
    pause
    exit /b 1
)

echo [2/4] 准备分发目录 ...
if exist "%OUT%" rmdir /s /q "%OUT%"
mkdir "%OUT%"
copy /y "%PUBLISH%\RemoteAgent.exe" "%OUT%\RemoteAgent.exe" >nul
if errorlevel 1 (
    echo [ERROR] 复制 exe 失败。
    pause
    exit /b 1
)

echo [3/4] 写入部署说明 ...
(
echo 远程协助 Agent 部署说明
echo ========================
echo.
echo 1. 把 RemoteAgent.exe 复制到客户机（Windows 10/11 x64）。
echo 2. 双击运行，首次会弹出配置窗口：
echo    - 服务端地址：https://172.29.184.249:7909
echo    - 设备接入码：在控制台"设备"页面点【复制接入码】，形如 EN-310011
echo      ★ 必须填 EN- 开头的设备接入码，不是地址里的 6 位协助码/会话码！
echo    - 命令执行：勾选后管理员可执行 cmd 命令，不勾选则只能看屏幕/鼠标键盘
echo 3. 保存后程序驻留系统托盘，右上角悬浮窗显示"● 正在被远程控制 · 已连接"即成功。
echo    若显示"接入码无效"，右键托盘【配置...】核对接入码后重连。
echo 4. 若 SmartScreen 拦截：点"更多信息" - "仍要运行"。
echo.
echo 静默启动示例（管理员 PowerShell）：
echo   .\RemoteAgent.exe -ServerUrl "https://172.29.184.249:7909" -Code "EN-310011" -AllowExec
echo.
echo 安全提示：本程序会授权对方查看屏幕并操作本机。
echo 请仅在你管理、且使用者知情同意的电脑上运行。
) > "%OUT%\部署说明.txt"

echo [4/4] 打包 zip ...
powershell -NoProfile -Command "Compress-Archive -Path '%OUT%\*' -DestinationPath '%OUT%\RemoteAgent-win-x64.zip' -Force"
if errorlevel 1 (
    echo [WARNING] zip 打包失败，但 dist 目录中已有全部文件。
) else (
    echo zip 打包完成。
)

echo.
echo ========================================
echo 构建完成！
echo 输出目录: %OUT%
echo 主程序:   %OUT%\RemoteAgent.exe
echo 分发包:   %OUT%\RemoteAgent-win-x64.zip
echo ========================================
echo.
pause
