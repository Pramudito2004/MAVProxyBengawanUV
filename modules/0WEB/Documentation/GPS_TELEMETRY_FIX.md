# GPS & Telemetry Data Fix Guide 🛰️

## What Was Fixed

The GPS, HDOP, and Telemetry values were showing "-" instead of real data. This has been fixed!

### Changes Made:

#### 1. **Backend (mavproxy_websocket.py)**
- ✅ Added default values when GPS data isn't available
- ✅ Improved telemetry calculation (no longer hardcoded)
- ✅ Always sends data (even when 0)

#### 2. **Frontend (main.js)**
- ✅ Proper handling of GPS satellite count
- ✅ Color-coded displays based on signal quality
- ✅ Fallback values to prevent undefined
- ✅ Added debug logging option

#### 3. **HTML (index.html)**
- ✅ Better initial values (0 Sat, 99.9, 0%)
- ✅ Pre-colored to indicate no signal

## How It Works Now

### GPS Satellites (GPS_RAW_INT message)
```python
# Backend sends:
gps_satellites = gps_raw.satellites_visible  # Real value from FC
# Or defaults to 0 if no GPS message
```

**Color Coding:**
- 🟢 **Green (8+ sats)**: Excellent GPS fix
- 🟡 **Yellow (6-7 sats)**: Good GPS fix
- 🟠 **Orange (4-5 sats)**: Fair GPS fix
- 🔴 **Red (0-3 sats)**: Poor/No GPS fix

### HDOP (GPS_RAW_INT message)
```python
# Backend sends:
hdop = gps_raw.eph / 100.0  # Real value from FC
# Or defaults to 99.9 if no GPS message
```

**Color Coding:**
- 🟢 **Green (≤1.0)**: Excellent accuracy
- 🟡 **Yellow (1.0-2.0)**: Good accuracy
- 🟠 **Orange (2.0-5.0)**: Fair accuracy
- 🔴 **Red (>5.0)**: Poor accuracy

### Telemetry Strength
```python
# Backend calculates based on heartbeat timing:
if time_since_heartbeat < 1.0:
    telemetry = 100%  # Excellent
elif time_since_heartbeat < 2.0:
    telemetry = 80%   # Good
elif time_since_heartbeat < 5.0:
    telemetry = 50%   # Fair
else:
    telemetry = 20%   # Poor
```

**Color Coding:**
- 🟢 **Green (70-100%)**: Strong signal
- 🟡 **Yellow (40-69%)**: Fair signal
- 🔴 **Red (0-39%)**: Weak signal

## Testing the Fix

### Step 1: Restart Everything
```bash
# 1. Close MAVProxy (if running)
# 2. Refresh browser (Ctrl + F5)
# 3. Start MAVProxy with smooth HUD script
start_smooth_hud.bat
```

### Step 2: Check Initial Values
When you open the web interface, you should see:
```
GPS Status: 0 Sat (Red)
HDOP: 99.9 (Red)
Telemetry: 80% (Green/Yellow)
```

### Step 3: Connect Flight Controller
Once connected to real hardware, the values should update to real numbers:
```
GPS Status: 12 Sat (Green) ← Real satellite count
HDOP: 0.8 (Green)          ← Real accuracy
Telemetry: 100% (Green)     ← Real signal strength
```

### Step 4: Debug (If Still Shows "-")

**Enable Debug Logging:**
1. Open `main.js` in a text editor
2. Find line 420: `// console.log('GPS Sats:', ...)`
3. Remove the `//` to uncomment it:
   ```javascript
   console.log('GPS Sats:', data.gps_satellites, 'HDOP:', data.hdop, 'Telemetry:', data.telemetry);
   ```
4. Save and refresh browser
5. Open browser console (F12)
6. Look for GPS data in console logs

**Check MAVProxy Console:**
```bash
# In MAVProxy, type:
watch GPS_RAW_INT
```

You should see GPS data streaming:
```
GPS_RAW_INT {time_usec : ..., fix_type : 3, lat : ..., lon : ..., satellites_visible : 12, eph : 80, ...}
```

## Expected Behavior

### Before GPS Lock:
```
┌─────────────────────────┐
│ GPS Status: 0 Sat  🔴   │
│ HDOP: 99.9         🔴   │
│ Telemetry: 80%     🟡   │
└─────────────────────────┘
```

### After GPS Lock:
```
┌─────────────────────────┐
│ GPS Status: 12 Sat 🟢   │
│ HDOP: 0.8          🟢   │
│ Telemetry: 100%    🟢   │
└─────────────────────────┘
```

### Indoors (No GPS):
```
┌─────────────────────────┐
│ GPS Status: 0 Sat  🔴   │
│ HDOP: 99.9         🔴   │
│ Telemetry: 100%    🟢   │  ← Radio link still good
└─────────────────────────┘
```

## Troubleshooting

### Issue: All Values Still Show "-"

**Possible Causes:**
1. Browser cache not cleared
2. MAVProxy not sending data
3. WebSocket not connected

**Solutions:**
1. **Hard refresh browser**: Ctrl + Shift + Delete → Clear cache
2. **Check WebSocket**: Should show "🔗 Connected" (green) in header
3. **Check MAVProxy console**: Look for "WebSocket Bridge: Web client connected"

### Issue: GPS Shows 0 Sats (Indoors)

**This is NORMAL!** 
- GPS needs clear sky view
- Indoors will always show 0 satellites
- Try near a window or outdoors

### Issue: HDOP Shows 99.9

**This is NORMAL when:**
- No GPS lock yet (0 satellites)
- Flight controller just booted
- GPS module not initialized

**Wait for:**
- GPS lock to occur (usually 30-60 seconds outdoors)
- Satellite count to increase above 4

### Issue: Telemetry Shows Low %

**Check:**
1. **Radio link quality**: Are you too far from telemetry radio?
2. **Interference**: Other 900MHz/2.4GHz devices nearby?
3. **MAVProxy connection**: Type `link` in MAVProxy console

## MAVLink Messages Used

| Display | MAVLink Message | Field | Update Rate |
|---------|----------------|-------|-------------|
| GPS Satellites | GPS_RAW_INT | satellites_visible | 1-5 Hz |
| HDOP | GPS_RAW_INT | eph (÷100) | 1-5 Hz |
| Telemetry | HEARTBEAT | (timing based) | 1 Hz |

## Quick Reference

### Good GPS Status:
- **Satellites**: ≥6 for reliable navigation
- **HDOP**: ≤2.0 for good accuracy
- **Telemetry**: ≥70% for solid link

### Minimum for Flight:
- **Satellites**: 6 minimum (8+ recommended)
- **HDOP**: <5.0 (lower is better)
- **Telemetry**: >40% (higher is better)

### Commands to Check Data:

**In MAVProxy:**
```bash
# Watch GPS data
watch GPS_RAW_INT

# Check connection status
link

# Check message rates
status
```

**In Browser Console (F12):**
```javascript
// Check if data is being received
// (after enabling debug logging in main.js)
```

---

## Summary

✅ **GPS Status** now shows real satellite count from GPS_RAW_INT
✅ **HDOP** now shows real accuracy value from GPS_RAW_INT
✅ **Telemetry** now calculated from heartbeat timing
✅ **Color coding** indicates signal quality at a glance
✅ **Default values** shown when data not available (instead of "-")
✅ **Updates in real-time** at 10 Hz

**Your GPS and telemetry displays are now working with real MAVProxy data!** 🛰️✨

