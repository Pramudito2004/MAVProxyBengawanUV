# Flight Mode Numbers Reference Guide

## Where Mode Numbers Come From

### 1. **ArduPilot Firmware** (The Source of Truth)
Mode numbers are defined in the ArduPilot firmware itself. Each vehicle type (Plane, Copter, QuadPlane, Rover, etc.) has its own set of modes.

### 2. **Official Documentation**
- **ArduPlane Flight Modes**: https://ardupilot.org/plane/docs/flight-modes.html
- **QuadPlane (VTOL) Flight Modes**: https://ardupilot.org/plane/docs/quadplane-flight-modes.html
- **ArduCopter Flight Modes**: https://ardupilot.org/copter/docs/flight-modes.html

### 3. **Dynamic Mode Mapping (Best Practice)**
Instead of hardcoding mode numbers, use `pymavlink`'s `mode_mapping()` function to get modes dynamically from your connected vehicle:

```python
# Get mode mapping from connected vehicle
mode_mapping = self.mpstate.master().mode_mapping()

# This returns a dictionary like:
# {'MANUAL': 0, 'ACRO': 4, 'AUTO': 10, 'GUIDED': 15, 'QLAND': 20, ...}

# Use mode name instead of number (safer!)
if 'GUIDED' in mode_mapping:
    mode_number = mode_mapping['GUIDED']  # Gets 15 for QuadPlane
    self.mpstate.master().set_mode(mode_number)
```

## ArduPlane/QuadPlane Mode Numbers (Common)

| Mode Number | Mode Name | Description |
|------------|-----------|-------------|
| 0 | MANUAL | Full manual control |
| 1 | CIRCLE | Circle around a point |
| 2 | STABILIZE | Stabilized flight |
| 3 | TRAINING | Training mode |
| 4 | ACRO | Acrobatic mode (no stabilization) |
| 5 | FBWA | Fly-By-Wire-A |
| 6 | FBWB | Fly-By-Wire-B |
| 7 | CRUISE | Cruise mode |
| 8 | AUTOTUNE | Auto-tuning mode |
| 10 | AUTO | Autonomous mission mode |
| 11 | RTL | Return to Launch |
| 12 | LOITER | Loiter around a point |
| 13 | TAKEOFF | Takeoff mode |
| 14 | AVOID_ADSB | ADSB avoidance mode |
| 15 | GUIDED | Guided mode (accepts commands) |
| 16 | INITIALIZING | Initializing |
| 17 | QSTABILIZE | QuadPlane stabilize |
| 18 | QHOVER | QuadPlane hover |
| 19 | QLOITER | QuadPlane loiter |
| 20 | QLAND | QuadPlane landing |
| 21 | QRTL | QuadPlane return to launch |
| 22 | QAUTOTUNE | QuadPlane autotune |
| 23 | QACRO | QuadPlane acro |

## How to Find Modes in Your Code

### Method 1: Use mode_mapping() (Recommended)
```python
# In your Python code
mode_mapping = self.mpstate.master().mode_mapping()
if mode_mapping:
    print("Available modes:", mode_mapping)
    # {'MANUAL': 0, 'ACRO': 4, 'GUIDED': 15, ...}
    
    # Get GUIDED mode number
    guided_mode = mode_mapping.get('GUIDED', None)
```

### Method 2: Check Your Codebase
Look in `0WEB/main.js` line 1263-1268 for the hardcoded mode mapping.

### Method 3: Use MAVProxy Command
In MAVProxy console, type:
```
mode
```
This will show all available modes for your connected vehicle.

### Method 4: Check ArduPilot Source Code
The mode numbers are defined in ArduPilot's source code:
- Plane modes: `ArduPlane/mode.h` or `libraries/AP_Mission/AP_Mission.h`
- Look for `enum Mode` or `MAV_MODE` definitions

## MAVLink Commands Reference

### Setting Mode (Command 176: DO_SET_MODE)
```python
# Command structure:
# command_long_send(
#     target_system, target_component,
#     176,  # MAV_CMD_DO_SET_MODE
#     0,    # confirmation
#     1,    # param1: base mode (usually 1 for custom mode enabled)
#     mode_number,  # param2: custom mode (the mode number!)
#     0, 0, 0, 0, 0  # unused params
# )

# Example: Set GUIDED mode (15)
self.mpstate.master().mav.command_long_send(
    self.mpstate.settings.target_system,
    self.mpstate.settings.target_component,
    176, 0, 1, 15, 0, 0, 0, 0, 0
)
```

### Better Way: Use set_mode()
```python
# Use mode name (pymavlink handles the conversion)
self.mpstate.master().set_mode('GUIDED')

# Or use mode number
self.mpstate.master().set_mode(15)
```

## Important Notes

1. **Mode numbers vary by vehicle type**: A QuadPlane has different modes than a Copter
2. **Always use mode_mapping()**: Don't hardcode mode numbers if possible
3. **Mode 4 = ACRO for planes**: This is why your takeoff was failing - ACRO has no stabilization!
4. **Mode 15 = GUIDED**: This is the correct mode for accepting commands like takeoff

## Learning Resources

1. **ArduPilot Documentation**: https://ardupilot.org/
2. **MAVLink Protocol**: https://mavlink.io/en/
3. **pymavlink Documentation**: https://ardupilot.org/dev/docs/mavlink-python.html
4. **MAVProxy Source Code**: Check how other modules use modes

## Example: Improving Your Code

Instead of hardcoding mode 15, you could do:

```python
def _execute_takeoff_command(self, original_text: str) -> bool:
    # Get mode mapping dynamically
    mode_mapping = self.mpstate.master().mode_mapping()
    if not mode_mapping:
        self.status_callback("❌ Cannot get mode mapping")
        return False
    
    # Use mode name instead of number
    if 'GUIDED' not in mode_mapping:
        self.status_callback("❌ GUIDED mode not available")
        return False
    
    guided_mode = mode_mapping['GUIDED']
    
    # Now use guided_mode instead of hardcoded 15
    self.mpstate.master().mav.command_long_send(
        self.mpstate.settings.target_system,
        self.mpstate.settings.target_component,
        176, 0, 1, guided_mode, 0, 0, 0, 0, 0
    )
```

This makes your code more robust and works with different vehicle types!

