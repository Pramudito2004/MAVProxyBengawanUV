#!/usr/bin/env python
'''
MAVProxy WebSocket Bridge Module
================================
This module connects your web browser to MAVProxy so you can:
- Send voice and text commands
- See real-time vehicle telemetry
- Control the vehicle through a web interface
'''

import asyncio
import json
from threading import Thread
import websockets
from MAVProxy.modules.lib import mp_module
from pymavlink import mavutil
from typing import List

# Import MAVLink constants for better code readability
# Instead of using magic numbers like 400, 176, 22, etc.
# We can use: mavutil.mavlink.MAV_CMD_COMPONENT_ARM_DISARM
# See 0WEB/Documentation/MAVLINK_COMMUNICATION_GUIDE.md for details

# Global variable to store the connected web client
WEBSOCKET_CLIENT = None

# ============================================================================
# COMMAND KEYWORDS
# ============================================================================
# These are the words the system looks for to execute instant commands

class CommandKeywords:
    """Words that trigger instant commands without AI processing"""
    def __init__(self):
        # Words that mean "arm the motors"
        self.arm = ["arm", "arming", "hidupkan"]
        
        # Words that mean "disarm the motors"
        self.disarm = ["disarm", "matikan", "emergency stop"]
        
        # Words that mean "take off"
        self.takeoff = ["take off", "takeoff", "launch"]
        
        # Words that mean "land"
        self.land = ["mendarat", "daratkan", "quadplane land", "qland", "land"]
        
        # Words that mean "run mission"
        self.mission = ["jalankan misi", "run mission", "start mission", "mulai misi"]


# ============================================================================
# COMMAND INTERCEPTOR
# ============================================================================
# This checks if a command should be executed instantly (like emergency stop)
# instead of waiting for AI to process it

class WebSocketCommandInterceptor:
    """Handles instant command execution for critical operations"""
    
    def __init__(self, mpstate, status_callback):
        self.mpstate = mpstate
        self.status_callback = status_callback  # Function to send status to web
        self.keywords = CommandKeywords()
    
    def process_command(self, text: str) -> bool:
        """
        Check if text contains an instant command and execute it
        Returns True if command was executed (don't send to AI)
        Returns False if no instant command found (send to AI)
        """
        text_lower = text.lower()
        
        # Priority 1: Emergency disarm (highest priority!)
        if self._contains_keywords(text_lower, self.keywords.disarm):
            return self._execute_disarm_command(text)
        
        # Priority 2: Run mission command
        if self._contains_keywords(text_lower, self.keywords.mission):
            return self._execute_mission_command(text)
        
        # Priority 3: Arm command
        if self._contains_keywords(text_lower, self.keywords.arm):
            return self._execute_arm_command(text)
        
        # Priority 4: Landing command
        if self._contains_keywords(text_lower, self.keywords.land):
            return self._execute_land_command(text)
        
        # Priority 5: Takeoff command with height extraction
        if self._contains_keywords(text_lower, self.keywords.takeoff):
            return self._execute_takeoff_command(text)
        
        # No instant command found
        return False
    
    def _contains_keywords(self, text: str, keywords: List[str]) -> bool:
        """Check if any keyword is in the text"""
        return any(keyword in text for keyword in keywords)
    
    def _execute_disarm_command(self, original_text: str) -> bool:
        """Emergency disarm - stops motors immediately"""
        self.status_callback("🚨 EMERGENCY DISARM EXECUTING...")
        
        # Send MAVLink command to force disarm
        # MAV_CMD_COMPONENT_ARM_DISARM (400): param1=0 (disarm), param2=21196 (force)
        # See: https://mavlink.io/en/messages/common.html#MAV_CMD_COMPONENT_ARM_DISARM
        self.mpstate.master().mav.command_long_send(
            self.mpstate.settings.target_system,
            self.mpstate.settings.target_component,
            mavutil.mavlink.MAV_CMD_COMPONENT_ARM_DISARM,  # Command 400
            0,      # confirmation
            0,      # param1: 0 = disarm
            21196,  # param2: 21196 = FORCE (bypass safety checks)
            0, 0, 0, 0, 0  # unused params
        )
        
        print(f"Emergency disarm executed for: {original_text}")
        return True
    
    def _execute_arm_command(self, original_text: str) -> bool:
        """Arm the vehicle - enables motors"""
        self.status_callback("⚡ ARMING VEHICLE...")
        
        # Send MAVLink command to arm
        # MAV_CMD_COMPONENT_ARM_DISARM (400): param1=1 means arm
        # See: https://mavlink.io/en/messages/common.html#MAV_CMD_COMPONENT_ARM_DISARM
        self.mpstate.master().mav.command_long_send(
            self.mpstate.settings.target_system,
            self.mpstate.settings.target_component,
            mavutil.mavlink.MAV_CMD_COMPONENT_ARM_DISARM,  # Command 400
            0,  # confirmation
            1,  # param1: 1 = arm, 0 = disarm
            0, 0, 0, 0, 0, 0, 0  # unused params
        )
        
        print(f"Arm command executed for: {original_text}")
        return True
    
    def _execute_mission_command(self, original_text: str) -> bool:
        """Run mission - arms vehicle and switches to AUTO mode"""
        self.status_callback("🚀 STARTING MISSION...")
        
        # Step 1: Arm the vehicle
        # MAV_CMD_COMPONENT_ARM_DISARM (400): param1=1 means arm
        self.mpstate.master().mav.command_long_send(
            self.mpstate.settings.target_system,
            self.mpstate.settings.target_component,
            mavutil.mavlink.MAV_CMD_COMPONENT_ARM_DISARM,  # Command 400
            0, 1, 0, 0, 0, 0, 0, 0
        )
        
        # Step 2: Switch to AUTO mode (mode 10 for ArduPlane/QuadPlane)
        # MAV_CMD_DO_SET_MODE (176): param1=1 (base mode), param2=10 (AUTO mode)
        # See: https://mavlink.io/en/messages/common.html#MAV_CMD_DO_SET_MODE
        # Note: Mode numbers vary by vehicle type - consider using mode_mapping() instead
        self.mpstate.master().mav.command_long_send(
            self.mpstate.settings.target_system,
            self.mpstate.settings.target_component,
            mavutil.mavlink.MAV_CMD_DO_SET_MODE,  # Command 176
            0, 1, 10, 0, 0, 0, 0, 0  # param1=1, param2=10 (AUTO)
        )
        
        print(f"Mission command executed for: {original_text}")
        self.status_callback("✅ Mission armed and AUTO mode activated")
        return True
    
    def _execute_land_command(self, original_text: str) -> bool:
        """Land the vehicle - changes mode to QLAND"""
        self.status_callback("LANDING VEHICLE...")
        
        # Send MAVLink command to change mode to QLAND (mode 20)
        # MAV_CMD_DO_SET_MODE (176): param1=1 (base mode), param2=20 (QLAND mode)
        # See: https://mavlink.io/en/messages/common.html#MAV_CMD_DO_SET_MODE
        self.mpstate.master().mav.command_long_send(
            self.mpstate.settings.target_system,
            self.mpstate.settings.target_component,
            mavutil.mavlink.MAV_CMD_DO_SET_MODE,  # Command 176
            0, 1, 20, 0, 0, 0, 0, 0  # param1=1, param2=20 (QLAND)
        )
        
        print(f"Land command executed for: {original_text}")
        return True
    
    def _execute_takeoff_command(self, original_text: str) -> bool:
        """Execute takeoff - switches to GUIDED mode, arms, and takes off to specified height"""
        import re
        
        # Extract height from text (look for numbers followed by meter/m/meters)
        # Patterns: "1 meter", "5 meters", "10m", "2.5 meters", etc.
        height_match = re.search(r'(\d+\.?\d*)\s*(meter|meters|metre|metres|m\b)', original_text.lower())
        
        if height_match:
            height = float(height_match.group(1))
        else:
            # If no height specified, use default of 5 meters
            height = 5.0
            
        self.status_callback(f"🚁 Taking off to {height} meters...")
        
        # Step 1: Switch to GUIDED mode
        # MAV_CMD_DO_SET_MODE (176): param1=1 (base mode), param2=15 (GUIDED mode)
        # Note: Mode numbers vary by vehicle type - consider using mode_mapping() for robustness
        # See: https://mavlink.io/en/messages/common.html#MAV_CMD_DO_SET_MODE
        self.mpstate.master().mav.command_long_send(
            self.mpstate.settings.target_system,
            self.mpstate.settings.target_component,
            mavutil.mavlink.MAV_CMD_DO_SET_MODE,  # Command 176
            0, 1, 15, 0, 0, 0, 0, 0  # param1=1, param2=15 (GUIDED)
        )

        # Step 2: Arm the vehicle
        # MAV_CMD_COMPONENT_ARM_DISARM (400): param1=1 means arm
        self.mpstate.master().mav.command_long_send(
            self.mpstate.settings.target_system,
            self.mpstate.settings.target_component,
            mavutil.mavlink.MAV_CMD_COMPONENT_ARM_DISARM,  # Command 400
            0, 1, 0, 0, 0, 0, 0, 0
        )

        # Step 3: Takeoff to specified height
        # MAV_CMD_NAV_TAKEOFF (22): param7 = altitude in meters
        # See: https://mavlink.io/en/messages/common.html#MAV_CMD_NAV_TAKEOFF
        self.mpstate.master().mav.command_long_send(
            self.mpstate.settings.target_system,
            self.mpstate.settings.target_component,
            mavutil.mavlink.MAV_CMD_NAV_TAKEOFF,  # Command 22
            0, 0, 0, 0, 0, 0, 0, height  # param7 = altitude
        )
        
        print(f"Takeoff command executed for: {original_text} (height: {height}m)")
        self.status_callback(f"✅ GUIDED mode set, vehicle armed, taking off to {height}m")
        return True


# ============================================================================
# MAIN WEBSOCKET MODULE
# ============================================================================

class WebSocketBridgeModule(mp_module.MPModule):
    """Main module that creates a WebSocket server to communicate with the web interface"""
    
    def __init__(self, mpstate):
        super(WebSocketBridgeModule, self).__init__(mpstate, "websocket", "WebSocket to Chat Bridge")
        print("WebSocket Bridge: Initializing...")
        
        # Start the WebSocket server in a background thread
        self.server_loop = None
        self.server_thread = Thread(target=self.start_server, daemon=True)
        self.server_thread.start()
        
        # Create command interceptor for instant commands
        self.command_interceptor = WebSocketCommandInterceptor(mpstate, self.send_status_update)
        
        # Cache OpenAI handler to remember conversation history
        self.cached_openai_handler = None
        
        # Track recent messages to avoid sending duplicates
        self.last_statustext_messages = []
        self.max_tracked_messages = 50

    # ========================================================================
    # SERVER STARTUP
    # ========================================================================
    
    def start_server(self):
        """Start the WebSocket server (runs in background thread)"""
        try:
            asyncio.run(self.main_server_loop())
        except Exception as e:
            print(f"WebSocket Bridge: Server error: {e}")

    async def main_server_loop(self):
        """Main server loop - waits for web clients to connect"""
        self.server_loop = asyncio.get_running_loop()
        
        # Start WebSocket server on localhost:8765
        async with websockets.serve(self.handler, "localhost", 8765, origins=None):
            print("WebSocket Bridge: Server started at ws://localhost:8765")
            print("WebSocket Bridge: Ready for web client connection")
            await asyncio.Future()  # Run forever

    # ========================================================================
    # MESSAGE HANDLING
    # ========================================================================
    
    async def handler(self, websocket):
        """Handle messages from the web client"""
        global WEBSOCKET_CLIENT
        WEBSOCKET_CLIENT = websocket
        print("WebSocket Bridge: Web client connected!")
        
        try:
            # Listen for messages from web client
            async for message in websocket:
                try:
                    data = json.loads(message)
                    action = data.get('action')

                    # Handle different types of actions from the web interface
                    if action == 'start_recording':
                        # User started voice recording
                        Thread(target=self.handle_recording).start()

                    elif action == 'stop_recording':
                        # User stopped voice recording
                        self.handle_stop_recording()

                    elif action == 'send_text':
                        # User sent a text command
                        payload = data.get('payload')
                        source = data.get('source', 'text')  # Default to 'text' if not specified
                        Thread(target=self.handle_text_command, args=(payload, source)).start()

                    elif action == 'set_api_key':
                        # User set their OpenAI API key
                        api_key = data.get('payload')
                        self.handle_set_api_key(api_key)

                    elif action == 'get_vehicle_state':
                        # Request for current telemetry data
                        Thread(target=self.handle_get_vehicle_state).start()

                    elif action == 'get_waypoints':
                        # Request for mission waypoints
                        Thread(target=self.handle_get_waypoints).start()

                    elif action == 'instant_command':
                        # Instant command (arm/disarm)
                        command = data.get('payload')
                        Thread(target=self.handle_instant_command, args=(command,)).start()

                    elif action == 'instant_mode_change':
                        # Instant mode change
                        mode_data = data.get('payload')
                        Thread(target=self.handle_instant_mode_change, args=(mode_data,)).start()

                    elif action == 'get_vehicles':
                        # Request list of available vehicles
                        Thread(target=self.handle_get_vehicles).start()

                    elif action == 'switch_vehicle':
                        # Switch to different vehicle
                        vehicle_data = data.get('payload')
                        Thread(target=self.handle_switch_vehicle, args=(vehicle_data,)).start()

                    elif action == 'debug_connection':
                        # Debug information request
                        Thread(target=self.handle_debug_connection).start()
                        
                except json.JSONDecodeError:
                    print(f"WebSocket Bridge: Invalid message: {message}")
                except Exception as e:
                    print(f"WebSocket Bridge: Error: {e}")

        except websockets.exceptions.ConnectionClosed:
            print("WebSocket Bridge: Client disconnected")
        finally:
            WEBSOCKET_CLIENT = None

    # ========================================================================
    # VOICE RECORDING HANDLERS
    # ========================================================================
    
    def handle_recording(self):
        """Handle voice recording from web interface"""
        chat_module = self.get_chat_module()
        if not chat_module:
            self.send_status_update("Error: Chat module not available")
            return

        # Import voice recording module
        try:
            from MAVProxy.modules.mavproxy_chat import chat_voice_to_text
            voice_handler = chat_voice_to_text.chat_voice_to_text()
        except Exception as e:
            self.send_status_update("Voice recording not available")
            return

        self.current_voice_handler = voice_handler
        self.recording_active = True
        
        self.send_status_update("Recording...")
        
        # Start recording in a thread
        def start_recording_loop():
            try:
                from MAVProxy.modules.mavproxy_chat import chat_voice_to_text
                chat_voice_to_text.stop_recording[0] = False
                
                import pyaudio
                import wave
                
                # Setup audio recording
                p = pyaudio.PyAudio()
                stream = p.open(format=pyaudio.paInt16, channels=1, rate=44100, 
                              input=True, frames_per_buffer=1024)
                
                frames = []
                import time
                start_time = time.time()
                
                # Record audio (max 15 seconds)
                while self.recording_active and (time.time() - start_time < 15):
                    if chat_voice_to_text.stop_recording[0]:
                        break
                    try:
                        data = stream.read(512, exception_on_overflow=False)
                        frames.append(data)
                    except:
                        break
                
                # Stop recording
                stream.stop_stream()
                stream.close()
                p.terminate()
                
                # Save audio file
                if frames:
                    wf = wave.open("recording_web.wav", "wb")
                    wf.setnchannels(1)
                    wf.setsampwidth(pyaudio.PyAudio().get_sample_size(pyaudio.paInt16))
                    wf.setframerate(44100)
                    wf.writeframes(b''.join(frames))
                    wf.close()
                    
                    self.process_recorded_audio("recording_web.wav")
                else:
                    self.send_status_update("No audio recorded")
                    
            except Exception as e:
                self.send_status_update(f"Recording failed: {str(e)}")
        
        import threading
        self.recording_thread = threading.Thread(target=start_recording_loop, daemon=True)
        self.recording_thread.start()

    def handle_stop_recording(self):
        """Stop the current voice recording"""
        print("WebSocket Bridge: Stopping recording")
        self.recording_active = False
        try:
            from MAVProxy.modules.mavproxy_chat import chat_voice_to_text
            chat_voice_to_text.stop_recording[0] = True
            self.send_status_update("Processing audio...")
        except Exception as e:
            print(f"WebSocket Bridge: Error stopping recording: {e}")

    def process_recorded_audio(self, rec_filename):
        """Convert recorded audio to text and process it"""
        self.send_status_update("Converting to text...")
        
        try:
            text = self.current_voice_handler.convert_audio_to_text(rec_filename)
        except Exception as e:
            self.send_status_update("Conversion failed")
            return
            
        if not text or not text.strip():
            self.send_status_update("No speech detected")
            return
        
        # Send the text to web interface
        self.send_message_to_client('voice_text_ready', text.strip())
        
        # Process as voice command (instant commands enabled)
        self.handle_text_command(text.strip(), source='voice')

    # ========================================================================
    # TEXT COMMAND HANDLERS
    # ========================================================================
    
    def handle_text_command(self, text, source='text'):
        """Process a text command (from voice or typed input)"""
        print(f"WebSocket Bridge: Processing command: {text} (source: {source})")
        
        chat_module = self.get_chat_module()
        if not chat_module:
            print("WebSocket Bridge: Chat module not found")
            self.send_status_update("Error: Chat module not available")
            return
            
        if not text:
            return

        # Check if this is an instant command (arm/disarm/land etc)
        # ONLY for voice commands to avoid false triggers from error messages
        if source == 'voice' and self.command_interceptor.process_command(text):
            print("WebSocket Bridge: Instant command executed (voice)")
            # Tell web interface that command is done
            self.send_status_update("Command executed instantly - completed")
            return
        
        # Not an instant command, send to AI for processing
        print("WebSocket Bridge: Sending to AI...")
        
        # Get or create OpenAI handler
        openai_handler = None
        
        # Try to use existing handler from chat window
        if hasattr(chat_module, 'chat_window') and chat_module.chat_window:
            if hasattr(chat_module.chat_window, 'chat_openai'):
                openai_handler = chat_module.chat_window.chat_openai
        
        # Use cached handler if available (keeps conversation history)
        if not openai_handler and self.cached_openai_handler:
            openai_handler = self.cached_openai_handler
        
        # Create new handler if needed
        if not openai_handler:
            try:
                from MAVProxy.modules.mavproxy_chat import chat_openai
                openai_handler = chat_openai.chat_openai(
                    chat_module.mpstate, 
                    self.send_status_update, 
                    self.send_reply_update, 
                    chat_module.wait_for_command_ack
                )
                # Save handler for next time (keeps conversation history)
                self.cached_openai_handler = openai_handler
            except Exception as e:
                print(f"WebSocket Bridge: Failed to create AI handler: {e}")
        
        # Send command to AI
        if openai_handler:
            openai_handler.send_to_assistant(text)
        else:
            self.send_status_update("Error: AI not available")

    def handle_set_api_key(self, api_key):
        """Set the OpenAI API key"""
        chat_module = self.get_chat_module()
        if chat_module and api_key:
            try:
                # Update API key in different possible places
                if hasattr(chat_module, 'chat_openai') and chat_module.chat_openai:
                    chat_module.chat_openai.set_api_key(api_key)
                elif hasattr(chat_module, 'chat_window') and chat_module.chat_window:
                    if hasattr(chat_module.chat_window, 'chat_openai'):
                        chat_module.chat_window.chat_openai.set_api_key(api_key)
                
                # Also update cached handler
                if self.cached_openai_handler:
                    self.cached_openai_handler.set_api_key(api_key)
                
                self.send_status_update("OpenAI API Key updated successfully")
            except Exception as e:
                print(f"WebSocket Bridge: Error setting API key: {e}")
                self.send_status_update("Error setting API key")

    # ========================================================================
    # WAYPOINT/MISSION HANDLERS
    # ========================================================================
    
    def handle_get_waypoints(self):
        """Get mission waypoints and send to web interface"""
        try:
            waypoints = []
            waypoint_count = 0
            total_distance = 0.0
            
            print("WebSocket Bridge: Getting waypoints...")
            
            # Find waypoint module
            wp_module = None
            for module_tuple in self.mpstate.modules:
                if isinstance(module_tuple, tuple) and len(module_tuple) >= 1:
                    module_instance = module_tuple[0]
                    if hasattr(module_instance, 'name') and module_instance.name == 'wp':
                        wp_module = module_instance
                        break
            
            # Get waypoints from the module
            if wp_module and hasattr(wp_module, 'wploader') and wp_module.wploader:
                wploader = wp_module.wploader
                waypoint_count = wploader.count()
                
                print(f"WebSocket Bridge: Found {waypoint_count} waypoints")
                
                # Process each waypoint
                for i in range(waypoint_count):
                    wp = wploader.wp(i)
                    if wp:
                        # Convert coordinates to proper format
                        if wp.frame == 0:  # Global frame needs conversion
                            lat = wp.x * 1e-7
                            lon = wp.y * 1e-7
                        else:  # Already in degrees
                            lat = wp.x
                            lon = wp.y
                        
                        # Create waypoint data
                        waypoint_data = {
                            "index": i,
                            "lat": lat,
                            "lon": lon,
                            "alt": wp.z,
                            "command": wp.command,
                            "frame": wp.frame,
                            "param1": wp.param1,
                            "param2": wp.param2,
                            "param3": wp.param3,
                            "param4": wp.param4
                        }
                        waypoints.append(waypoint_data)
                        
                        # Calculate distance between waypoints
                        if i > 0 and lat != 0 and lon != 0:
                            prev_wp = waypoints[i-1]
                            if prev_wp['lat'] != 0 and prev_wp['lon'] != 0:
                                import math
                                dlat = lat - prev_wp['lat']
                                dlon = lon - prev_wp['lon']
                                # Rough distance in meters
                                distance = math.sqrt(dlat*dlat + dlon*dlon) * 111320
                                total_distance += distance
            
            # Get current waypoint index
            mission_current = self.mpstate.master().messages.get('MISSION_CURRENT', None) if self.mpstate.master() else None
            current_wp_index = mission_current.seq if mission_current else 0
            
            # Prepare data to send
            waypoint_data = {
                "waypoints": waypoints,
                "count": waypoint_count,
                "total_distance": total_distance,
                "current_waypoint": current_wp_index,
                "estimated_time": total_distance / 15.0 if total_distance > 0 else 0  # Assume 15 m/s
            }
            
            # Send to web client
            self.send_message_to_client('waypoints_data', waypoint_data)
            
        except Exception as e:
            print(f"WebSocket Bridge: Error getting waypoints: {e}")
            import traceback
            traceback.print_exc()
            
            # Send empty data on error
            self.send_message_to_client('waypoints_data', {
                "waypoints": [],
                "count": 0,
                "total_distance": 0,
                "current_waypoint": 0,
                "estimated_time": 0
            })

    # ========================================================================
    # VEHICLE STATE HANDLERS
    # ========================================================================
    
    def handle_get_vehicle_state(self):
        """Get current vehicle telemetry and send to web interface"""
        try:
            vehicle_data = {}
            
            # Get armed status and mode
            heartbeat = self.mpstate.master().messages.get('HEARTBEAT', None)
            if heartbeat:
                vehicle_data['armed'] = self.mpstate.master().motors_armed() > 0
                vehicle_data['mode'] = heartbeat.custom_mode

            # Get attitude (pitch, roll, yaw)
            attitude = self.mpstate.master().messages.get('ATTITUDE', None)
            if attitude:
                import math
                vehicle_data['pitch'] = math.degrees(attitude.pitch)
                vehicle_data['roll'] = math.degrees(attitude.roll)
                vehicle_data['yaw_rate'] = math.degrees(attitude.yaw)
            else:
                vehicle_data['pitch'] = 0
                vehicle_data['roll'] = 0

            # Get position and speed
            gpi = self.mpstate.master().messages.get('GLOBAL_POSITION_INT', None)
            if gpi:
                vehicle_data['altitude'] = gpi.relative_alt * 1e-3  # Convert to meters
                vehicle_data['air_speed'] = (gpi.vx**2 + gpi.vy**2 + gpi.vz**2)**0.5 * 1e-2
                vehicle_data['ground_speed'] = (gpi.vx**2 + gpi.vy**2)**0.5 * 1e-2
                vehicle_data['yaw'] = gpi.hdg * 1e-2  # Heading in degrees
                vehicle_data['lat'] = gpi.lat * 1e-7
                vehicle_data['lon'] = gpi.lon * 1e-7

            # Get GPS status
            gps_raw = self.mpstate.master().messages.get('GPS_RAW_INT', None)
            if gps_raw:
                vehicle_data['gps_satellites'] = gps_raw.satellites_visible
                vehicle_data['hdop'] = gps_raw.eph / 100.0
            else:
                vehicle_data['gps_satellites'] = 0
                vehicle_data['hdop'] = 99.9

            # Get battery status (not currently displayed but available)
            battery = self.mpstate.master().messages.get('SYS_STATUS', None)
            if battery:
                vehicle_data['battery_percentage'] = battery.battery_remaining
            else:
                vehicle_data['battery_percentage'] = 0
            
            # Calculate telemetry signal strength
            try:
                import time
                current_time = time.time()
                if hasattr(self.mpstate.master(), 'last_heartbeat') and self.mpstate.master().last_heartbeat:
                    time_since_heartbeat = current_time - self.mpstate.master().last_heartbeat
                    # Calculate signal strength based on heartbeat timing
                    if time_since_heartbeat < 1.0:
                        vehicle_data['telemetry'] = 100
                    elif time_since_heartbeat < 2.0:
                        vehicle_data['telemetry'] = 80
                    elif time_since_heartbeat < 5.0:
                        vehicle_data['telemetry'] = 50
                    else:
                        vehicle_data['telemetry'] = 20
                else:
                    vehicle_data['telemetry'] = 80
            except:
                vehicle_data['telemetry'] = 80

            # Get current waypoint
            mission_current = self.mpstate.master().messages.get('MISSION_CURRENT', None)
            if mission_current:
                vehicle_data['current_waypoint'] = mission_current.seq
            
            # Send data to web client
            self.send_message_to_client('vehicle_state', vehicle_data)
            
        except Exception as e:
            print(f"WebSocket Bridge: Error getting vehicle state: {e}")

    # ========================================================================
    # INSTANT COMMAND HANDLERS
    # ========================================================================
    
    def handle_instant_command(self, command):
        """Execute instant commands (arm/disarm buttons)"""
        try:
            if command == 'arm':
                # Send ARM command
                # MAV_CMD_COMPONENT_ARM_DISARM (400): param1=1 means arm
                self.mpstate.master().mav.command_long_send(
                    self.mpstate.settings.target_system, 
                    self.mpstate.settings.target_component,
                    mavutil.mavlink.MAV_CMD_COMPONENT_ARM_DISARM,  # Command 400
                    0, 1, 0, 0, 0, 0, 0, 0
                )
                self.send_status_update("ARM command sent")
                
            elif command == 'disarm':
                # Send FORCE DISARM command
                # MAV_CMD_COMPONENT_ARM_DISARM (400): param1=0 (disarm), param2=21196 (force)
                self.mpstate.master().mav.command_long_send(
                    self.mpstate.settings.target_system, 
                    self.mpstate.settings.target_component,
                    mavutil.mavlink.MAV_CMD_COMPONENT_ARM_DISARM,  # Command 400
                    0, 0, 21196, 0, 0, 0, 0, 0  # param1=0 (disarm), param2=21196 (force)
                )
                self.send_status_update("FORCE DISARM command sent")
                
        except Exception as e:
            print(f"WebSocket Bridge: Error executing {command}: {e}")

    def handle_instant_mode_change(self, mode_data):
        """Change flight mode instantly"""
        try:
            mode_name = mode_data.get('name')
            mode_number = mode_data.get('number')
            
            if mode_number is not None:
                # Send mode change command
                # MAV_CMD_DO_SET_MODE (176): param1=1 (base mode), param2=mode_number
                self.mpstate.master().mav.command_long_send(
                    self.mpstate.settings.target_system,
                    self.mpstate.settings.target_component,
                    mavutil.mavlink.MAV_CMD_DO_SET_MODE,  # Command 176
                    0, 1, mode_number, 0, 0, 0, 0, 0
                )
                self.send_status_update(f"Mode change to {mode_name.upper()} sent")
                
        except Exception as e:
            print(f"WebSocket Bridge: Error changing mode: {e}")

    # ========================================================================
    # VEHICLE MANAGEMENT HANDLERS
    # ========================================================================
    
    def handle_get_vehicles(self):
        """Get list of available vehicles"""
        try:
            vehicles = []
            print("WebSocket Bridge: Getting available vehicles...")
            
            # Check current master connection
            if self.mpstate.master():
                vehicle_info = self.get_vehicle_info(self.mpstate.master(), 0)
                if vehicle_info:
                    vehicles.append(vehicle_info)
            
            # Check for additional masters
            if hasattr(self.mpstate, 'mav_master'):
                try:
                    masters = self.mpstate.mav_master()
                    if isinstance(masters, list):
                        for i, master in enumerate(masters):
                            if master and master != self.mpstate.master():
                                vehicle_info = self.get_vehicle_info(master, i)
                                if vehicle_info:
                                    vehicles.append(vehicle_info)
                    elif masters and masters != self.mpstate.master():
                        vehicle_info = self.get_vehicle_info(masters, 0)
                        if vehicle_info:
                            vehicles.append(vehicle_info)
                except Exception as e:
                    print(f"WebSocket Bridge: Error checking masters: {e}")
            
            # If no vehicles found, create a generic one
            if not vehicles and self.mpstate.master():
                vehicle_info = {
                    "id": 0,
                    "name": "Connected Vehicle",
                    "type": "generic",
                    "system_id": getattr(self.mpstate.master(), 'target_system', 1),
                    "component_id": getattr(self.mpstate.master(), 'target_component', 1),
                    "icon": "🚁",
                    "status": "connected"
                }
                vehicles.append(vehicle_info)
            
            # Send vehicles list to web client
            self.send_message_to_client('vehicles_list', {
                "vehicles": vehicles,
                "count": len(vehicles),
                "current_vehicle": 0
            })
            
            print(f"WebSocket Bridge: Found {len(vehicles)} vehicles")
            
        except Exception as e:
            print(f"WebSocket Bridge: Error getting vehicles: {e}")
            import traceback
            traceback.print_exc()
            
            # Send empty list on error
            self.send_message_to_client('vehicles_list', {
                "vehicles": [],
                "count": 0,
                "current_vehicle": 0
            })

    def get_vehicle_info(self, master, index):
        """Get information about a specific vehicle"""
        try:
            if not master:
                return None
            
            # Get vehicle type from heartbeat
            heartbeat = master.messages.get('HEARTBEAT', None)
            vehicle_type = "Unknown"
            if heartbeat:
                vehicle_type = self.get_vehicle_type_string(heartbeat.type)
            
            # Get system and component IDs
            system_id = getattr(master, 'target_system', 0)
            component_id = getattr(master, 'target_component', 0)
            
            # Create vehicle name
            vehicle_name = f"{vehicle_type} {index + 1}" if index > 0 else vehicle_type
            icon = self.get_vehicle_icon_by_type(heartbeat.type if heartbeat else 0)
            
            # Check connection status
            status = "connected"
            if hasattr(master, 'link') and master.link:
                status = "connected" if master.link.connected else "disconnected"
            elif hasattr(master, 'connected'):
                status = "connected" if master.connected else "disconnected"
            
            return {
                "id": index,
                "name": vehicle_name,
                "type": vehicle_type.lower(),
                "system_id": system_id,
                "component_id": component_id,
                "icon": icon,
                "status": status,
                "master_index": index
            }
            
        except Exception as e:
            print(f"WebSocket Bridge: Error getting vehicle info: {e}")
            return None

    def get_vehicle_type_string(self, vehicle_type):
        """Convert MAVLink vehicle type number to readable string"""
        vehicle_types = {
            0: "Generic", 1: "Fixed Wing", 2: "Quadrotor", 
            3: "Coaxial Helicopter", 4: "Normal Helicopter",
            10: "Ground Rover", 11: "Surface Boat", 12: "Submarine",
            13: "Hexarotor", 14: "Octorotor", 15: "Tricopter",
            19: "Two-rotor VTOL", 20: "Quad-rotor VTOL", 21: "Tilt-rotor VTOL",
            27: "Gimbal", 28: "ADS-B Transponder"
        }
        return vehicle_types.get(vehicle_type, f"Type_{vehicle_type}")

    def get_vehicle_icon_by_type(self, vehicle_type):
        """Get emoji icon for vehicle type"""
        icon_map = {
            0: "🚁", 1: "✈️", 2: "🚁", 3: "🚁", 4: "🚁",
            10: "🚗", 11: "🚤", 12: "🚢", 13: "🚁", 14: "🚁", 15: "🚁",
            19: "🚁", 20: "🚁", 21: "🚁",
            27: "📷", 28: "📡"
        }
        return icon_map.get(vehicle_type, "🚁")

    def handle_switch_vehicle(self, vehicle_data):
        """Switch to a different vehicle"""
        try:
            vehicle_id = vehicle_data.get('id', 0)
            vehicle_name = vehicle_data.get('name', 'Unknown')
            
            print(f"WebSocket Bridge: Switching to vehicle {vehicle_id}: {vehicle_name}")
            
            # Update target system/component
            if hasattr(self.mpstate, 'settings'):
                self.mpstate.settings.target_system = vehicle_data.get('system_id', 1)
                self.mpstate.settings.target_component = vehicle_data.get('component_id', 1)
            
            self.send_status_update(f"Switched to {vehicle_name}")
            
            # Request updated state
            Thread(target=self.handle_get_vehicle_state).start()
            
        except Exception as e:
            print(f"WebSocket Bridge: Error switching vehicle: {e}")
            self.send_status_update("Error switching vehicle")

    def handle_debug_connection(self):
        """Send debug information about the connection"""
        try:
            debug_info = {
                "mpstate_exists": hasattr(self, 'mpstate'),
                "master_exists": self.mpstate.master() is not None,
                "master_type": type(self.mpstate.master()).__name__ if self.mpstate.master() else None,
                "modules_count": len(self.mpstate.modules) if hasattr(self.mpstate, 'modules') else 0,
            }
            
            if self.mpstate.master():
                master = self.mpstate.master()
                debug_info.update({
                    "master_target_system": getattr(master, 'target_system', 'N/A'),
                    "master_target_component": getattr(master, 'target_component', 'N/A'),
                    "heartbeat_exists": 'HEARTBEAT' in master.messages if hasattr(master, 'messages') else False,
                })
            
            print("WebSocket Bridge: Debug info collected")
            self.send_message_to_client('debug_info', debug_info)
            
        except Exception as e:
            print(f"WebSocket Bridge: Error in debug: {e}")

    # ========================================================================
    # MESSAGE SENDING FUNCTIONS
    # ========================================================================
    
    def send_message_to_client(self, msg_type, payload):
        """Send a message to the web client"""
        if WEBSOCKET_CLIENT and self.server_loop and self.server_loop.is_running():
            message = json.dumps({'type': msg_type, 'payload': payload})
            asyncio.run_coroutine_threadsafe(
                WEBSOCKET_CLIENT.send(message),
                self.server_loop
            )

    def send_status_update(self, text):
        """Send a status message to the web interface"""
        self.send_message_to_client('status', text)

    def send_reply_update(self, text):
        """Send an AI reply message to the web interface"""
        self.send_message_to_client('reply', text)
    
    def send_vehicle_message(self, text):
        """Send a vehicle status message to the web interface"""
        self.send_message_to_client('vehicle_message', {'text': text})

    # ========================================================================
    # MAVLINK MESSAGE PROCESSING
    # ========================================================================
    
    def mavlink_packet(self, msg):
        """Process incoming MAVLink messages from the vehicle"""
        try:
            # Capture STATUSTEXT messages (vehicle status messages)
            if msg.get_type() == 'STATUSTEXT':
                message_text = msg.text
                
                # Clean up the message
                if isinstance(message_text, bytes):
                    message_text = message_text.decode('utf-8', errors='ignore')
                message_text = message_text.strip('\x00').strip()
                
                # Avoid sending duplicates
                if message_text and message_text not in self.last_statustext_messages:
                    # Add to tracking list
                    self.last_statustext_messages.append(message_text)
                    if len(self.last_statustext_messages) > self.max_tracked_messages:
                        self.last_statustext_messages.pop(0)
                    
                    # Send to web interface
                    self.send_vehicle_message(message_text)
                    print(f"WebSocket Bridge: Vehicle message: {message_text}")
        except Exception as e:
            # Don't crash on message processing errors
            pass

    # ========================================================================
    # HELPER FUNCTIONS
    # ========================================================================
    
    def get_chat_module(self):
        """Find and return the chat module from MAVProxy"""
        try:
            for i, module_item in enumerate(self.mpstate.modules):
                if isinstance(module_item, tuple) and len(module_item) >= 2:
                    module_instance = module_item[0]
                    module_name = getattr(module_instance, 'name', 'no_name')
                    module_type = type(module_instance).__name__
                    
                    if module_name == 'chat' or 'chat' in module_type.lower():
                        return module_instance
                        
        except Exception as e:
            print(f"WebSocket Bridge: Error finding chat module: {e}")
            
        return None

# ============================================================================
# MODULE INITIALIZATION
# ============================================================================

def init(mpstate):
    """Initialize the WebSocket bridge module"""
    return WebSocketBridgeModule(mpstate)
