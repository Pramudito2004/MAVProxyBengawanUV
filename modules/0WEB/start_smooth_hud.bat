@echo off
echo ========================================
echo   Starting MAVProxy with Smooth HUD
echo ========================================
echo.
echo Configuration:
echo   - Port: COM7 (Serial)
echo   - Stream rate: 10 Hz
echo   - ATTITUDE rate: 15 Hz
echo   - WebSocket module loaded
echo.
echo ========================================

REM Change to MAVProxy directory
cd /d C:\Users\nopal\AppData\Local\Programs\Python\Python313\Lib\site-packages\MAVProxy

REM Start MAVProxy with optimal settings for smooth HUD
python -m mavproxy --master=COM14 --streamrate=10 --load-module websocket --load-module chat --cmd="set streamrate ATTITUDE 15"

pause

