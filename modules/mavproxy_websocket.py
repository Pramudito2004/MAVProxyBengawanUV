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

WEBSOCKET_CLIENT = None

class WebSocketBridgeModule(mp_module.MPModule):
    def __init__(self, mpstate):
        super(WebSocketBridgeModule, self).__init__(mpstate, "websocket", "WebSocket to Chat Bridge")
        print("WebSocket Bridge: Initializing Enhanced Version...")
        self.server_loop = None
        self.server_thread = Thread(target=self.start_server, daemon=True)
        self.server_thread.start()

    def start_server(self):
        try:
            asyncio.run(self.main_server_loop())
        except Exception as e:
            print(f"WebSocket Bridge: Server thread crashed: {e}")

    async def main_server_loop(self):
        self.server_loop = asyncio.get_running_loop()
        allowed_origins = ["http://127.0.0.1:5500", "http://localhost:5500"]
        
        async with websockets.serve(self.handler, "localhost", 8765, origins=allowed_origins):
            print("WebSocket Bridge: Enhanced server started at ws://localhost:8765")
            print(f"WebSocket Bridge: Accepting connections from: {allowed_origins}")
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
                stream = p.open(format=pyaudio.paInt16, channels=1, rate=22050, input=True, frames_per_buffer=512)
                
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
                    wf.setframerate(22050)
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

        print("WebSocket Bridge: Chat module found, checking for chat_window...")
        
        # Try to access OpenAI through chat_window
        openai_handler = None
        
        # Method 1: Check if chat_window exists
        if hasattr(chat_module, 'chat_window') and chat_module.chat_window:
            if hasattr(chat_module.chat_window, 'chat_openai'):
                openai_handler = chat_module.chat_window.chat_openai
                print("WebSocket Bridge: Using chat_window.chat_openai")
        
        # Method 2: Try to create OpenAI handler directly
        if not openai_handler:
            print("WebSocket Bridge: Attempting to create OpenAI handler directly...")
            try:
                from MAVProxy.modules.mavproxy_chat import chat_openai
                openai_handler = chat_openai.chat_openai(
                    chat_module.mpstate, 
                    self.send_status_update, 
                    self.send_reply_update, 
                    chat_module.wait_for_command_ack
                )
                print("WebSocket Bridge: Created OpenAI handler directly")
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

            # Battery information
            battery = self.mpstate.master().messages.get('SYS_STATUS', None)
            if battery:
                vehicle_data['battery_percentage'] = battery.battery_remaining
                vehicle_data['telemetry'] = 80  # Placeholder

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