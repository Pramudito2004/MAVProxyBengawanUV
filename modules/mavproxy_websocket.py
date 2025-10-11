#!/usr/bin/env python
'''
MAVProxy WebSocket Bridge Module (Enhanced Version)
Connects a web-based UI to the chat module with full dashboard support.
'''

import asyncio
import json
from threading import Thread
import websockets
from MAVProxy.modules.lib import mp_module
from pymavlink import mavutil
from typing import List

WEBSOCKET_CLIENT = None

class CommandKeywords:
    """Command keywords for instant command detection"""
    def __init__(self):
        self.arm = ["arm", "arming", "hidupkan"]
        self.disarm = ["disarm", "matikan", "emergency stop"]
        self.takeoff = ["take off", "takeoff", "launch"]
        self.land = ["mendarat", "daratkan", "quadplane land", "qland", "land"]

class WebSocketCommandInterceptor:
    """Handles instant command interception and execution for WebSocket bridge"""
    
    def __init__(self, mpstate, status_callback):
        self.mpstate = mpstate
        self.status_callback = status_callback
        self.keywords = CommandKeywords()
    
    def process_command(self, text: str) -> bool:
        """
        Process command and return True if intercepted (no AI processing needed)
        """
        text_lower = text.lower()
        
        # Priority 1: Emergency disarm
        if self._contains_keywords(text_lower, self.keywords.disarm):
            return self._execute_disarm_command(text)
        
        # Priority 2: Arm command
        if self._contains_keywords(text_lower, self.keywords.arm):
            return self._execute_arm_command(text)
        
        # Priority 3: Landing command
        if self._contains_keywords(text_lower, self.keywords.land):
            return self._execute_land_command(text)
        
        # Priority 4: Takeoff (set GUIDED mode, continue to AI)
        if self._contains_keywords(text_lower, self.keywords.takeoff):
            self._prepare_for_takeoff()
            return False  # Continue to AI for altitude processing
        
        return False  # No command intercepted
    
    def _contains_keywords(self, text: str, keywords: List[str]) -> bool:
        """Check if text contains any of the specified keywords"""
        return any(keyword in text for keyword in keywords)
    
    def _execute_disarm_command(self, original_text: str) -> bool:
        """Execute emergency disarm command"""
        self.status_callback("🚨 EMERGENCY DISARM EXECUTING...")
        
        # MAV_CMD_COMPONENT_ARM_DISARM = 400, force disarm
        self.mpstate.master().mav.command_long_send(
            self.mpstate.settings.target_system,
            self.mpstate.settings.target_component,
            400, 0, 0, 21196, 0, 0, 0, 0, 0
        )
        
        print(f"Emergency disarm executed for: {original_text}")
        return True
    
    def _execute_arm_command(self, original_text: str) -> bool:
        """Execute arm command"""
        self.status_callback("⚡ ARMING VEHICLE...")
        
        # MAV_CMD_COMPONENT_ARM_DISARM = 400, arm
        self.mpstate.master().mav.command_long_send(
            self.mpstate.settings.target_system,
            self.mpstate.settings.target_component,
            400, 0, 1, 0, 0, 0, 0, 0, 0
        )
        
        print(f"Arm command executed for: {original_text}")
        return True
    
    def _execute_land_command(self, original_text: str) -> bool:
        """Execute landing command - change mode to QLAND"""
        self.status_callback("LANDING VEHICLE...")
        
        # Set QLAND mode (mode 20)
        self.mpstate.master().mav.command_long_send(
            self.mpstate.settings.target_system,
            self.mpstate.settings.target_component,
            176, 0, 1, 20, 0, 0, 0, 0, 0
        )
        
        print(f"Land command executed for: {original_text}")
        return True
    
    def _prepare_for_takeoff(self):
        """Prepare for takeoff by setting GUIDED mode"""
        self.status_callback("🚁 Preparing for takeoff...")
        
        # Set GUIDED mode
        self.mpstate.master().mav.command_long_send(
            self.mpstate.settings.target_system,
            self.mpstate.settings.target_component,
            176, 0, 1, 4, 0, 0, 0, 0, 0
        )

class WebSocketBridgeModule(mp_module.MPModule):
    def __init__(self, mpstate):
        super(WebSocketBridgeModule, self).__init__(mpstate, "websocket", "WebSocket to Chat Bridge")
        print("WebSocket Bridge: Initializing Enhanced Version...")
        self.server_loop = None
        self.server_thread = Thread(target=self.start_server, daemon=True)
        self.server_thread.start()
        
        # Create our own command interceptor for instant commands
        self.command_interceptor = WebSocketCommandInterceptor(mpstate, self.send_status_update)
        
        # Cache OpenAI handler to maintain conversation history
        self.cached_openai_handler = None

    def start_server(self):
        try:
            asyncio.run(self.main_server_loop())
        except Exception as e:
            print(f"WebSocket Bridge: Server thread crashed: {e}")

    async def main_server_loop(self):
        self.server_loop = asyncio.get_running_loop()
        allowed_origins = [
            "http://127.0.0.1:5500", 
            "http://localhost:5500",
            "http://127.0.0.1:5501", 
            "http://localhost:5501",
            "http://127.0.0.1:3000",
            "http://localhost:3000",
            "http://127.0.0.1:8080",
            "http://localhost:8080"
        ]
        
        async with websockets.serve(self.handler, "localhost", 8765, origins=None):
            print("WebSocket Bridge: Enhanced server started at ws://localhost:8765")
            print("WebSocket Bridge: Accepting connections from any origin (development mode)")
            await asyncio.Future()

    async def handler(self, websocket):
        global WEBSOCKET_CLIENT
        WEBSOCKET_CLIENT = websocket
        print("WebSocket Bridge: Web client connected. Enhanced features ready...")
        
        try:
            async for message in websocket:
                try:
                    data = json.loads(message)
                    action = data.get('action')

                    if action == 'start_recording':
                        Thread(target=self.handle_recording).start()

                    elif action == 'stop_recording':
                        self.handle_stop_recording()

                    elif action == 'send_text':
                        payload = data.get('payload')
                        Thread(target=self.handle_text_command, args=(payload,)).start()

                    elif action == 'set_api_key':
                        api_key = data.get('payload')
                        self.handle_set_api_key(api_key)

                    elif action == 'get_vehicle_state':
                        Thread(target=self.handle_get_vehicle_state).start()

                    elif action == 'get_waypoints':
                        Thread(target=self.handle_get_waypoints).start()

                    elif action == 'instant_command':
                        command = data.get('payload')
                        Thread(target=self.handle_instant_command, args=(command,)).start()

                    elif action == 'instant_mode_change':
                        mode_data = data.get('payload')
                        Thread(target=self.handle_instant_mode_change, args=(mode_data,)).start()

                    elif action == 'get_vehicles':
                        Thread(target=self.handle_get_vehicles).start()

                    elif action == 'switch_vehicle':
                        vehicle_data = data.get('payload')
                        Thread(target=self.handle_switch_vehicle, args=(vehicle_data,)).start()

                    elif action == 'debug_connection':
                        Thread(target=self.handle_debug_connection).start()
                        
                except json.JSONDecodeError:
                    print(f"WebSocket Bridge: Received invalid JSON: {message}")
                except Exception as e:
                    print(f"WebSocket Bridge: Error processing message: {e}")

        except websockets.exceptions.ConnectionClosed:
            print("WebSocket Bridge: Web client disconnected.")
        finally:
            WEBSOCKET_CLIENT = None

    def handle_recording(self):
        chat_module = self.get_chat_module()
        if not chat_module:
            self.send_status_update("Error: Chat module not available")
            return

        # Create voice handler directly
        try:
            from MAVProxy.modules.mavproxy_chat import chat_voice_to_text
            voice_handler = chat_voice_to_text.chat_voice_to_text()
        except Exception as e:
            self.send_status_update("Voice recording not available")
            return

        self.current_voice_handler = voice_handler
        self.recording_active = True
        
        self.send_status_update("Recording...")
        
        # Start recording
        def start_recording_loop():
            try:
                from MAVProxy.modules.mavproxy_chat import chat_voice_to_text
                chat_voice_to_text.stop_recording[0] = False
                
                import pyaudio
                import wave
                
                p = pyaudio.PyAudio()
                stream = p.open(format=pyaudio.paInt16, channels=1, rate=44100, input=True, frames_per_buffer=1024)
                
                frames = []
                import time
                start_time = time.time()
                
                while self.recording_active and (time.time() - start_time < 15):
                    if chat_voice_to_text.stop_recording[0]:
                        break
                    try:
                        data = stream.read(512, exception_on_overflow=False)
                        frames.append(data)
                    except:
                        break
                
                stream.stop_stream()
                stream.close()
                p.terminate()
                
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
        """Handle stop recording signal from web interface"""
        print("WebSocket Bridge: Received stop recording signal")
        self.recording_active = False
        try:
            from MAVProxy.modules.mavproxy_chat import chat_voice_to_text
            chat_voice_to_text.stop_recording[0] = True
            print("WebSocket Bridge: Stop recording flags set")
            self.send_status_update("Processing audio...")
        except Exception as e:
            print(f"WebSocket Bridge: Error stopping recording: {e}")

    def process_recorded_audio(self, rec_filename):
        """Process the recorded audio file"""
        self.send_status_update("Converting to text...")
        
        try:
            text = self.current_voice_handler.convert_audio_to_text(rec_filename)
        except Exception as e:
            self.send_status_update("Conversion failed")
            return
            
        if not text or not text.strip():
            self.send_status_update("No speech detected")
            return
        
        # Send the converted text to web interface
        self.send_message_to_client('voice_text_ready', text.strip())
        
        # Process as regular text command
        self.handle_text_command(text.strip())

    def handle_text_command(self, text):
        print(f"WebSocket Bridge: Handling text command: {text}")
        chat_module = self.get_chat_module()
        
        if not chat_module:
            print("WebSocket Bridge: Chat module not found")
            self.send_status_update("Error: Chat module not available")
            return
            
        if not text:
            print("WebSocket Bridge: Empty text received")
            return

        print("WebSocket Bridge: Chat module found, checking for instant commands...")
        
        # First, check for instant commands using our own CommandInterceptor
        print("WebSocket Bridge: Checking for instant commands...")
        if self.command_interceptor.process_command(text):
            print("WebSocket Bridge: Instant command executed")
            # Send a status message with completion keyword to reset the web client's isAIResponding state
            self.send_status_update("Command executed instantly - completed")
            return
        
        # If no instant command was executed, proceed to AI processing
        print("WebSocket Bridge: No instant command, proceeding to AI...")
        
        # Try to access OpenAI handler (use cached version to maintain conversation history)
        openai_handler = None
        
        # Method 1: Check if chat_window exists
        if hasattr(chat_module, 'chat_window') and chat_module.chat_window:
            if hasattr(chat_module.chat_window, 'chat_openai'):
                openai_handler = chat_module.chat_window.chat_openai
                print("WebSocket Bridge: Using chat_window.chat_openai")
        
        # Method 2: Use cached handler to maintain conversation history
        if not openai_handler and self.cached_openai_handler:
            openai_handler = self.cached_openai_handler
            print("WebSocket Bridge: Using cached OpenAI handler")
        
        # Method 3: Create new OpenAI handler only if none exists (and cache it)
        if not openai_handler:
            print("WebSocket Bridge: Creating new OpenAI handler...")
            try:
                from MAVProxy.modules.mavproxy_chat import chat_openai
                openai_handler = chat_openai.chat_openai(
                    chat_module.mpstate, 
                    self.send_status_update, 
                    self.send_reply_update, 
                    chat_module.wait_for_command_ack
                )
                # Cache the handler for future use to maintain conversation history
                self.cached_openai_handler = openai_handler
                print("WebSocket Bridge: Created and cached new OpenAI handler")
            except Exception as e:
                print(f"WebSocket Bridge: Failed to create OpenAI handler: {e}")
        
        if openai_handler:
            print("WebSocket Bridge: Sending to assistant...")
            openai_handler.send_to_assistant(text)
        else:
            print("WebSocket Bridge: No OpenAI handler available")
            self.send_status_update("Error: OpenAI functionality not available")

    def handle_set_api_key(self, api_key):
        chat_module = self.get_chat_module()
        if chat_module and api_key:
            try:
                # Try different ways to set API key
                if hasattr(chat_module, 'chat_openai') and chat_module.chat_openai:
                    chat_module.chat_openai.set_api_key(api_key)
                elif hasattr(chat_module, 'chat_window') and chat_module.chat_window:
                    if hasattr(chat_module.chat_window, 'chat_openai'):
                        chat_module.chat_window.chat_openai.set_api_key(api_key)
                
                # Also update cached handler if it exists
                if self.cached_openai_handler:
                    self.cached_openai_handler.set_api_key(api_key)
                
                self.send_status_update("OpenAI API Key updated successfully")
            except Exception as e:
                print(f"WebSocket Bridge: Error setting API key: {e}")
                self.send_status_update("Error setting API key")

    def handle_get_waypoints(self):
        """Get waypoints from MAVProxy waypoint module"""
        try:
            waypoints = []
            waypoint_count = 0
            total_distance = 0.0
            
            print("WebSocket Bridge: Getting waypoints...")
            
            # Try to access waypoint module
            wp_module = None
            for module_tuple in self.mpstate.modules:
                if isinstance(module_tuple, tuple) and len(module_tuple) >= 1:
                    module_instance = module_tuple[0]
                    if hasattr(module_instance, 'name') and module_instance.name == 'wp':
                        wp_module = module_instance
                        break
            
            if wp_module and hasattr(wp_module, 'wploader') and wp_module.wploader:
                wploader = wp_module.wploader
                waypoint_count = wploader.count()
                
                print(f"WebSocket Bridge: Found {waypoint_count} waypoints in wploader")
                
                for i in range(waypoint_count):
                    wp = wploader.wp(i)
                    if wp:
                        # Convert coordinates based on frame
                        if wp.frame == 0:  # Global frame
                            lat = wp.x * 1e-7
                            lon = wp.y * 1e-7
                        else:  # Local frame or already in degrees
                            lat = wp.x
                            lon = wp.y
                        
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
                        
                        # Calculate distance between consecutive waypoints
                        if i > 0 and lat != 0 and lon != 0:
                            prev_wp = waypoints[i-1]
                            if prev_wp['lat'] != 0 and prev_wp['lon'] != 0:
                                import math
                                # Simple distance calculation
                                dlat = lat - prev_wp['lat']
                                dlon = lon - prev_wp['lon']
                                distance = math.sqrt(dlat*dlat + dlon*dlon) * 111320  # Rough conversion to meters
                                total_distance += distance
            
            # Also try to get current mission waypoints from vehicle if connected
            mission_current = self.mpstate.master().messages.get('MISSION_CURRENT', None) if self.mpstate.master() else None
            current_wp_index = mission_current.seq if mission_current else 0
            
            waypoint_data = {
                "waypoints": waypoints,
                "count": waypoint_count,
                "total_distance": total_distance,
                "current_waypoint": current_wp_index,
                "estimated_time": total_distance / 15.0 if total_distance > 0 else 0  # Assuming 15 m/s average speed
            }
            
            print(f"WebSocket Bridge: Sending {waypoint_count} waypoints to client")
            self.send_message_to_client('waypoints_data', waypoint_data)
            
        except Exception as e:
            print(f"WebSocket Bridge: Error getting waypoints: {e}")
            import traceback
            traceback.print_exc()
            
            # Send empty waypoint data
            self.send_message_to_client('waypoints_data', {
                "waypoints": [],
                "count": 0,
                "total_distance": 0,
                "current_waypoint": 0,
                "estimated_time": 0
            })

    def handle_get_vehicle_state(self):
        try:
            vehicle_data = {}
            
            # Armed status and mode from HEARTBEAT
            heartbeat = self.mpstate.master().messages.get('HEARTBEAT', None)
            if heartbeat:
                vehicle_data['armed'] = self.mpstate.master().motors_armed() > 0
                vehicle_data['mode'] = heartbeat.custom_mode

            # Attitude data (pitch, roll, yaw) from ATTITUDE message
            attitude = self.mpstate.master().messages.get('ATTITUDE', None)
            if attitude:
                import math
                vehicle_data['pitch'] = math.degrees(attitude.pitch)  # Convert radians to degrees
                vehicle_data['roll'] = math.degrees(attitude.roll)    # Convert radians to degrees
                vehicle_data['yaw_rate'] = math.degrees(attitude.yaw) # Yaw in degrees
            else:
                # Default values if no attitude data
                vehicle_data['pitch'] = 0
                vehicle_data['roll'] = 0

            # Position and speed from GLOBAL_POSITION_INT
            gpi = self.mpstate.master().messages.get('GLOBAL_POSITION_INT', None)
            if gpi:
                vehicle_data['altitude'] = gpi.relative_alt * 1e-3
                vehicle_data['air_speed'] = (gpi.vx**2 + gpi.vy**2 + gpi.vz**2)**0.5 * 1e-2
                vehicle_data['ground_speed'] = (gpi.vx**2 + gpi.vy**2)**0.5 * 1e-2
                vehicle_data['yaw'] = gpi.hdg * 1e-2
                vehicle_data['lat'] = gpi.lat * 1e-7
                vehicle_data['lon'] = gpi.lon * 1e-7

            # GPS information
            gps_raw = self.mpstate.master().messages.get('GPS_RAW_INT', None)
            if gps_raw:
                vehicle_data['gps_satellites'] = gps_raw.satellites_visible
                vehicle_data['hdop'] = gps_raw.eph / 100.0
            else:
                # Default values when GPS not available
                vehicle_data['gps_satellites'] = 0
                vehicle_data['hdop'] = 99.9

            # Battery and telemetry information
            battery = self.mpstate.master().messages.get('SYS_STATUS', None)
            if battery:
                vehicle_data['battery_percentage'] = battery.battery_remaining
            else:
                vehicle_data['battery_percentage'] = 0
            
            # Calculate telemetry signal strength based on time since last message
            try:
                import time
                current_time = time.time()
                if hasattr(self.mpstate.master(), 'last_heartbeat') and self.mpstate.master().last_heartbeat:
                    time_since_heartbeat = current_time - self.mpstate.master().last_heartbeat
                    if time_since_heartbeat < 1.0:
                        vehicle_data['telemetry'] = 100
                    elif time_since_heartbeat < 2.0:
                        vehicle_data['telemetry'] = 80
                    elif time_since_heartbeat < 5.0:
                        vehicle_data['telemetry'] = 50
                    else:
                        vehicle_data['telemetry'] = 20
                else:
                    # Fallback: use link quality if available
                    vehicle_data['telemetry'] = 80
            except:
                vehicle_data['telemetry'] = 80

            # Mission/Waypoint information
            mission_current = self.mpstate.master().messages.get('MISSION_CURRENT', None)
            if mission_current:
                vehicle_data['current_waypoint'] = mission_current.seq
            
            # Send data to web client
            self.send_message_to_client('vehicle_state', vehicle_data)
            
        except Exception as e:
            print(f"WebSocket Bridge: Error getting vehicle state: {e}")

    def handle_instant_command(self, command):
        """Handle instant commands like arm/disarm"""
        try:
            if command == 'arm':
                self.mpstate.master().mav.command_long_send(
                    self.mpstate.settings.target_system, 
                    self.mpstate.settings.target_component,
                    400, 0, 1, 0, 0, 0, 0, 0, 0
                )
                self.send_status_update("ARM command sent")
                
            elif command == 'disarm':
                self.mpstate.master().mav.command_long_send(
                    self.mpstate.settings.target_system, 
                    self.mpstate.settings.target_component,
                    400, 0, 0, 21196, 0, 0, 0, 0, 0
                )
                self.send_status_update("FORCE DISARM command sent")
                
        except Exception as e:
            print(f"WebSocket Bridge: Error executing instant command {command}: {e}")

    def handle_instant_mode_change(self, mode_data):
        """Handle instant mode changes"""
        try:
            mode_name = mode_data.get('name')
            mode_number = mode_data.get('number')
            
            if mode_number is not None:
                self.mpstate.master().mav.command_long_send(
                    self.mpstate.settings.target_system,
                    self.mpstate.settings.target_component,
                    176, 0, 1, mode_number, 0, 0, 0, 0, 0
                )
                self.send_status_update(f"Mode change to {mode_name.upper()} sent")
                
        except Exception as e:
            print(f"WebSocket Bridge: Error changing mode: {e}")

    def handle_get_vehicles(self):
        """Get available vehicles from MAVProxy"""
        try:
            vehicles = []
            print("WebSocket Bridge: Getting available vehicles...")
            
            # Method 1: Check current master (most reliable)
            if self.mpstate.master():
                print("WebSocket Bridge: Checking current master...")
                vehicle_info = self.get_vehicle_info(self.mpstate.master(), 0)
                if vehicle_info:
                    vehicles.append(vehicle_info)
                    print(f"WebSocket Bridge: Found vehicle from master: {vehicle_info['name']}")
            
            # Method 2: Check all masters if multiple exist
            if hasattr(self.mpstate, 'mav_master'):
                try:
                    masters = self.mpstate.mav_master()
                    if isinstance(masters, list):
                        print(f"WebSocket Bridge: Found {len(masters)} masters")
                        for i, master in enumerate(masters):
                            if master and master != self.mpstate.master():  # Avoid duplicate
                                vehicle_info = self.get_vehicle_info(master, i)
                                if vehicle_info:
                                    vehicles.append(vehicle_info)
                                    print(f"WebSocket Bridge: Found vehicle from master {i}: {vehicle_info['name']}")
                    elif masters and masters != self.mpstate.master():  # Single master different from current
                        vehicle_info = self.get_vehicle_info(masters, 0)
                        if vehicle_info:
                            vehicles.append(vehicle_info)
                            print(f"WebSocket Bridge: Found vehicle from single master: {vehicle_info['name']}")
                except Exception as e:
                    print(f"WebSocket Bridge: Error checking masters: {e}")
            
            # Method 3: Check modules for additional vehicles
            print("WebSocket Bridge: Checking modules...")
            for module_tuple in self.mpstate.modules:
                if isinstance(module_tuple, tuple) and len(module_tuple) >= 1:
                    module_instance = module_tuple[0]
                    module_name = getattr(module_instance, 'name', '')
                    
                    # Check for antenna tracker module
                    if module_name == 'antenna':
                        vehicle_info = {
                            "id": len(vehicles),
                            "name": "Antenna Tracker",
                            "type": "antenna",
                            "system_id": getattr(module_instance, 'target_system', 0),
                            "component_id": getattr(module_instance, 'target_component', 0),
                            "icon": "📡",
                            "status": "connected" if hasattr(module_instance, 'link') and module_instance.link else "disconnected"
                        }
                        vehicles.append(vehicle_info)
                        print(f"WebSocket Bridge: Found antenna tracker module")
                    
                    # Check for other vehicle types
                    elif module_name in ['plane', 'copter', 'rover', 'sub']:
                        vehicle_info = {
                            "id": len(vehicles),
                            "name": module_name.title(),
                            "type": module_name,
                            "system_id": getattr(module_instance, 'target_system', 0),
                            "component_id": getattr(module_instance, 'target_component', 0),
                            "icon": self.get_vehicle_icon(module_name),
                            "status": "connected" if hasattr(module_instance, 'link') and module_instance.link else "disconnected"
                        }
                        vehicles.append(vehicle_info)
                        print(f"WebSocket Bridge: Found {module_name} module")
            
            # Method 4: If still no vehicles, create a generic one from current connection
            if not vehicles and self.mpstate.master():
                print("WebSocket Bridge: Creating generic vehicle from current connection...")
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
                print("WebSocket Bridge: Created generic vehicle")
            
            # Send vehicles list to client
            self.send_message_to_client('vehicles_list', {
                "vehicles": vehicles,
                "count": len(vehicles),
                "current_vehicle": 0  # Default to first vehicle
            })
            
            print(f"WebSocket Bridge: Found {len(vehicles)} vehicles total")
            
        except Exception as e:
            print(f"WebSocket Bridge: Error getting vehicles: {e}")
            import traceback
            traceback.print_exc()
            
            # Send empty vehicles list
            self.send_message_to_client('vehicles_list', {
                "vehicles": [],
                "count": 0,
                "current_vehicle": 0
            })

    def get_vehicle_info(self, master, index):
        """Get vehicle information from a master connection"""
        try:
            if not master:
                print("WebSocket Bridge: Master is None")
                return None
                
            print(f"WebSocket Bridge: Getting vehicle info for master {index}")
            
            # Get vehicle type from HEARTBEAT
            heartbeat = master.messages.get('HEARTBEAT', None)
            vehicle_type = "Unknown"
            if heartbeat:
                vehicle_type = self.get_vehicle_type_string(heartbeat.type)
                print(f"WebSocket Bridge: Vehicle type from heartbeat: {vehicle_type}")
            else:
                print("WebSocket Bridge: No heartbeat message found")
            
            # Get system and component IDs
            system_id = getattr(master, 'target_system', 0)
            component_id = getattr(master, 'target_component', 0)
            print(f"WebSocket Bridge: System ID: {system_id}, Component ID: {component_id}")
            
            # Determine vehicle name and icon
            vehicle_name = f"{vehicle_type} {index + 1}" if index > 0 else vehicle_type
            icon = self.get_vehicle_icon_by_type(heartbeat.type if heartbeat else 0)
            
            # Check connection status
            status = "connected"
            if hasattr(master, 'link') and master.link:
                status = "connected" if master.link.connected else "disconnected"
            elif hasattr(master, 'connected'):
                status = "connected" if master.connected else "disconnected"
            
            print(f"WebSocket Bridge: Vehicle status: {status}")
            
            vehicle_info = {
                "id": index,
                "name": vehicle_name,
                "type": vehicle_type.lower(),
                "system_id": system_id,
                "component_id": component_id,
                "icon": icon,
                "status": status,
                "master_index": index
            }
            
            print(f"WebSocket Bridge: Created vehicle info: {vehicle_info}")
            return vehicle_info
            
        except Exception as e:
            print(f"WebSocket Bridge: Error getting vehicle info: {e}")
            import traceback
            traceback.print_exc()
            return None

    def get_vehicle_type_string(self, vehicle_type):
        """Convert MAVLink vehicle type to string"""
        vehicle_types = {
            0: "Generic",
            1: "Fixed Wing",
            2: "Quadrotor", 
            3: "Coaxial Helicopter",
            4: "Normal Helicopter",
            10: "Ground Rover",
            11: "Surface Boat",
            12: "Submarine",
            13: "Hexarotor",
            14: "Octorotor",
            15: "Tricopter",
            16: "Flapping Wing",
            17: "Kite",
            18: "Onboard Companion Controller",
            19: "Two-rotor VTOL",
            20: "Quad-rotor VTOL",
            21: "Tilt-rotor VTOL",
            22: "Classic VTOL",
            23: "VTOL Duo Tilt-rotor",
            24: "VTOL Quad Tilt-rotor",
            25: "VTOL Tilt-wing",
            26: "VTOL Reserved",
            27: "Gimbal",
            28: "ADS-B Transponder",
            29: "Parafoil",
            30: "Dodecarotor",
            31: "Camera",
            32: "Steerable Parachute"
        }
        return vehicle_types.get(vehicle_type, f"Type_{vehicle_type}")

    def get_vehicle_icon_by_type(self, vehicle_type):
        """Get icon for vehicle type"""
        icon_map = {
            0: "🚁",  # Generic
            1: "✈️",  # Fixed Wing
            2: "🚁",  # Quadrotor
            3: "🚁",  # Helicopter
            4: "🚁",  # Helicopter
            10: "🚗", # Ground Rover
            11: "🚤", # Surface Boat
            12: "🚢", # Submarine
            13: "🚁", # Hexarotor
            14: "🚁", # Octorotor
            15: "🚁", # Tricopter
            16: "🦋", # Flapping Wing
            17: "🪁", # Kite
            18: "📱", # Companion
            19: "🚁", # VTOL
            20: "🚁", # VTOL
            21: "🚁", # VTOL
            22: "🚁", # VTOL
            23: "🚁", # VTOL
            24: "🚁", # VTOL
            25: "🚁", # VTOL
            26: "🚁", # VTOL
            27: "📷", # Gimbal
            28: "📡", # ADS-B
            29: "🪂", # Parafoil
            30: "🚁", # Dodecarotor
            31: "📷", # Camera
            32: "🪂"  # Parachute
        }
        return icon_map.get(vehicle_type, "🚁")

    def get_vehicle_icon(self, vehicle_type):
        """Get icon for vehicle type string"""
        icon_map = {
            "plane": "✈️",
            "copter": "🚁", 
            "rover": "🚗",
            "sub": "🚢",
            "antenna": "📡",
            "generic": "🚁"
        }
        return icon_map.get(vehicle_type.lower(), "🚁")

    def handle_switch_vehicle(self, vehicle_data):
        """Handle vehicle switching"""
        try:
            vehicle_id = vehicle_data.get('id', 0)
            vehicle_name = vehicle_data.get('name', 'Unknown')
            
            print(f"WebSocket Bridge: Switching to vehicle {vehicle_id}: {vehicle_name}")
            
            # Update target system/component in MAVProxy settings
            if hasattr(self.mpstate, 'settings'):
                self.mpstate.settings.target_system = vehicle_data.get('system_id', 1)
                self.mpstate.settings.target_component = vehicle_data.get('component_id', 1)
            
            # Send confirmation
            self.send_status_update(f"Switched to {vehicle_name}")
            
            # Request updated vehicle state
            Thread(target=self.handle_get_vehicle_state).start()
            
        except Exception as e:
            print(f"WebSocket Bridge: Error switching vehicle: {e}")
            self.send_status_update("Error switching vehicle")

    def handle_debug_connection(self):
        """Debug connection status and send detailed info"""
        try:
            debug_info = {
                "mpstate_exists": hasattr(self, 'mpstate'),
                "master_exists": self.mpstate.master() is not None,
                "master_type": type(self.mpstate.master()).__name__ if self.mpstate.master() else None,
                "modules_count": len(self.mpstate.modules) if hasattr(self.mpstate, 'modules') else 0,
                "has_mav_master": hasattr(self.mpstate, 'mav_master'),
            }
            
            if self.mpstate.master():
                master = self.mpstate.master()
                debug_info.update({
                    "master_target_system": getattr(master, 'target_system', 'N/A'),
                    "master_target_component": getattr(master, 'target_component', 'N/A'),
                    "master_has_link": hasattr(master, 'link'),
                    "master_link_connected": master.link.connected if hasattr(master, 'link') and master.link else False,
                    "master_has_messages": hasattr(master, 'messages'),
                    "heartbeat_exists": 'HEARTBEAT' in master.messages if hasattr(master, 'messages') else False,
                })
                
                if hasattr(master, 'messages') and 'HEARTBEAT' in master.messages:
                    heartbeat = master.messages['HEARTBEAT']
                    debug_info.update({
                        "heartbeat_type": heartbeat.type,
                        "heartbeat_autopilot": heartbeat.autopilot,
                        "heartbeat_base_mode": heartbeat.base_mode,
                        "heartbeat_custom_mode": heartbeat.custom_mode,
                    })
            
            # Check modules
            module_info = []
            if hasattr(self.mpstate, 'modules'):
                for i, module_tuple in enumerate(self.mpstate.modules):
                    if isinstance(module_tuple, tuple) and len(module_tuple) >= 1:
                        module_instance = module_tuple[0]
                        module_name = getattr(module_instance, 'name', f'Module_{i}')
                        module_info.append({
                            "index": i,
                            "name": module_name,
                            "type": type(module_instance).__name__
                        })
            debug_info["modules"] = module_info
            
            print("WebSocket Bridge: Debug connection info:")
            for key, value in debug_info.items():
                print(f"  {key}: {value}")
            
            self.send_message_to_client('debug_info', debug_info)
            
        except Exception as e:
            print(f"WebSocket Bridge: Error in debug connection: {e}")
            import traceback
            traceback.print_exc()

    def send_message_to_client(self, msg_type, payload):
        if WEBSOCKET_CLIENT and self.server_loop and self.server_loop.is_running():
            message = json.dumps({'type': msg_type, 'payload': payload})
            asyncio.run_coroutine_threadsafe(
                WEBSOCKET_CLIENT.send(message),
                self.server_loop
            )

    def send_status_update(self, text):
        self.send_message_to_client('status', text)

    def send_reply_update(self, text):
        self.send_message_to_client('reply', text)

    def get_chat_module(self):
        """Helper method to get chat module from mpstate.modules list"""
        try:
            print(f"WebSocket Bridge: Searching in {len(self.mpstate.modules)} modules...")
            
            for i, module_item in enumerate(self.mpstate.modules):
                if isinstance(module_item, tuple) and len(module_item) >= 2:
                    module_instance = module_item[0]
                    module_file = module_item[1]
                    
                    module_name = getattr(module_instance, 'name', 'no_name')
                    module_type = type(module_instance).__name__
                    print(f"WebSocket Bridge: Module {i}: name='{module_name}', type='{module_type}'")
                    
                    if module_name == 'chat' or 'chat' in module_type.lower():
                        print(f"WebSocket Bridge: Found chat module at index {i}: {type(module_instance)}")
                        return module_instance
                        
        except Exception as e:
            print(f"WebSocket Bridge: Error accessing chat module: {e}")
            import traceback
            traceback.print_exc()
            
        print("WebSocket Bridge: Chat module not found")
        return None

def init(mpstate):
    return WebSocketBridgeModule(mpstate)