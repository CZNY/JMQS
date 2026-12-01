@echo off
chcp 65001 >nul
echo.
echo ========================================
echo  Tailscale Serve 代理（HTTPS）
echo ========================================
echo.
echo 作用：把本机的 8080 视频服务器通过 Tailscale 暴露为 HTTPS 地址，
echo       手机在外网也能用 https://xxx.ts.net 安全访问（不公网裸奔）。
echo.
echo 前提条件：
echo   1. 已安装 Tailscale 并登录
echo   2. 视频服务器已用 start-video-server.bat 启动
echo   3. 已开启 HTTPS 证书（MagicDNS + HTTPS，个人版免费）
echo.
echo 执行后记下屏幕显示的地址（形如 https:// computer-name.tailnet-name.ts.net），
echo 填到网站的「视频库 - 家庭服务器地址」里即可。
echo.
pause
tailscale serve --bg 8080
echo.
echo 当前 Serve 状态：
tailscale serve status
echo.
echo 若要停止代理，执行: tailscale serve reset
pause
