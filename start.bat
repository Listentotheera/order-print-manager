@echo off
chcp 65001 >nul
title 订单生产打印管理系统

echo ====================================
echo   订单生产打印管理系统 - 启动中
echo ====================================
echo.

:: 检查 Node.js
where node >nul 2>&1
if %errorlevel% neq 0 (
    echo [错误] 未检测到 Node.js，请先安装：
    echo        https://nodejs.org （选择 LTS 版本）
    echo.
    pause
    exit /b 1
)

:: 检查依赖
if not exist "node_modules" (
    echo [信息] 首次运行，正在安装依赖...
    call npm install
    echo.
)

:: 启动服务器
echo [信息] 正在启动服务器...
echo.
start http://localhost:3000
node server.js
pause
