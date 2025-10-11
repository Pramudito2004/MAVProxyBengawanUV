# Real-Time HUD (Attitude Indicator) Implementation

## Overview
This document explains how the Heads-Up Display (HUD) attitude indicator works, similar to Mission Planner's implementation.

## How It Works

### 1. Data Flow Architecture
```
Flight Controller (ATTITUDE message)
    ↓
MAVProxy (mavproxy_websocket.py)
    ↓
WebSocket Connection
    ↓
Web Interface (main.js)
    ↓
Visual HUD Update (HTML/CSS)
```

### 2. Backend Implementation (mavproxy_websocket.py)

#### ATTITUDE Message Processing
The flight controller continuously sends ATTITUDE messages containing:
- **pitch**: Aircraft nose up/down angle (radians)
- **roll**: Aircraft bank angle (radians)  
- **yaw**: Aircraft heading rate (radians)

**Code Location:** Lines 480-490
```python
attitude = self.mpstate.master().messages.get('ATTITUDE', None)
if attitude:
    import math
    vehicle_data['pitch'] = math.degrees(attitude.pitch)  # Convert to degrees
    vehicle_data['roll'] = math.degrees(attitude.roll)    # Convert to degrees
```

#### Update Rate
The `handle_get_vehicle_state()` function is called every 2 seconds by the frontend (can be adjusted in main.js line 55).

### 3. Frontend Implementation (main.js)

#### Data Reception
**Code Location:** Lines 423-426
```javascript
// Update attitude indicator (HUD) with pitch and roll
if (data.pitch !== undefined && data.roll !== undefined) {
    this.updateAttitudeIndicator(data.pitch, data.roll);
}
```

#### Visual Update Function
**Code Location:** Lines 1006-1040
```javascript
updateAttitudeIndicator(pitch, roll) {
    // Clamp values to safe ranges
    pitch = Math.max(-90, Math.min(90, pitch));
    roll = Math.max(-180, Math.min(180, roll));
    
    // Calculate pitch offset (3 pixels per degree)
    const pitchPixelsPerDegree = 3;
    const pitchOffset = -pitch * pitchPixelsPerDegree;
    
    // Apply CSS transform: rotate for roll, translate for pitch
    this.attitudeDisplay.style.transform = `rotate(${roll}deg) translateY(${pitchOffset}px)`;
    
    // Update numeric displays
    this.pitchValue.textContent = `${pitch.toFixed(1)}°`;
    this.rollValue.textContent = `${roll.toFixed(1)}°`;
}
```

### 4. Visual Components (HTML/CSS)

#### HTML Structure (index.html)
- **attitude-display**: The moving horizon (sky/ground gradient)
- **aircraft-symbol**: Fixed aircraft reference (✈ symbol)
- **horizon-line**: White line at horizon
- **pitch-scale**: Pitch angle reference marks
- **attitude-values**: Numeric pitch/roll displays

#### CSS Transforms (style.css)
- **Transform Origin**: Center point for rotation
- **Transition**: 0.15s ease-out for smooth motion
- **Roll**: Rotates the horizon clockwise/counterclockwise
- **Pitch**: Translates the horizon up/down

## HUD Behavior (Like Mission Planner)

### Roll (Bank) Angle
- Aircraft banks **right** → Horizon rotates **right** (clockwise)
- Aircraft banks **left** → Horizon rotates **left** (counterclockwise)
- Range: -180° to +180°

### Pitch Angle
- Aircraft **nose up** → Horizon moves **down** (more sky visible)
- Aircraft **nose down** → Horizon moves **up** (more ground visible)
- Range: -90° to +90°
- Sensitivity: 3 pixels per degree (adjustable)

### Fixed Reference
The aircraft symbol (✈) stays fixed in the center, representing the pilot's viewpoint. The horizon moves relative to it.

## Customization

### Adjust Update Rate
In `main.js` line 55:
```javascript
setInterval(() => this.requestVehicleState(), 2000); // Change 2000 to desired ms
```

### Adjust Pitch Sensitivity
In `main.js` line 1021:
```javascript
const pitchPixelsPerDegree = 3; // Increase for more movement, decrease for less
```

### Adjust Transition Smoothness
In `style.css` line 237:
```javascript
transition: transform 0.15s ease-out; // Change 0.15s to desired duration
```

## Testing Tips

1. **With Real Hardware**: Connect to actual flight controller and move it
2. **With SITL**: Use ArduPilot SITL simulator
3. **Manual Testing**: Use MAVProxy commands:
   ```
   attitude <roll> <pitch> <yaw>
   ```

## Troubleshooting

### HUD Not Moving
1. Check WebSocket connection (green indicator in UI)
2. Check browser console for errors (F12)
3. Verify ATTITUDE messages are being received:
   ```python
   # In MAVProxy console
   watch ATTITUDE
   ```

### Jerky Movement
- Increase transition duration in CSS
- Check network latency
- Verify telemetry stream rate

### Wrong Direction
- Pitch offset sign is correct (negative for nose up)
- Roll rotation follows right-hand rule
- Check coordinate system in flight controller

## Message Flow Example

```
1. Flight controller tilts 10° pitch up, 15° roll right
2. FC sends: ATTITUDE{pitch=0.174, roll=0.261, ...} (radians)
3. WebSocket module converts: pitch=10.0°, roll=15.0°
4. Sends JSON: {"type": "vehicle_state", "payload": {"pitch": 10.0, "roll": 15.0, ...}}
5. JavaScript receives and applies:
   - transform: rotate(15deg) translateY(-30px)
   - Displays: "Pitch: 10.0°" "Roll: 15.0°"
6. User sees horizon rotated 15° right and shifted up 30 pixels
```

## Performance

- **Update Rate**: 0.5 Hz (every 2 seconds) - adjustable
- **CSS Transitions**: GPU-accelerated transforms
- **Network Overhead**: ~200 bytes per update
- **Browser Compatibility**: Modern browsers (Chrome, Firefox, Edge)

## Future Enhancements

Potential improvements:
- [ ] Add vertical speed indicator
- [ ] Add turn rate indicator  
- [ ] Add heading tape
- [ ] Add altitude tape
- [ ] Add airspeed indicator
- [ ] Add flight path vector
- [ ] 3D attitude sphere
- [ ] Artificial horizon with sky/ground textures

---

**Implementation Date**: October 9, 2025
**MAVProxy Version**: Compatible with MAVProxy WebSocket module
**Protocol**: MAVLink 2.0

