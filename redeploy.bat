@echo off
chcp 65001 >nul
setlocal enabledelayedexpansion

echo ========================================
echo [remotecontrol] - Docker 本地一键部署脚本 (Windows / HTTPS)
echo ========================================
echo.

:: ====== 可配置变量 ======
set "PROJECT_NAME=remotecontrol"
set "DATA_DIR=D:\docker\remotecontrol\data"
set "HOST_PORT=7909"
set "CONTAINER_HTTPS_PORT=443"
set "NETWORK_NAME=mynet"

:: 证书 SAN：把所有可能用来访问的 IP / 域名都写进来（逗号分隔），
:: 浏览器访问的地址必须出现在 SAN 里，否则会报证书不受信任。
:: 当前包含：ZeroTier 虚拟网卡 IP、物理局域网 IP、本机回环。
set "SERVER_HOSTS=172.29.184.249,192.168.16.3,192.168.1.3,localhost"

:: 数据库容器（脚本自动创建，无需本机安装 PostgreSQL）
set "DB_CONTAINER=remotecontrol-db"
set "DB_IMAGE=postgres:16-alpine"
set "DB_NAME=app_db"
set "DB_USER=postgres"
set "DB_PASSWORD=postgres"
set "DB_DATA_DIR=D:\docker\remotecontrol\pgdata"
set "DATABASE_URL=postgresql://%DB_USER%:%DB_PASSWORD%@%DB_CONTAINER%:5432/%DB_NAME%"

echo [1/6] 构建 Docker 镜像 %PROJECT_NAME%:latest ...
docker build -t %PROJECT_NAME%:latest .
if errorlevel 1 (
    echo [ERROR] Docker 构建失败，部署中止。
    pause
    exit /b 1
)
echo 构建成功。
echo.

echo [2/6] 准备网络与数据目录 ...
docker network inspect %NETWORK_NAME% >nul 2>&1
if errorlevel 1 (
    docker network create %NETWORK_NAME%
    echo 已创建网络 %NETWORK_NAME%。
) else (
    echo 网络 %NETWORK_NAME% 已存在。
)
if not exist "%DATA_DIR%" mkdir "%DATA_DIR%"
if not exist "%DB_DATA_DIR%" mkdir "%DB_DATA_DIR%"
echo 数据目录就绪。
echo.

echo [3/6] 启动 PostgreSQL 数据库容器 %DB_CONTAINER% ...
docker inspect %DB_CONTAINER% >nul 2>&1
if errorlevel 1 (
    docker run -d --name %DB_CONTAINER% --network %NETWORK_NAME% -e POSTGRES_USER=%DB_USER% -e POSTGRES_PASSWORD=%DB_PASSWORD% -e POSTGRES_DB=%DB_NAME% -v "%DB_DATA_DIR%:/var/lib/postgresql/data" --restart unless-stopped %DB_IMAGE%
    if errorlevel 1 (
        echo [ERROR] 数据库容器启动失败。
        pause
        exit /b 1
    )
    echo 已创建并启动数据库容器。
) else (
    docker start %DB_CONTAINER% >nul 2>&1
    echo 数据库容器已存在，已确保其运行。
)
echo 等待数据库就绪 ...
set /a DB_TRIES=0
:WAIT_DB
docker exec %DB_CONTAINER% pg_isready -U %DB_USER% -d %DB_NAME% >nul 2>&1
if not errorlevel 1 goto DB_READY
set /a DB_TRIES+=1
if %DB_TRIES% GEQ 30 (
    echo [ERROR] 数据库启动超时，请检查容器日志: docker logs %DB_CONTAINER%
    pause
    exit /b 1
)
timeout /t 2 /nobreak >nul
goto WAIT_DB
:DB_READY
echo 数据库已就绪。
echo.

echo [4/6] 停止并删除旧应用容器 ...
docker inspect %PROJECT_NAME% >nul 2>&1
if not errorlevel 1 (
    docker stop %PROJECT_NAME% >nul 2>&1
    docker rm -f %PROJECT_NAME% >nul 2>&1
    echo 已移除旧容器。
) else (
    echo 未发现旧容器，跳过。
)
echo.

echo [5/6] 清理悬空镜像 ...
for /f "tokens=*" %%i in ('docker images -f "dangling=true" -q 2^>nul') do docker rmi %%i >nul 2>&1
echo 完成。
echo.

echo [6/6] 启动新应用容器（HTTPS）...
docker run -d --name %PROJECT_NAME% -p %HOST_PORT%:%CONTAINER_HTTPS_PORT% --network %NETWORK_NAME% -e DATABASE_URL=%DATABASE_URL% -e SERVER_HOSTS="%SERVER_HOSTS%" -e NODE_ENV=production -e PORT=3000 --restart unless-stopped %PROJECT_NAME%:latest
if errorlevel 1 (
    echo [ERROR] 应用容器启动失败。
    pause
    exit /b 1
)
echo.

echo [验证] 等待 6 秒后检查运行状态 ...
timeout /t 6 /nobreak >nul
docker ps --filter "name=%PROJECT_NAME%"
echo.
echo 数据库健康检查:
curl -s -k https://localhost:%HOST_PORT%/api/health
echo.
echo 首次访问首页（触发自动建表与种子数据，请稍候）...
curl -s -k -o nul -w "首页 HTTPS 状态码: %%{http_code}\n" https://localhost:%HOST_PORT%/
echo.

echo ========================================
echo 部署成功！
echo ========================================
echo 本机访问:       https://localhost:%HOST_PORT%
echo ZeroTier 访问:  https://172.29.184.249:%HOST_PORT%
echo 局域网访问:     https://192.168.16.3:%HOST_PORT%
echo 证书 SAN: %SERVER_HOSTS%
echo 数据库地址: %DATABASE_URL%
echo.
echo [重要] 客户机首次访问会提示证书不受信任，请点“高级 - 继续访问”，
echo        否则浏览器不会开放屏幕共享。批量部署可将证书导入客户机信任库。
echo ========================================
echo.
pause
endlocal
