# MAVLink/MAVProxy Communication Guide
## Complete Guide to Communicating with UAVs

This guide explains everything you need to know to communicate with UAVs using MAVProxy and MAVLink from scratch.

---

## Table of Contents
1. [Understanding MAVLink Commands](#understanding-mavlink-commands)
2. [Command Structure Explained](#command-structure-explained)
3. [How to Find Command Numbers](#how-to-find-command-numbers)
4. [Common Commands Reference](#common-commands-reference)
5. [Parameter Meanings](#parameter-meanings)
6. [Official Documentation Links](#official-documentation-links)
7. [Best Practices](#best-practices)
8. [Code Examples](#code-examples)

---

## Understanding MAVLink Commands

### What is MAVLink?
**MAVLink** (Micro Air Vehicle Link) is a communication protocol for drones, ground control stations, and other unmanned systems. It's the "language" your code uses to talk to the UAV.

### Two Types of Commands

#### 1. **COMMAND_LONG** (`command_long_send`)
Used for commands that don't need GPS coordinates. Most common type.

```python
master.mav.command_long_send(
    target_system,      # Which vehicle (usually 1)
    target_component,   # Which component (usually 1)
    command,           # Command number (e.g., 400 for ARM/DISARM)
    confirmation,      # Usually 0
    param1,            # Parameter 1
    param2,            # Parameter 2
    param3,            # Parameter 3
    param4,            # Parameter 4
    param5,            # Parameter 5
    param6,            # Parameter 6
    param7             # Parameter 7
)
```

#### 2. **COMMAND_INT** (`command_int_send`)
Used for commands that need GPS coordinates (latitude, longitude, altitude).

```python
master.mav.command_int_send(
    target_system,
    target_component,
    frame,             # Coordinate frame (e.g., MAV_FRAME_GLOBAL_RELATIVE_ALT)
    command,           # Command number
    current,           # Current waypoint (usually 0)
    autocontinue,      # Auto-continue (usually 0)
    param1,            # Parameter 1
    param2,            # Parameter 2
    param3,            # Parameter 3
    param4,            # Parameter 4
    x,                 # Longitude (degrees * 1e7)
    y,                 # Latitude (degrees * 1e7)
    z                  # Altitude (meters)
)
```

---

## Command Structure Explained

### Breaking Down Your Example (Line 725-729)

```python
self.mpstate.master().mav.command_long_send(
    self.mpstate.settings.target_system,    # Parameter 1: Which vehicle
    self.mpstate.settings.target_component,  # Parameter 2: Which component
    400,                                     # Parameter 3: Command number
    0,                                       # Parameter 4: Confirmation
    0,                                       # Parameter 5: param1
    0,                                       # Parameter 6: param2
    21196,                                  # Parameter 7: param3 (FORCE DISARM magic number)
    0,                                       # Parameter 8: param4
    0,                                       # Parameter 9: param5
    0,                                       # Parameter 10: param6
    0                                        # Parameter 11: param7
)
```

**What each parameter means:**

1. **target_system** (1st param): Vehicle ID (usually 1 for single vehicle)
2. **target_component** (2nd param): Component ID (usually 1 for autopilot)
3. **command** (3rd param): **Command number** - This is the action you want (400 = ARM/DISARM)
4. **confirmation** (4th param): Confirmation counter (usually 0)
5. **param1-param7** (5th-11th params): **Command-specific parameters** - Meaning depends on the command

### The Magic Number: 21196

In your disarm command, `param3 = 21196` is a **magic number** that means "force disarm even if unsafe conditions exist."

**How to find these?** Check the official MAVLink documentation (see links below).

---

## How to Find Command Numbers

### Method 1: Official MAVLink Documentation (Best Source)
**MAVLink Command List**: https://mavlink.io/en/messages/common.html#MAV_CMD

This is the **definitive source**. Every command is listed with:
- Command number
- Parameter meanings
- Usage examples

### Method 2: Use pymavlink Constants (Recommended in Code)

Instead of hardcoding numbers, use constants:

```python
from pymavlink import mavutil

# Instead of: 400
command = mavutil.mavlink.MAV_CMD_COMPONENT_ARM_DISARM

# Instead of: 176
command = mavutil.mavlink.MAV_CMD_DO_SET_MODE

# Instead of: 22
command = mavutil.mavlink.MAV_CMD_NAV_TAKEOFF
```

**Example:**
```python
# OLD WAY (hardcoded):
self.mpstate.master().mav.command_long_send(
    self.mpstate.settings.target_system,
    self.mpstate.settings.target_component,
    400, 0, 1, 0, 0, 0, 0, 0, 0  # What does 400 mean??
)

# NEW WAY (using constants):
from pymavlink import mavutil
self.mpstate.master().mav.command_long_send(
    self.mpstate.settings.target_system,
    self.mpstate.settings.target_component,
    mavutil.mavlink.MAV_CMD_COMPONENT_ARM_DISARM,  # Clear what this does!
    0,  # confirmation
    1,  # param1: 1 = arm, 0 = disarm
    0, 0, 0, 0, 0, 0, 0  # unused params
)
```

### Method 3: Search in pymavlink Source

```python
# In Python console:
from pymavlink import mavutil
import inspect

# List all MAV_CMD constants
cmds = [x for x in dir(mavutil.mavlink) if x.startswith('MAV_CMD')]
for cmd in sorted(cmds):
    print(f"{cmd} = {getattr(mavutil.mavlink, cmd)}")
```

### Method 4: Check MAVProxy Examples

Look at `mavproxy_cmdlong.py` in your MAVProxy installation for examples.

---

## Common Commands Reference

### 1. ARM/DISARM (Command 400)

**Official Name**: `MAV_CMD_COMPONENT_ARM_DISARM`

**Parameters:**
- `param1`: 1 = ARM, 0 = DISARM
- `param2`: 0 = normal, 21196 = FORCE (bypass safety checks)

**Examples:**

```python
# ARM the vehicle
master.mav.command_long_send(
    target_system, target_component,
    mavutil.mavlink.MAV_CMD_COMPONENT_ARM_DISARM,
    0, 1, 0, 0, 0, 0, 0, 0  # param1=1 means ARM
)

# DISARM normally
master.mav.command_long_send(
    target_system, target_component,
    mavutil.mavlink.MAV_CMD_COMPONENT_ARM_DISARM,
    0, 0, 0, 0, 0, 0, 0, 0  # param1=0 means DISARM
)

# FORCE DISARM (emergency - bypasses safety)
master.mav.command_long_send(
    target_system, target_component,
    mavutil.mavlink.MAV_CMD_COMPONENT_ARM_DISARM,
    0, 0, 21196, 0, 0, 0, 0, 0  # param1=0 (disarm), param3=21196 (force)
)
```

**Documentation**: https://mavlink.io/en/messages/common.html#MAV_CMD_COMPONENT_ARM_DISARM

---

### 2. Set Flight Mode (Command 176)

**Official Name**: `MAV_CMD_DO_SET_MODE`

**Parameters:**
- `param1`: Base mode (usually 1 = custom mode enabled)
- `param2`: Custom mode number (the flight mode: 15=GUIDED, 10=AUTO, etc.)

**Examples:**

```python
# Set GUIDED mode (mode 15)
master.mav.command_long_send(
    target_system, target_component,
    mavutil.mavlink.MAV_CMD_DO_SET_MODE,
    0, 1, 15, 0, 0, 0, 0, 0  # param1=1, param2=15 (GUIDED)
)

# Set AUTO mode (mode 10)
master.mav.command_long_send(
    target_system, target_component,
    mavutil.mavlink.MAV_CMD_DO_SET_MODE,
    0, 1, 10, 0, 0, 0, 0, 0  # param1=1, param2=10 (AUTO)
)

# Set QLAND mode (mode 20)
master.mav.command_long_send(
    target_system, target_component,
    mavutil.mavlink.MAV_CMD_DO_SET_MODE,
    0, 1, 20, 0, 0, 0, 0, 0  # param1=1, param2=20 (QLAND)
)
```

**Better Way (using mode_mapping):**
```python
# Get mode number dynamically
mode_mapping = master.mode_mapping()
if 'GUIDED' in mode_mapping:
    guided_mode = mode_mapping['GUIDED']
    master.mav.command_long_send(
        target_system, target_component,
        mavutil.mavlink.MAV_CMD_DO_SET_MODE,
        0, 1, guided_mode, 0, 0, 0, 0, 0
    )
```

**Documentation**: https://mavlink.io/en/messages/common.html#MAV_CMD_DO_SET_MODE

---

### 3. Takeoff (Command 22)

**Official Name**: `MAV_CMD_NAV_TAKEOFF`

**Parameters:**
- `param7`: Minimum pitch angle (degrees)
- `param7` (in COMMAND_LONG): Altitude in meters

**Examples:**

```python
# Takeoff to 10 meters (using COMMAND_LONG)
master.mav.command_long_send(
    target_system, target_component,
    mavutil.mavlink.MAV_CMD_NAV_TAKEOFF,
    0, 0, 0, 0, 0, 0, 0, 10.0  # param7 = altitude in meters
)

# Takeoff to specific location (using COMMAND_INT)
master.mav.command_int_send(
    target_system, target_component,
    mavutil.mavlink.MAV_FRAME_GLOBAL_RELATIVE_ALT,
    mavutil.mavlink.MAV_CMD_NAV_TAKEOFF,
    0, 0, 0, 0, 0, 0, 0,  # params
    int(latitude * 1e7),   # x = latitude * 1e7
    int(longitude * 1e7),  # y = longitude * 1e7
    10.0                   # z = altitude in meters
)
```

**Documentation**: https://mavlink.io/en/messages/common.html#MAV_CMD_NAV_TAKEOFF

---

### 4. Return to Launch (Command 20)

**Official Name**: `MAV_CMD_NAV_RETURN_TO_LAUNCH`

**Parameters:** None needed

**Example:**

```python
master.mav.command_long_send(
    target_system, target_component,
    mavutil.mavlink.MAV_CMD_NAV_RETURN_TO_LAUNCH,
    0, 0, 0, 0, 0, 0, 0, 0
)
```

**Documentation**: https://mavlink.io/en/messages/common.html#MAV_CMD_NAV_RETURN_TO_LAUNCH

---

### 5. Land (Command 21)

**Official Name**: `MAV_CMD_NAV_LAND`

**Parameters:**
- `param1`: Abort altitude (meters)
- `param2`: Landing mode
- `param4`: Yaw angle (degrees)

**Example:**

```python
master.mav.command_long_send(
    target_system, target_component,
    mavutil.mavlink.MAV_CMD_NAV_LAND,
    0, 0, 0, 0, 0, 0, 0, 0
)
```

**Documentation**: https://mavlink.io/en/messages/common.html#MAV_CMD_NAV_LAND

---

### 6. Set Position Target (Command 192)

**Official Name**: `MAV_CMD_DO_REPOSITION`

**Parameters:**
- `param1`: Speed (m/s)
- `param2`: Bitmask (see docs)
- `param4`: Yaw angle (degrees)

**Example:**

```python
# Go to specific position
master.mav.command_int_send(
    target_system, target_component,
    mavutil.mavlink.MAV_FRAME_GLOBAL_RELATIVE_ALT,
    mavutil.mavlink.MAV_CMD_DO_REPOSITION,
    0, 0, 5.0, 0, 0, 0, 0,  # param1=5.0 (speed m/s)
    int(latitude * 1e7),
    int(longitude * 1e7),
    10.0  # altitude
)
```

**Documentation**: https://mavlink.io/en/messages/common.html#MAV_CMD_DO_REPOSITION

---

## Parameter Meanings

### Understanding Parameters

Each command has **7 parameters** (param1 through param7), but their meaning **depends on the command**.

**Example: ARM/DISARM (400)**
- `param1`: 1 = ARM, 0 = DISARM
- `param2`: 0 = normal, 21196 = force
- `param3-7`: Unused

**Example: TAKEOFF (22)**
- `param1-6`: Unused
- `param7`: Altitude in meters

**Example: SET_MODE (176)**
- `param1`: Base mode (1 = custom mode enabled)
- `param2`: Custom mode number (flight mode)
- `param3-7`: Unused

### How to Know What Parameters Mean

1. **Check Official Documentation**: https://mavlink.io/en/messages/common.html
2. **Search for the command** (e.g., "MAV_CMD_COMPONENT_ARM_DISARM")
3. **Read the parameter descriptions**

---

## Official Documentation Links

### Essential Links

1. **MAVLink Common Messages** (All commands listed here)
   - https://mavlink.io/en/messages/common.html#MAV_CMD

2. **MAVLink Message Definitions**
   - https://mavlink.io/en/messages/

3. **ArduPilot MAVLink Commands**
   - https://ardupilot.org/dev/docs/mavlink-commands.html

4. **pymavlink Documentation**
   - https://ardupilot.org/dev/docs/mavlink-python.html

5. **MAVLink Protocol Specification**
   - https://mavlink.io/en/protocol/

6. **ArduPilot Developer Documentation**
   - https://ardupilot.org/dev/

### Finding Specific Commands

**Step 1**: Go to https://mavlink.io/en/messages/common.html#MAV_CMD

**Step 2**: Use browser search (Ctrl+F) to find your command:
- "ARM" → `MAV_CMD_COMPONENT_ARM_DISARM`
- "TAKEOFF" → `MAV_CMD_NAV_TAKEOFF`
- "MODE" → `MAV_CMD_DO_SET_MODE`

**Step 3**: Click on the command to see:
- Command number
- Parameter meanings
- Usage examples

---

## Best Practices

### 1. **Use Constants, Not Magic Numbers**

```python
# ❌ BAD: Magic numbers
master.mav.command_long_send(..., 400, ...)

# ✅ GOOD: Use constants
from pymavlink import mavutil
master.mav.command_long_send(..., mavutil.mavlink.MAV_CMD_COMPONENT_ARM_DISARM, ...)
```

### 2. **Get Mode Numbers Dynamically**

```python
# ❌ BAD: Hardcoded mode numbers
master.mav.command_long_send(..., 176, 0, 1, 15, ...)  # What if vehicle doesn't have mode 15?

# ✅ GOOD: Get from vehicle
mode_mapping = master.mode_mapping()
if 'GUIDED' in mode_mapping:
    guided_mode = mode_mapping['GUIDED']
    master.mav.command_long_send(..., 176, 0, 1, guided_mode, ...)
```

### 3. **Always Check Documentation for Parameters**

Don't guess parameter meanings. Always check:
- https://mavlink.io/en/messages/common.html#MAV_CMD

### 4. **Handle Errors**

```python
try:
    master.mav.command_long_send(...)
    print("Command sent successfully")
except Exception as e:
    print(f"Error sending command: {e}")
```

### 5. **Wait for Command Acknowledgment**

```python
# Send command
master.mav.command_long_send(...)

# Wait for acknowledgment
msg = master.recv_match(type='COMMAND_ACK', blocking=True, timeout=3)
if msg:
    if msg.result == mavutil.mavlink.MAV_RESULT_ACCEPTED:
        print("Command accepted")
    else:
        print(f"Command rejected: {msg.result}")
```

### 6. **Use Helper Functions**

Create reusable functions:

```python
def arm_vehicle(master, target_system, target_component):
    """Arm the vehicle"""
    from pymavlink import mavutil
    master.mav.command_long_send(
        target_system, target_component,
        mavutil.mavlink.MAV_CMD_COMPONENT_ARM_DISARM,
        0, 1, 0, 0, 0, 0, 0, 0
    )

def set_mode(master, target_system, target_component, mode_name):
    """Set flight mode by name"""
    from pymavlink import mavutil
    mode_mapping = master.mode_mapping()
    if mode_name.upper() in mode_mapping:
        mode_number = mode_mapping[mode_name.upper()]
        master.mav.command_long_send(
            target_system, target_component,
            mavutil.mavlink.MAV_CMD_DO_SET_MODE,
            0, 1, mode_number, 0, 0, 0, 0, 0
        )
        return True
    return False
```

---

## Code Examples

### Complete Example: Takeoff Sequence

```python
from pymavlink import mavutil

def takeoff_sequence(master, target_system, target_component, altitude_meters=10):
    """
    Complete takeoff sequence:
    1. Set GUIDED mode
    2. Arm vehicle
    3. Takeoff to altitude
    """
    
    # Step 1: Get GUIDED mode number
    mode_mapping = master.mode_mapping()
    if not mode_mapping or 'GUIDED' not in mode_mapping:
        print("ERROR: GUIDED mode not available")
        return False
    
    guided_mode = mode_mapping['GUIDED']
    
    # Step 2: Set GUIDED mode
    master.mav.command_long_send(
        target_system, target_component,
        mavutil.mavlink.MAV_CMD_DO_SET_MODE,
        0, 1, guided_mode, 0, 0, 0, 0, 0
    )
    print("GUIDED mode set")
    
    # Step 3: Arm vehicle
    master.mav.command_long_send(
        target_system, target_component,
        mavutil.mavlink.MAV_CMD_COMPONENT_ARM_DISARM,
        0, 1, 0, 0, 0, 0, 0, 0
    )
    print("Vehicle armed")
    
    # Step 4: Takeoff
    master.mav.command_long_send(
        target_system, target_component,
        mavutil.mavlink.MAV_CMD_NAV_TAKEOFF,
        0, 0, 0, 0, 0, 0, 0, altitude_meters
    )
    print(f"Takeoff command sent to {altitude_meters}m")
    
    return True

# Usage:
# takeoff_sequence(master, 1, 1, 10)  # Takeoff to 10 meters
```

### Example: Emergency Disarm

```python
def emergency_disarm(master, target_system, target_component):
    """Force disarm vehicle (emergency)"""
    from pymavlink import mavutil
    
    master.mav.command_long_send(
        target_system, target_component,
        mavutil.mavlink.MAV_CMD_COMPONENT_ARM_DISARM,
        0,  # confirmation
        0,  # param1: 0 = disarm
        21196,  # param2: 21196 = FORCE (bypass safety)
        0, 0, 0, 0, 0, 0  # unused params
    )
    print("EMERGENCY DISARM SENT")
```

### Example: Go to Position

```python
def go_to_position(master, target_system, target_component, lat, lon, alt):
    """Go to specific GPS position"""
    from pymavlink import mavutil
    
    master.mav.command_int_send(
        target_system, target_component,
        mavutil.mavlink.MAV_FRAME_GLOBAL_RELATIVE_ALT,  # Frame
        mavutil.mavlink.MAV_CMD_DO_REPOSITION,  # Command
        0, 0,  # current, autocontinue
        5.0,  # param1: speed (m/s)
        0, 0, 0, 0,  # params 2-5
        int(lat * 1e7),   # x: latitude * 1e7
        int(lon * 1e7),   # y: longitude * 1e7
        alt               # z: altitude (meters)
    )
    print(f"Going to: {lat}, {lon} at {alt}m")
```

---

## Quick Reference: Command Numbers

| Command | Number | Constant Name |
|---------|--------|---------------|
| ARM/DISARM | 400 | `MAV_CMD_COMPONENT_ARM_DISARM` |
| Set Mode | 176 | `MAV_CMD_DO_SET_MODE` |
| Takeoff | 22 | `MAV_CMD_NAV_TAKEOFF` |
| Land | 21 | `MAV_CMD_NAV_LAND` |
| Return to Launch | 20 | `MAV_CMD_NAV_RETURN_TO_LAUNCH` |
| Reposition | 192 | `MAV_CMD_DO_REPOSITION` |
| Set Speed | 178 | `MAV_CMD_DO_CHANGE_SPEED` |
| Set Yaw | 115 | `MAV_CMD_CONDITION_YAW` |

**Full list**: https://mavlink.io/en/messages/common.html#MAV_CMD

---

## Summary

1. **Use `command_long_send`** for most commands
2. **Use `command_int_send`** for commands needing GPS coordinates
3. **Find command numbers** in official MAVLink docs
4. **Use constants** (`mavutil.mavlink.MAV_CMD_*`) instead of magic numbers
5. **Check parameter meanings** in documentation for each command
6. **Get mode numbers dynamically** using `mode_mapping()`
7. **Always refer to official docs** when in doubt

**Start here**: https://mavlink.io/en/messages/common.html#MAV_CMD

---

## Additional Resources

- **MAVProxy Source Code**: Look at `mavproxy_cmdlong.py` for examples
- **ArduPilot Forums**: https://discuss.ardupilot.org/
- **MAVLink GitHub**: https://github.com/mavlink/mavlink
- **pymavlink GitHub**: https://github.com/ArduPilot/pymavlink

---

*Last updated: Based on MAVLink v2.0 and ArduPilot documentation*

