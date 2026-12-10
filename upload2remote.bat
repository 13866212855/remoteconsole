@echo off
chcp 65001 >nul
setlocal enabledelayedexpansion


REM ====== 可配置变量 ======
set "IMAGE_NAME=remotecontrol"
set "CONTAINER_NAME=remotecontrol"
set "CONTAINER_PORT=7909"
set "INTERNAL_HTTPS_PORT=443"
set "NETWORK_NAME=mynet"

REM 证书 SAN：改成远程服务器 IP / 域名（逗号分隔），客户机必须用其中一个地址访问
set "SERVER_HOSTS=172.29.173.42,localhost"

REM 远程数据库容器（脚本自动创建，无需远程预装 PostgreSQL）
set "DB_CONTAINER=remotecontrol-db"
set "DB_IMAGE=postgres:16-alpine"
set "DB_NAME=app_db"
set "DB_USER=postgres"
set "DB_PASSWORD=postgres"
set "DB_DATA_DIR=/bak/docker/remotecontrol/pgdata"
set "DATABASE_URL=postgresql://%DB_USER%:%DB_PASSWORD%@%DB_CONTAINER%:5432/%DB_NAME%"

set "TAR_DIR=d:\temp\tar"
set "TAR_FILE=%TAR_DIR%\%IMAGE_NAME%.tar"

set "REMOTE_USER=gpzx"
set "REMOTE_HOST=172.29.173.42"
set "REMOTE_PASSWORD=9520111"
set "REMOTE_TAR_DIR=/bak/tar"

echo ========================================================
echo   正在部署 %IMAGE_NAME% 到远程服务器
echo ========================================================
echo.

echo [Step 1/9] 检查并执行 MCP Server 生成脚本（如存在）...
if exist "skills\my_create_mcp\my_create_mcp.js" (
    node skills\my_create_mcp\my_create_mcp.js
    if errorlevel 1 (
        echo [ERROR] MCP Server 生成脚本执行失败！
        pause
        exit /b 1
    )
) else (
    echo [INFO] 未找到 MCP Server 生成脚本，跳过。
)
echo.

echo [Step 2/9] 检查本地临时目录 ...
if not exist "%TAR_DIR%" (
    mkdir "%TAR_DIR%"
    echo 已创建目录: %TAR_DIR%
) else (
    echo 目录已存在: %TAR_DIR%
)
echo.

echo [Step 3/9] 本地构建 Docker 镜像 ...
docker build -t %IMAGE_NAME% .
if errorlevel 1 (
    echo [ERROR] 本地 Docker 镜像构建失败！
    pause
    exit /b 1
)
echo [SUCCESS] 镜像构建成功！
echo.

echo [Step 4/9] 保存 Docker 镜像为 tar 文件 ...
docker save -o "%TAR_FILE%" %IMAGE_NAME%
if errorlevel 1 (
    echo [ERROR] 镜像保存失败！
    pause
    exit /b 1
)
echo [SUCCESS] 镜像已保存到 %TAR_FILE%
echo.

echo [Step 5/9] 上传镜像 tar 到远程服务器 ...
echo 目标: %REMOTE_USER%@%REMOTE_HOST%:%REMOTE_TAR_DIR%/
echo 提示: 如提示输入密码，请输入: %REMOTE_PASSWORD%
scp "%TAR_FILE%" %REMOTE_USER%@%REMOTE_HOST%:%REMOTE_TAR_DIR%/
if errorlevel 1 (
    echo [ERROR] SCP 上传失败！请检查 OpenSSH 客户端与远程服务器连通性。
    pause
    exit /b 1
)
echo [SUCCESS] 文件上传成功！
echo.

echo [Step 6/9] 在远程服务器加载镜像 ...
ssh %REMOTE_USER%@%REMOTE_HOST% "docker load -i %REMOTE_TAR_DIR%/%IMAGE_NAME%.tar"
if errorlevel 1 (
    echo [ERROR] 远程镜像加载失败！
    pause
    exit /b 1
)
echo [SUCCESS] 远程镜像加载成功！
echo.

echo [Step 7/9] 准备远程目录与网络 ...
ssh %REMOTE_USER%@%REMOTE_HOST% "mkdir -p /bak/docker/%CONTAINER_NAME% %DB_DATA_DIR% && chmod -R 777 /bak/docker/%CONTAINER_NAME% && (docker network inspect %NETWORK_NAME% >/dev/null 2>&1 || docker network create %NETWORK_NAME%)"
if errorlevel 1 (
    echo [WARNING] 远程目录/网络准备遇到问题，继续执行...
) else (
    echo [SUCCESS] 远程目录与网络准备完成！
)
echo.

echo [Step 8/9] 启动远程 PostgreSQL 数据库容器 %DB_CONTAINER% ...
ssh %REMOTE_USER%@%REMOTE_HOST% "if ! docker ps -a --format '{{.Names}}' | grep -qx %DB_CONTAINER%; then docker run -d --name %DB_CONTAINER% --network=%NETWORK_NAME% -e POSTGRES_USER=%DB_USER% -e POSTGRES_PASSWORD=%DB_PASSWORD% -e POSTGRES_DB=%DB_NAME% -v %DB_DATA_DIR%:/var/lib/postgresql/data --restart unless-stopped %DB_IMAGE%; else docker start %DB_CONTAINER% 2>/dev/null || true; fi"
if errorlevel 1 (
    echo [ERROR] 远程数据库容器启动失败！
    pause
    exit /b 1
)
echo 等待远程数据库就绪（最多约 60 秒）...
ssh %REMOTE_USER%@%REMOTE_HOST% "for i in $(seq 1 30); do docker exec %DB_CONTAINER% pg_isready -U %DB_USER% -d %DB_NAME% >/dev/null 2>&1 && exit 0; sleep 2; done; exit 1"
if errorlevel 1 (
    echo [ERROR] 远程数据库就绪超时，请检查: docker logs %DB_CONTAINER%
    pause
    exit /b 1
)
echo [SUCCESS] 远程数据库已就绪！
echo.

echo [Step 9/9] 停止旧容器并启动新容器 ...
ssh %REMOTE_USER%@%REMOTE_HOST% "docker stop %CONTAINER_NAME% 2>/dev/null || true; docker rm %CONTAINER_NAME% 2>/dev/null || true; docker run -d --name %CONTAINER_NAME% -p %CONTAINER_PORT%:%INTERNAL_HTTPS_PORT% --network=%NETWORK_NAME% -e DATABASE_URL=%DATABASE_URL% -e SERVER_HOSTS=%SERVER_HOSTS% -e NODE_ENV=production -e PORT=3000 --restart unless-stopped %IMAGE_NAME%"
if errorlevel 1 (
    echo [ERROR] 远程容器启动失败！
    pause
    exit /b 1
)
echo [SUCCESS] 远程容器启动成功！
echo.

echo [验证] 等待 3 秒后检查容器状态 ...
timeout /t 3 /nobreak >nul
ssh %REMOTE_USER%@%REMOTE_HOST% "docker ps --filter name=%CONTAINER_NAME%"
echo.

echo ========================================================
echo   部署完成成功！
echo ========================================================
echo 镜像名称 : %IMAGE_NAME%
echo 容器名称 : %CONTAINER_NAME%
echo 访问地址 : https://%REMOTE_HOST%:%CONTAINER_PORT%
echo 证书 SAN : %SERVER_HOSTS%
echo 远程 Tar : %REMOTE_HOST%:%REMOTE_TAR_DIR%/%IMAGE_NAME%.tar
echo 数据库   : %DATABASE_URL%
echo.
echo [重要] 客户机首次访问 https 会提示证书不受信任，请点“高级 - 继续访问”，
echo        否则浏览器不会开放屏幕共享。
echo ========================================================
echo.
pause
endlocal
