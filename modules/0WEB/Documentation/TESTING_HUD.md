# Testing the Real-Time HUD

## Quick Start Test

### 1. Start MAVProxy with WebSocket Module
```bash
mavproxy.py --master=tcp:127.0.0.1:5760 --load-module websocket
```

### 2. Open the Web Interface
Open `index.html` in your browser (use Live Server or similar):
```
http://localhost:5500/index.html
```

### 3. Verify Connection
- Check that the connection indicator shows "🔗 Connected" (green)
- Open browser console (F12) and check for WebSocket connection message

## Testing Methods

### Method 1: With SITL (Software In The Loop)

1. **Start ArduPilot SITL:**
```bash
sim_vehicle.py -v ArduPlane --console --map
```

2. **Connect MAVProxy:**
```bash
mavproxy.py --master=tcp:127.0.0.1:5760 --load-module websocket
```

3. **Arm and Takeoff:**
```
mode GUIDED
arm throttle
takeoff 50
```

4. **Watch the HUD Update:**
- The attitude indicator should show pitch changes during takeoff
- Roll will show during turns
- Try: `rc 1 1800` (roll right)
- Try: `rc 2 1800` (pitch up)

### Method 2: With Real Flight Controller

1. **Connect via Serial/USB:**
```bash
mavproxy.py --master=/dev/ttyUSB0 --baudrate=57600 --load-module websocket
```

2. **Physical Movement:**
- Tilt the flight controller forward → Horizon moves up
- Tilt backward → Horizon moves down  
- Roll right → Horizon rotates clockwise
- Roll left → Horizon rotates counterclockwise

3. **Safety Note:** Don't arm motors during manual testing!

### Method 3: Manual Attitude Injection (Advanced)

If you want to test without a vehicle, you can modify the websocket module to send test data:

**Add to mavproxy_websocket.py (temporary test code):**
```python
# In handle_get_vehicle_state(), replace ATTITUDE section with:
import math
import time
test_time = time.time()
vehicle_data['pitch'] = 20 * math.sin(test_time * 0.5)  # Oscillating pitch
vehicle_data['roll'] = 30 * math.cos(test_time * 0.3)   # Oscillating roll
```

This will make the HUD oscillate automatically for testing.

## What to Observe

### Pitch Behavior
| Aircraft Action | HUD Behavior | Numeric Display |
|----------------|--------------|-----------------|
| Nose up 10° | Horizon moves down | Pitch: 10.0° |
| Nose down 10° | Horizon moves up | Pitch: -10.0° |
| Level flight | Horizon centered | Pitch: 0.0° |

### Roll Behavior
| Aircraft Action | HUD Behavior | Numeric Display |
|----------------|--------------|-----------------|
| Bank right 15° | Horizon rotates clockwise | Roll: 15.0° |
| Bank left 15° | Horizon rotates CCW | Roll: -15.0° |
| Wings level | Horizon horizontal | Roll: 0.0° |

### Smooth Transitions
- Watch for smooth 0.15-second transitions between attitudes
- No jerky movements
- Horizon should follow aircraft motion naturally

## Verification Checklist

- [ ] WebSocket connects successfully (green indicator)
- [ ] HUD updates every 2 seconds
- [ ] Pitch values display correctly (-90° to +90°)
- [ ] Roll values display correctly (-180° to +180°)
- [ ] Horizon rotates with roll
- [ ] Horizon translates with pitch  
- [ ] Aircraft symbol (✈) stays fixed in center
- [ ] Numeric displays update with attitude
- [ ] Transitions are smooth (no stuttering)
- [ ] Console shows no JavaScript errors

## Common Issues & Solutions

### Issue: HUD Doesn't Update
**Solution:**
1. Check WebSocket connection status
2. Open browser console, look for errors
3. Verify MAVProxy is receiving ATTITUDE messages: `watch ATTITUDE`

### Issue: HUD Updates but Values are Zero
**Solution:**
1. Check if vehicle is sending ATTITUDE messages
2. Try: `set streamrate -1` in MAVProxy to increase telemetry rate
3. Verify flight controller is properly initialized

### Issue: HUD Moves in Wrong Direction
**Solution:**
- This is expected behavior (horizon-referenced, not aircraft-referenced)
- When aircraft pitches up, pilot sees more sky (horizon moves down)
- When aircraft rolls right, horizon appears to rotate left to pilot

### Issue: Jerky/Laggy Movement
**Solution:**
1. Increase update rate in main.js: `setInterval(() => this.requestVehicleState(), 500);`
2. Check network latency
3. Reduce CSS transition time

## Advanced Testing

### Test with MAVProxy Commands

**In MAVProxy console:**
```bash
# Watch attitude messages
watch ATTITUDE

# Set stream rate (messages per second)
set streamrate 10

# Check message rates
status
```

### Test with QGroundControl Simultaneously
Run QGC alongside your web interface to compare HUD behavior:
- Both should show the same pitch/roll values
- Both should move in sync

### Performance Testing
Open browser DevTools → Performance tab:
- Record during HUD updates
- Check for frame drops
- Verify GPU acceleration is active for transforms

## Example Test Session

```
1. Start SITL
2. Open web interface
3. Verify connection (green)
4. In MAVProxy: "mode GUIDED"
5. In MAVProxy: "arm throttle"
6. In MAVProxy: "takeoff 50"
7. Observe HUD showing pitch increase during climb
8. In MAVProxy: "rc 1 1800" (right roll)
9. Observe HUD horizon rotate clockwise
10. In MAVProxy: "mode RTL"
11. Watch HUD during autonomous return
```

## Debug Mode

To enable detailed logging, uncomment line 1039 in main.js:
```javascript
console.log(`HUD Update - Pitch: ${pitch.toFixed(1)}°, Roll: ${roll.toFixed(1)}°`);
```

This will log every HUD update to the browser console.

## Expected Console Output

When working correctly, you should see:
```
WebSocket connected to MAVProxy
Map initialized
Requested vehicle state from MAVProxy
Received message: {type: "vehicle_state", payload: {...}}
HUD Update - Pitch: 0.0°, Roll: 0.0° (if debug enabled)
```

---

**Happy Testing!** 🚁

If you encounter any issues, check:
1. Browser console for errors
2. MAVProxy console for connection status  
3. Flight controller telemetry stream
4. WebSocket connection status

