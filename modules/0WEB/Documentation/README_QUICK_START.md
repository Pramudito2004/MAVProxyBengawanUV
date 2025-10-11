# Quick Start Guide - Smooth HUD 🚀

## Your Setup
- **Connection**: COM7 (Serial)
- **Command**: `python -m mavproxy`
- **Working Directory**: `C:\Users\nopal\AppData\Local\Programs\Python\Python313\Lib\site-packages\MAVProxy`

## Option 1: Use the Batch Script (Easiest!)

Just double-click:
```
start_smooth_hud.bat
```

This will automatically:
1. Change to the MAVProxy directory
2. Start MAVProxy with COM7
3. Set stream rate to 10 Hz
4. Load websocket module
5. Boost ATTITUDE rate to 15 Hz

## Option 2: Manual Command

Open PowerShell and run:
```powershell
cd C:\Users\nopal\AppData\Local\Programs\Python\Python313\Lib\site-packages\MAVProxy
python -m mavproxy --master=COM7 --streamrate=10 --load-module websocket
```

Then in MAVProxy console, type:
```
set streamrate ATTITUDE 15
```

## Option 3: Different COM Port

If your flight controller is on a different port (e.g., COM3, COM5), edit the batch file:

1. Right-click `start_smooth_hud.bat`
2. Click "Edit"
3. Change `COM7` to your port (e.g., `COM3`)
4. Save and run

## Option 4: Different Baud Rate

If you need a specific baud rate (e.g., 115200, 57600):
```powershell
python -m mavproxy --master=COM7 --baudrate=115200 --streamrate=10 --load-module websocket
```

## After Starting MAVProxy

1. **Wait for connection** - You'll see "APM: ArduPilot Ready" or similar
2. **Open web interface** - Open `index.html` in your browser
3. **Check connection** - Green "Connected" indicator should appear
4. **Move flight controller** - HUD should respond smoothly!

## Troubleshooting

### "COM7 not found"
- Check Device Manager for the correct COM port
- Update the batch file with the correct port number

### "Module websocket not found"
You're already in the right directory, so this shouldn't happen. If it does:
```powershell
pip install websockets
```

### "No data from vehicle"
In MAVProxy console:
```
status
link
```
Check if the connection is active.

## Performance Settings

### Current Configuration (Balanced):
- ✅ Frontend: 10 Hz (100ms updates)
- ✅ Stream rate: 10 Hz
- ✅ ATTITUDE rate: 15 Hz
- ✅ Smooth and responsive

### For Slower Telemetry (like 3DR Radio):
Edit `main.js` line 55:
```javascript
setInterval(() => this.requestVehicleState(), 200); // 5Hz instead of 10Hz
```

And change batch file to:
```batch
python -m mavproxy --master=COM7 --baudrate=57600 --streamrate=5 --load-module websocket
```

### For Ultra-Fast (USB/Direct Connection):
Edit `main.js` line 55:
```javascript
setInterval(() => this.requestVehicleState(), 50); // 20Hz
```

And change batch file to:
```batch
python -m mavproxy --master=COM7 --streamrate=20 --load-module websocket --cmd="set streamrate ATTITUDE 30"
```

## Common Commands in MAVProxy

```bash
# Check stream rates
status

# Check which modules are loaded
module list

# Reload websocket if needed
module reload websocket

# Arm (for testing - BE CAREFUL!)
arm throttle

# Check attitude
watch ATTITUDE
```

## Files Overview

| File | Purpose |
|------|---------|
| `start_smooth_hud.bat` | Quick start script for Windows |
| `start_smooth_hud.sh` | Quick start script for Linux/Mac |
| `index.html` | Web interface (open in browser) |
| `main.js` | JavaScript code (10Hz update rate) |
| `style.css` | Styling (smooth transitions) |
| `SMOOTH_HUD_SETUP.md` | Detailed performance guide |

## What Makes it Smooth?

1. **10 Hz Updates**: Frontend requests data 10 times per second
2. **15 Hz ATTITUDE Stream**: Flight controller sends attitude 15 times/sec
3. **Fast CSS Transitions**: 50ms linear transitions
4. **Optimized WebSocket**: Low-latency communication

Result: **~150ms total latency** = Near real-time! 🎯

---

**Ready to fly!** Just run `start_smooth_hud.bat` and open `index.html` in your browser! ✈️

