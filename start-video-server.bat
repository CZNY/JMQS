@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo.
echo ========================================
echo  假面骑士图鉴 - 家庭视频服务器
echo ========================================
echo.
echo 正在启动，启动后窗口不要关闭...
echo 本机访问地址: http://localhost:8080
echo 停止服务: 按 Ctrl+C 或直接关闭此窗口
echo.
node video-server.js
if errorlevel 1 (
  echo.
  echo [错误] 启动失败。请确认已安装 Node.js（建议 18 或更高版本）。
  echo 下载地址: https://nodejs.org/
  pause
)
