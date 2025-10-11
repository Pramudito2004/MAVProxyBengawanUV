// Enhanced Seva Web Interface Class
class SevaWebInterface {
    constructor() {
        this.socket = null;
        this.isRecording = false;
        this.isAIResponding = false;
        this.currentAIMessage = null;
        this.speechBuffer = "";
        
        // Map and waypoint management
        this.map = null;
        this.droneMarker = null;
        this.missionPolyline = null;
        this.waypoints = [];
        this.waypointMarkers = [];
        this.isMapInitializedToVehicle = false;
        
        // Default center coordinates (Yogyakarta area, Indonesia)
        this.defaultCenter = [-7.5905029284456145, 110.86565834980838];
        
        // UI Elements
        this.initializeUIElements();
        
        // Speech synthesis for TTS
        this.speechSynth = window.speechSynthesis;
        this.currentUtterance = null;
        this.isSpeaking = false;
        
        // Vehicle management
        this.availableVehicles = [];
        this.currentVehicle = null;
        
        // Vehicle state
        this.vehicleState = {
            armed: false,
            mode: 0,
            altitude: 0,
            speed: 0,
            pitch: 0,
            roll: 0,
            yaw: 0,
            gps_satellites: 0,
            hdop: 0,
            battery_percentage: 100,
            lat: 0,
            lon: 0
        };
        
        // Initialize components
        this.initializeMap();
        this.initializeEventListeners();
        this.connectWebSocket();
        
        // Update dashboard at 10Hz (every 100ms) for smooth HUD
        setInterval(() => this.requestVehicleState(), 100);
        
        // Request vehicles list after connection
        setTimeout(() => this.requestVehicles(), 2000);
    }
    
    initializeUIElements() {
        // Main controls
        this.recordButton = document.getElementById('recordButton');
        this.sendButton = document.getElementById('sendButton');
        this.textInput = document.getElementById('textInput');
        this.chatMessages = document.getElementById('chatMessages');
        this.statusBar = document.getElementById('statusBar');
        this.connectionStatus = document.getElementById('connectionStatus');
        this.armButton = document.getElementById('armButton');
        this.skipButton = document.getElementById('skipButton');
        
        // Telemetry displays
        this.currentMode = document.getElementById('currentMode');
        this.currentAltitude = document.getElementById('currentAltitude');
        this.airSpeed = document.getElementById('airSpeed');
        this.currentYaw = document.getElementById('currentYaw');
        this.groundSpeed = document.getElementById('groundSpeed');
        this.gpsStatus = document.getElementById('gpsStatus');
        this.hdopValue = document.getElementById('hdopValue');
        this.telemetrySignal = document.getElementById('telemetrySignal');
        this.gcsGpsStatus = document.getElementById('gcsGpsStatus');
        
        // Attitude indicator elements
        this.attitudeHorizon = document.querySelector('.attitude-horizon');
        this.attitudeDisplay = document.querySelector('.attitude-display');
        this.horizonLine = document.querySelector('.horizon-line');
        this.pitchValue = document.getElementById('pitchValue');
        this.rollValue = document.getElementById('rollValue');
        
        // HUD indicator elements
        this.airspeedDisplay = document.getElementById('airspeedDisplay');
        this.altitudeDisplay = document.getElementById('altitudeDisplay');
        this.headingDisplay = document.getElementById('headingDisplay');
        this.compassRose = document.getElementById('compassRose');
        
        // Status panel short displays
        this.gpsStatusShort = document.getElementById('gpsStatusShort');
        this.batteryShort = document.getElementById('batteryShort');
        this.altitudeShort = document.getElementById('altitudeShort');
        this.speedShort = document.getElementById('speedShort');
        
        // Vehicle switcher elements
        this.vehicleSwitcherBtn = document.getElementById('vehicleSwitcherBtn');
        this.vehicleDropdown = document.getElementById('vehicleDropdown');
        this.vehicleList = document.getElementById('vehicleList');
        this.currentVehicleName = document.getElementById('currentVehicleName');
        
        // Mission displays
        this.waypointCount = document.getElementById('waypointCount');
        this.totalDistance = document.getElementById('totalDistance');
        this.totalTime = document.getElementById('totalTime');
        this.currentWaypointNumber = document.getElementById('currentWaypointNumber');
        this.missionStatus = document.getElementById('missionStatus');
    }
    
    initializeMap() {
        // Initialize Leaflet map centered on specified coordinates
        this.map = L.map('map').setView(this.defaultCenter, 15);

        L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
            maxZoom: 19,
            attribution: '&copy; <a href="http://www.openstreetmap.org/copyright">OpenStreetMap</a>'
        }).addTo(this.map);
        
        // Create drone marker at specified coordinates
        const droneIcon = L.divIcon({
            className: 'drone-icon',
            html: '<div style="background: #10b981; color: white; border-radius: 50%; width: 30px; height: 30px; display: flex; align-items: center; justify-content: center; font-size: 18px; border: 2px solid white; box-shadow: 0 2px 8px rgba(0,0,0,0.3);">🛩️</div>',
            iconSize: [30, 30]
        });

        this.droneMarker = L.marker(this.defaultCenter, { 
            icon: droneIcon,
            rotationAngle: 0
        }).addTo(this.map);

        this.droneMarker.bindPopup("<b>Vehicle Location</b><br>Waiting for telemetry data...");

        // Initialize mission polyline
        this.missionPolyline = L.polyline([], { 
            color: '#0ea5e9', 
            weight: 3,
            opacity: 0.8
        }).addTo(this.map);
        
        console.log('Map initialized');
    }

    initializeEventListeners() {
        // Voice recording - Push to talk
        this.recordButton.addEventListener('mousedown', (e) => {
            e.preventDefault();
            this.startRecording();
        });
        this.recordButton.addEventListener('mouseup', (e) => {
            e.preventDefault();
            this.stopRecording();
        });
        this.recordButton.addEventListener('mouseleave', () => this.stopRecording());
        
        // Touch events for mobile
        this.recordButton.addEventListener('touchstart', (e) => {
            e.preventDefault();
            this.startRecording();
        });
        this.recordButton.addEventListener('touchend', (e) => {
            e.preventDefault();
            this.stopRecording();
        });
        
        // Text input
        this.sendButton.addEventListener('click', () => this.sendTextCommand());
        this.textInput.addEventListener('keypress', (e) => {
            if (e.key === 'Enter' && !this.isAIResponding) {
                this.sendTextCommand();
            }
        });

        // Arm/Disarm button
        this.armButton.addEventListener('click', () => this.toggleArmDisarm());
        
        // Skip button
        this.skipButton.addEventListener('click', () => this.skipSpeech());

        // Mode buttons
        document.querySelectorAll('.mode-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                const mode = e.target.dataset.mode;
                this.setFlightMode(mode);
            });
        });

        // Return to Launch button
        document.querySelector('.return-btn').addEventListener('click', () => {
            this.executeRTL();
        });

        // Handle window closing
        window.addEventListener('beforeunload', () => {
            if (this.currentUtterance) {
                this.speechSynth.cancel();
                this.isSpeaking = false;
                this.hideSkipButton();
            }
        });
        
        // Vehicle switcher event listeners
        this.vehicleSwitcherBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            this.toggleVehicleDropdown();
        });
        
        // Close dropdown when clicking outside
        document.addEventListener('click', (e) => {
            if (!this.vehicleSwitcherBtn.contains(e.target) && !this.vehicleDropdown.contains(e.target)) {
                this.closeVehicleDropdown();
            }
        });
        
        console.log('Event listeners initialized');
    }

    connectWebSocket() {
        // Prevent multiple connections
        if (this.socket && (this.socket.readyState === WebSocket.CONNECTING || this.socket.readyState === WebSocket.OPEN)) {
            console.log('WebSocket already connected or connecting');
            return;
        }

        try {
            this.socket = new WebSocket('ws://localhost:8765');
            
            this.socket.onopen = () => {
                console.log('WebSocket connected to MAVProxy');
                this.updateConnectionStatus(true);
                this.addSystemMessage('Connected to MAVProxy - Seva AI ready');
                
                // Center map on default coordinates when connected
                this.map.setView(this.defaultCenter, 15);
                console.log('Map centered on default coordinates on connection');
                
                // Request initial data
                setTimeout(() => {
                    this.requestVehicleState();
                    this.requestWaypoints();
                }, 1000);
            };

            this.socket.onmessage = (event) => {
                this.handleWebSocketMessage(event);
            };

            this.socket.onclose = () => {
                console.log('WebSocket connection closed');
                this.updateConnectionStatus(false);
                this.addSystemMessage('Disconnected from MAVProxy - Attempting reconnection...');
                
                // Auto-reconnect
                setTimeout(() => this.connectWebSocket(), 3000);
            };

            this.socket.onerror = (error) => {
                console.error('WebSocket error:', error);
                this.updateConnectionStatus(false);
            };

        } catch (error) {
            console.error('Failed to create WebSocket:', error);
            this.updateConnectionStatus(false);
        }
    }

    handleWebSocketMessage(event) {
        try {
            const message = JSON.parse(event.data);
            console.log('Received message:', message);

            switch (message.type) {
                case 'status':
                    this.updateStatus(message.payload);
                    break;
                case 'reply':
                    this.appendAIReply(message.payload);
                    break;
                case 'user_input':
                    this.textInput.value = message.payload;
                    break;
                case 'voice_text_ready':
                    this.textInput.value = message.payload;
                    this.processVoiceText(message.payload);
                    break;
                case 'vehicle_state':
                    this.updateDashboardFromVehicleState(message.payload);
                    break;
                case 'waypoints_data':
                    this.updateWaypoints(message.payload);
                    break;
                case 'vehicles_list':
                    this.updateVehiclesList(message.payload);
                    break;
                case 'debug_info':
                    this.displayDebugInfo(message.payload);
                    break;
                default:
                    console.log('Unknown message type:', message.type);
            }
        } catch (error) {
            console.error('Error parsing WebSocket message:', error);
        }
    }

    updateWaypoints(data) {
        console.log('Updating waypoints:', data);
        
        if (data.waypoints && data.waypoints.length > 0) {
            this.waypoints = data.waypoints;
            
            // Update UI displays
            if (this.waypointCount) this.waypointCount.textContent = `${data.count} Waypoints`;
            if (this.totalDistance) this.totalDistance.textContent = `${data.total_distance.toFixed(1)} meters`;
            if (this.totalTime) this.totalTime.textContent = `${data.estimated_time.toFixed(1)} seconds`;
            if (this.currentWaypointNumber) this.currentWaypointNumber.textContent = `WP ${data.current_waypoint}`;
            if (this.missionStatus) this.missionStatus.textContent = data.count > 0 ? 'Mission Loaded' : 'No Mission';
            
            // Display waypoints on map
            this.displayWaypointsOnMap(data.waypoints);
            
            // Add system message
            this.addSystemMessage(`Mission loaded: ${data.count} waypoints, ${data.total_distance.toFixed(0)}m total distance`);
            
            console.log(`Displayed ${data.count} waypoints on map`);
        } else {
            // No waypoints
            if (this.waypointCount) this.waypointCount.textContent = '0 Waypoints';
            if (this.totalDistance) this.totalDistance.textContent = '0 meters';
            if (this.totalTime) this.totalTime.textContent = '0 seconds';
            if (this.missionStatus) this.missionStatus.textContent = 'No Mission';
            
            // Clear map
            this.clearWaypointsFromMap();
        }
    }

    displayWaypointsOnMap(waypoints) {
        // Clear existing waypoint markers
        this.clearWaypointsFromMap();
        
        // Add new waypoint markers
        waypoints.forEach((wp, index) => {
            if (wp.lat && wp.lon && wp.lat !== 0 && wp.lon !== 0) {
                const marker = L.marker([wp.lat, wp.lon], {
                    icon: L.divIcon({
                        className: 'waypoint-marker',
                        html: `<div style="background: #0ea5e9; color: white; border-radius: 50%; width: 25px; height: 25px; display: flex; align-items: center; justify-content: center; font-weight: bold; font-size: 11px; border: 2px solid white; box-shadow: 0 2px 6px rgba(0,0,0,0.3);">${index}</div>`,
                        iconSize: [25, 25]
                    })
                }).addTo(this.map);
                
                // Popup with waypoint details
                let popupContent = `<b>Waypoint ${index}</b><br>`;
                popupContent += `Alt: ${wp.alt}m<br>`;
                popupContent += `Cmd: ${wp.command}<br>`;
                popupContent += `Lat: ${wp.lat.toFixed(6)}<br>`;
                popupContent += `Lon: ${wp.lon.toFixed(6)}`;
                
                marker.bindPopup(popupContent);
                this.waypointMarkers.push(marker);
            }
        });
        
        // Update polyline with waypoint path
        const validWaypoints = waypoints.filter((wp, index) => {
        return index > 0 && // Skip waypoint 0
            wp.lat && wp.lon && 
            Math.abs(wp.lat) > 0.0001 && 
            Math.abs(wp.lon) > 0.0001 &&
            Math.abs(wp.lat) <= 90 && 
            Math.abs(wp.lon) <= 180;
    });
        if (validWaypoints.length > 0) {
            const latLngs = validWaypoints.map(wp => [wp.lat, wp.lon]);
            this.missionPolyline.setLatLngs(latLngs);
            
            // Auto-zoom to fit mission if we have multiple points
            if (latLngs.length > 1) {
                // Include drone position if available
                const allPoints = [...latLngs];
                if (this.vehicleState.lat !== 0 && this.vehicleState.lon !== 0) {
                    allPoints.push([this.vehicleState.lat, this.vehicleState.lon]);
                }
                
                const bounds = L.latLngBounds(allPoints);
                this.map.fitBounds(bounds, { padding: [30, 30] });
            }
        }
    }

    clearWaypointsFromMap() {
        // Remove existing waypoint markers
        this.waypointMarkers.forEach(marker => {
            this.map.removeLayer(marker);
        });
        this.waypointMarkers = [];
        
        // Clear polyline
        this.missionPolyline.setLatLngs([]);
    }

    requestWaypoints() {
        if (this.socket && this.socket.readyState === WebSocket.OPEN) {
            this.socket.send(JSON.stringify({ action: 'get_waypoints' }));
            console.log('Requested waypoints from MAVProxy');
        }
    }

    updateDashboardFromVehicleState(data) {
        Object.assign(this.vehicleState, data);
        
        // Debug logging for GPS/Telemetry data (uncomment to debug)
        console.log('GPS Sats:', data.gps_satellites, 'HDOP:', data.hdop, 'Telemetry:', data.telemetry);
        
        // Update ARM/DISARM button
        if (data.armed !== undefined) {
            this.armButton.textContent = data.armed ? 'DISARM' : 'ARM';
            this.armButton.className = data.armed ? 'control-btn arm-btn disarm' : 'control-btn arm-btn';
        }

        // Update flight mode
        if (data.mode !== undefined) {
            const modeString = this.getModeString(data.mode);
            if (this.currentMode) this.currentMode.textContent = modeString;
            this.updateModeButtons(modeString.toLowerCase());
        }

        // Update attitude indicator (HUD) with pitch and roll
        if (data.pitch !== undefined && data.roll !== undefined) {
            this.updateAttitudeIndicator(data.pitch, data.roll);
        }
        
        // Update HUD indicators with real data
        if (data.air_speed !== undefined && this.airspeedDisplay) {
            this.airspeedDisplay.textContent = `${data.air_speed.toFixed(1)} m/s`;
        }
        
        if (data.altitude !== undefined && this.altitudeDisplay) {
            this.altitudeDisplay.textContent = `${data.altitude.toFixed(1)} m`;
        }
        
        if (data.yaw !== undefined) {
            this.updateHeadingIndicator(data.yaw);
        }

        // Update detailed telemetry
        if (data.altitude !== undefined && this.currentAltitude) {
            this.currentAltitude.textContent = `${data.altitude.toFixed(1)} m`;
            this.altitudeShort.textContent = `${data.altitude.toFixed(0)}m`;
        }
        if (data.air_speed !== undefined && this.airSpeed) {
            this.airSpeed.textContent = `${data.air_speed.toFixed(1)} m/s`;
            this.speedShort.textContent = `${data.air_speed.toFixed(0)}m/s`;
        }
        if (data.ground_speed !== undefined && this.groundSpeed) {
            this.groundSpeed.textContent = `${data.ground_speed.toFixed(1)} m/s`;
        }
        if (data.yaw !== undefined && this.currentYaw) {
            this.currentYaw.textContent = `${data.yaw.toFixed(1)}°`;
        }
        if (data.gps_satellites !== undefined) {
            // Update GPS satellite count display
            if (this.gpsStatus) {
                const satCount = data.gps_satellites || 0;
                this.gpsStatus.textContent = `${satCount} Sat`;
                
                // Color code based on satellite count
                if (satCount >= 8) {
                    this.gpsStatus.style.color = '#10b981'; // Green - Excellent
                } else if (satCount >= 6) {
                    this.gpsStatus.style.color = '#fbbf24'; // Yellow - Good
                } else if (satCount >= 4) {
                    this.gpsStatus.style.color = '#f97316'; // Orange - Fair
                } else {
                    this.gpsStatus.style.color = '#ef4444'; // Red - Poor/No Fix
                }
            }
            
            if (this.gpsStatusShort) {
                this.gpsStatusShort.textContent = `${data.gps_satellites || 0} SAT`;
            }
            
            // Update GPS status indicator
            if (this.gcsGpsStatus) {
                const satCount = data.gps_satellites || 0;
                if (satCount >= 6) {
                    this.gcsGpsStatus.textContent = '3D Fix';
                    this.gcsGpsStatus.className = 'telemetry-value gcs-gps-status fix-3d';
                } else if (satCount >= 4) {
                    this.gcsGpsStatus.textContent = '2D Fix';
                    this.gcsGpsStatus.className = 'telemetry-value gcs-gps-status fix-2d';
                } else {
                    this.gcsGpsStatus.textContent = 'No Fix';
                    this.gcsGpsStatus.className = 'telemetry-value gcs-gps-status';
                }
            }
        }
        
        if (data.hdop !== undefined && this.hdopValue) {
            const hdopVal = data.hdop || 99.9;
            this.hdopValue.textContent = hdopVal.toFixed(1);
            
            // Color code HDOP (lower is better)
            if (hdopVal <= 1.0) {
                this.hdopValue.style.color = '#10b981'; // Green - Excellent
            } else if (hdopVal <= 2.0) {
                this.hdopValue.style.color = '#fbbf24'; // Yellow - Good
            } else if (hdopVal <= 5.0) {
                this.hdopValue.style.color = '#f97316'; // Orange - Fair
            } else {
                this.hdopValue.style.color = '#ef4444'; // Red - Poor
            }
        }
        
        if (data.telemetry !== undefined && this.telemetrySignal) {
            const telemetryVal = data.telemetry || 0;
            this.telemetrySignal.textContent = `${telemetryVal}%`;
            
            // Color code telemetry signal strength
            if (telemetryVal >= 70) {
                this.telemetrySignal.style.color = '#10b981'; // Green - Strong
            } else if (telemetryVal >= 40) {
                this.telemetrySignal.style.color = '#fbbf24'; // Yellow - Fair
            } else {
                this.telemetrySignal.style.color = '#ef4444'; // Red - Weak
            }
        }
        if (data.battery_percentage !== undefined && this.batteryShort) {
            this.batteryShort.textContent = `${data.battery_percentage}%`;
        }

        // Update map with vehicle position
        if (data.lat !== undefined && data.lon !== undefined && data.lat !== 0 && data.lon !== 0) {
            const newLatLng = [data.lat, data.lon];
            this.droneMarker.setLatLng(newLatLng);
            
            // Update popup with current data
            let popupContent = '<b>Vehicle Position</b><br>';
            popupContent += `Alt: ${(data.altitude || 0).toFixed(1)}m<br>`;
            popupContent += `Speed: ${(data.air_speed || 0).toFixed(1)}m/s<br>`;
            popupContent += `GPS: ${data.gps_satellites || 0} sats<br>`;
            popupContent += `Mode: ${this.getModeString(data.mode || 0)}`;
            this.droneMarker.bindPopup(popupContent);
            
            // Auto-center map on first GPS fix or use default center
            if (!this.isMapInitializedToVehicle) {
                // If we have valid GPS coordinates, use them; otherwise use default center
                if (data.lat !== 0 && data.lon !== 0 && Math.abs(data.lat) > 0.0001 && Math.abs(data.lon) > 0.0001) {
                    this.map.setView(newLatLng, 15);
                    console.log('Map centered on vehicle GPS position');
                } else {
                    this.map.setView(this.defaultCenter, 15);
                    console.log('Map centered on default coordinates (no valid GPS)');
                }
                this.isMapInitializedToVehicle = true;
            }
        }
    }

    processVoiceText(text) {
        this.addUserMessage(text);
        this.isAIResponding = true;
        this.disableInputs();
        this.currentAIMessage = null;
        this.updateStatus('Seva is processing...');
    }

    updateConnectionStatus(connected) {
        if (connected) {
            this.connectionStatus.textContent = '🔗 Connected';
            this.connectionStatus.className = 'connection-status status-connected';
        } else {
            this.connectionStatus.textContent = '🔗 Connect';
            this.connectionStatus.className = 'connection-status status-disconnected';
        }
    }

    updateStatus(statusText) {
        this.statusBar.textContent = statusText;
        
        // Check if AI response is complete
        const finalStatuses = ["completed", "failed", "cancelled", "expired", "done"];
        if (finalStatuses.some(status => statusText.toLowerCase().includes(status))) {
            this.isAIResponding = false;
            this.enableInputs();
            
            // Process any remaining speech buffer
            if (this.speechBuffer.trim()) {
                this.speakText(this.speechBuffer);
                this.speechBuffer = "";
            }
        }
    }

    addUserMessage(text) {
        const messageDiv = document.createElement('div');
        messageDiv.className = 'message user-message';
        messageDiv.textContent = text;
        this.chatMessages.appendChild(messageDiv);
        this.scrollToBottom();
    }

    addSystemMessage(text) {
        const messageDiv = document.createElement('div');
        messageDiv.className = 'message system-message';
        messageDiv.textContent = text;
        this.chatMessages.appendChild(messageDiv);
        this.scrollToBottom();
    }

    appendAIReply(text) {
        if (!this.currentAIMessage) {
            this.currentAIMessage = document.createElement('div');
            this.currentAIMessage.className = 'message ai-message';
            this.chatMessages.appendChild(this.currentAIMessage);
        }
        
        this.currentAIMessage.textContent += text;
        this.scrollToBottom();

        // Buffer text for speech synthesis
        this.speechBuffer += text;
        this.processSpeechBuffer();
    }

    processSpeechBuffer() {
        const sentences = this.speechBuffer.match(/[^.!?\n]*[.!?\n]/g);
        
        if (sentences) {
            sentences.forEach(sentence => {
                if (sentence.trim()) {
                    this.speakText(sentence.trim());
                }
            });
            
            this.speechBuffer = this.speechBuffer.replace(/[^.!?\n]*[.!?\n]/g, '');
        }
    }

    speakText(text) {
        if (!this.speechSynth || !text.trim()) return;

        const utterance = new SpeechSynthesisUtterance(text);
        utterance.lang = 'id-ID'; // Indonesian language
        utterance.rate = 0.9;
        utterance.pitch = 1.2; // Higher pitch for female voice
        utterance.volume = 0.8;

        // Try to find an Indonesian female voice
        const voices = this.speechSynth.getVoices();
        const indonesianFemaleVoice = voices.find(voice => 
            voice.lang.startsWith('id') && 
            (voice.name.toLowerCase().includes('female') || 
             voice.name.toLowerCase().includes('woman') ||
             voice.name.toLowerCase().includes('zira') ||
             voice.name.toLowerCase().includes('hazel') ||
             voice.name.toLowerCase().includes('susan'))
        );
        
        if (indonesianFemaleVoice) {
            utterance.voice = indonesianFemaleVoice;
        } else {
            // Fallback: try to find any Indonesian voice
            const indonesianVoice = voices.find(voice => voice.lang.startsWith('id'));
            if (indonesianVoice) {
                utterance.voice = indonesianVoice;
            }
        }

        // Track speech state
        this.isSpeaking = true;
        this.currentUtterance = utterance;
        this.showSkipButton();

        // Handle speech events
        utterance.onstart = () => {
            this.isSpeaking = true;
            this.showSkipButton();
        };

        utterance.onend = () => {
            this.isSpeaking = false;
            this.hideSkipButton();
        };

        utterance.onerror = () => {
            this.isSpeaking = false;
            this.hideSkipButton();
        };

        this.speechSynth.speak(utterance);
    }

    scrollToBottom() {
        this.chatMessages.scrollTop = this.chatMessages.scrollHeight;
    }

    showSkipButton() {
        this.skipButton.style.display = 'flex';
    }

    hideSkipButton() {
        this.skipButton.style.display = 'none';
    }

    skipSpeech() {
        if (this.speechSynth && this.isSpeaking) {
            this.speechSynth.cancel();
            this.isSpeaking = false;
            this.currentUtterance = null;
            this.hideSkipButton();
            this.updateStatus('Speech skipped');
        }
    }

    startRecording() {
        if (this.isRecording || this.isAIResponding) return;

        this.isRecording = true;
        this.recordButton.classList.add('recording');
        this.recordButton.textContent = '⏹️';
        this.disableInputs();
        this.updateStatus('Recording... (hold button and speak)');

        if (this.socket && this.socket.readyState === WebSocket.OPEN) {
            this.socket.send(JSON.stringify({ action: 'start_recording' }));
        }
    }

    stopRecording() {
        if (!this.isRecording) return;

        this.isRecording = false;
        this.recordButton.classList.remove('recording');
        this.recordButton.textContent = '🎙️';
        this.updateStatus('Processing voice...');

        if (this.socket && this.socket.readyState === WebSocket.OPEN) {
            this.socket.send(JSON.stringify({ action: 'stop_recording' }));
        }
    }

    sendTextCommand() {
        const text = this.textInput.value.trim();
        if (!text || this.isAIResponding) return;

        if (this.handleInstantCommands(text)) {
            this.textInput.value = '';
            return;
        }

        // Stop any current speech when sending new command
        if (this.isSpeaking) {
            this.skipSpeech();
        }

        this.addUserMessage(text);
        this.textInput.value = '';
        this.isAIResponding = true;
        this.disableInputs();
        this.currentAIMessage = null;

        if (this.socket && this.socket.readyState === WebSocket.OPEN) {
            this.socket.send(JSON.stringify({ action: 'send_text', payload: text }));
        }
    }

    handleInstantCommands(text) {
        const lowerText = text.toLowerCase();
        
        // Mode commands
        const modeCommands = { 
            'auto': 10, 'qloiter': 19, 'qland': 20, 'manual': 0, 
            'qstabilize': 17, 'fbwa': 5, 'guided': 15, 'rtl': 11 
        };

        for (const [modeName, modeNumber] of Object.entries(modeCommands)) {
            if (lowerText === modeName || lowerText === `set ${modeName}` || lowerText === `mode ${modeName}`) {
                this.executeInstantModeChange(modeName, modeNumber);
                this.addSystemMessage(`Command executed: Switching to ${modeName.toUpperCase()} mode`);
                return true;
            }
        }

        // Arm/Disarm commands
        const armKeywords = ['arm', 'arming', 'enable motors'];
        const disarmKeywords = ['disarm', 'disarming', 'disable motors', 'emergency stop'];
        
        if (disarmKeywords.some(keyword => lowerText.includes(keyword))) {
            this.executeInstantCommand('disarm');
            this.addSystemMessage('Command executed: FORCE DISARM');
            return true;
        }
        
        if (armKeywords.some(keyword => lowerText.includes(keyword))) {
            this.executeInstantCommand('arm');
            this.addSystemMessage('Command executed: ARM MOTORS');
            return true;
        }

        // RTL command
        if (lowerText.includes('return to launch') || lowerText === 'rtl') {
            this.executeRTL();
            return true;
        }

        // Show mission command
        if (lowerText.includes('show mission') || lowerText.includes('load mission') || lowerText === 'mission') {
            this.requestWaypoints();
            this.addSystemMessage('Loading mission data...');
            return true;
        }

        return false;
    }

    executeInstantCommand(command) {
        if (this.socket && this.socket.readyState === WebSocket.OPEN) {
            this.socket.send(JSON.stringify({ action: 'instant_command', payload: command }));
        }
    }

    executeInstantModeChange(modeName, modeNumber) {
        if (this.socket && this.socket.readyState === WebSocket.OPEN) {
            this.socket.send(JSON.stringify({ 
                action: 'instant_mode_change', 
                payload: { name: modeName, number: modeNumber }
            }));
        }
        
        this.updateModeButtons(modeName);
        if (this.currentMode) {
            this.currentMode.textContent = modeName.charAt(0).toUpperCase() + modeName.slice(1);
        }
    }

    updateModeButtons(activeMode) {
        document.querySelectorAll('.mode-btn').forEach(btn => {
            btn.classList.remove('active');
            if (btn.dataset.mode.toLowerCase() === activeMode.toLowerCase()) {
                btn.classList.add('active');
            }
        });
    }

    setFlightMode(mode) {
        const modeNumbers = { 
            'manual': 0, 'auto': 10, 'qloiter': 19, 'qland': 20, 
            'qstabilize': 17, 'fbwa': 5 
        };
        const modeNumber = modeNumbers[mode.toLowerCase()];
        if (modeNumber !== undefined) {
            this.executeInstantModeChange(mode, modeNumber);
        }
    }

    toggleArmDisarm() {
        if (this.vehicleState.armed) {
            this.executeInstantCommand('disarm');
            this.addSystemMessage('Manual DISARM command sent');
        } else {
            this.executeInstantCommand('arm');
            this.addSystemMessage('Manual ARM command sent');
        }
    }

    executeRTL() {
        if (this.socket && this.socket.readyState === WebSocket.OPEN) {
            this.socket.send(JSON.stringify({ 
                action: 'instant_mode_change', 
                payload: { name: 'rtl', number: 11 }
            }));
        }
        this.addSystemMessage('Return to Launch initiated');
    }

    requestVehicleState() {
        if (this.socket && this.socket.readyState === WebSocket.OPEN) {
            this.socket.send(JSON.stringify({ action: 'get_vehicle_state' }));
        }
    }

    getModeString(modeNumber) {
        const modes = { 
            0: 'MANUAL', 1: 'CIRCLE', 2: 'STABILIZE', 3: 'TRAINING', 4: 'ACRO', 
            5: 'FBWA', 6: 'FBWB', 7: 'CRUISE', 8: 'AUTOTUNE', 10: 'AUTO', 
            11: 'RTL', 12: 'LOITER', 13: 'TAKEOFF', 14: 'AVOID_ADSB', 15: 'GUIDED', 
            16: 'INITIALIZING', 17: 'QSTABILIZE', 18: 'QHOVER', 19: 'QLOITER', 
            20: 'QLAND', 21: 'QRTL', 22: 'QAUTOTUNE', 23: 'QACRO' 
        };
        return modes[modeNumber] || `MODE_${modeNumber}`;
    }

    disableInputs() {
        this.sendButton.disabled = true;
        this.textInput.disabled = true;
        this.recordButton.disabled = true;
    }

    enableInputs() {
        this.sendButton.disabled = false;
        this.textInput.disabled = false;
        this.recordButton.disabled = false;
        if (this.textInput) this.textInput.focus();
    }

    sendMessage(action, payload = null) {
        if (this.socket && this.socket.readyState === WebSocket.OPEN) {
            this.socket.send(JSON.stringify({ action, payload }));
        }
    }

    // Vehicle switching methods
    requestVehicles() {
        if (this.socket && this.socket.readyState === WebSocket.OPEN) {
            this.socket.send(JSON.stringify({ action: 'get_vehicles' }));
            console.log('Requested vehicles list from MAVProxy');
        }
    }

    debugConnection() {
        if (this.socket && this.socket.readyState === WebSocket.OPEN) {
            this.socket.send(JSON.stringify({ action: 'debug_connection' }));
            console.log('Requested debug connection info from MAVProxy');
            this.updateStatus('Requesting debug info...');
        } else {
            this.updateStatus('Not connected to MAVProxy - cannot debug');
        }
    }

    displayDebugInfo(debugInfo) {
        console.log('Debug connection info:', debugInfo);
        
        // Display debug info in status bar
        let debugText = 'Debug Info: ';
        if (debugInfo.master_exists) {
            debugText += `Master: ${debugInfo.master_type}, `;
            debugText += `Modules: ${debugInfo.modules_count}, `;
            if (debugInfo.heartbeat_exists) {
                debugText += `Vehicle Type: ${debugInfo.heartbeat_type}, `;
                debugText += `Mode: ${debugInfo.heartbeat_custom_mode}`;
            } else {
                debugText += 'No Heartbeat';
            }
        } else {
            debugText += 'No Master Connection';
        }
        
        this.updateStatus(debugText);
        
        // Also log detailed info to console
        console.log('=== MAVProxy Connection Debug ===');
        for (const [key, value] of Object.entries(debugInfo)) {
            console.log(`${key}: ${JSON.stringify(value)}`);
        }
        console.log('================================');
    }

    updateVehiclesList(data) {
        console.log('Updating vehicles list:', data);
        
        this.availableVehicles = data.vehicles || [];
        
        if (this.availableVehicles.length === 0) {
            this.currentVehicleName.textContent = 'No Vehicles';
            this.vehicleList.innerHTML = '<div class="vehicle-item loading">No vehicles detected</div>';
            return;
        }
        
        // Update vehicle list in dropdown
        this.vehicleList.innerHTML = '';
        
        this.availableVehicles.forEach((vehicle, index) => {
            const vehicleItem = document.createElement('div');
            vehicleItem.className = 'vehicle-item';
            vehicleItem.dataset.vehicleId = vehicle.id;
            
            const statusClass = vehicle.status === 'connected' ? 'connected' : 'disconnected';
            const statusIcon = vehicle.status === 'connected' ? '🟢' : '🔴';
            
            vehicleItem.innerHTML = `
                <span class="vehicle-icon">${vehicle.icon}</span>
                <span class="vehicle-name">${vehicle.name}</span>
                <span class="vehicle-status ${statusClass}">${statusIcon}</span>
            `;
            
            vehicleItem.addEventListener('click', () => {
                this.switchVehicle(vehicle);
                this.closeVehicleDropdown();
            });
            
            this.vehicleList.appendChild(vehicleItem);
        });
        
        // Set current vehicle (first one by default)
        if (!this.currentVehicle && this.availableVehicles.length > 0) {
            this.setCurrentVehicle(this.availableVehicles[0]);
        }
        
        console.log(`Updated vehicles list: ${this.availableVehicles.length} vehicles`);
    }

    setCurrentVehicle(vehicle) {
        this.currentVehicle = vehicle;
        
        const statusIcon = vehicle.status === 'connected' ? '🟢' : '🔴';
        this.currentVehicleName.textContent = `${vehicle.icon} ${vehicle.name}`;
        
        // Update selected state in dropdown
        this.vehicleList.querySelectorAll('.vehicle-item').forEach(item => {
            item.classList.remove('selected');
            if (parseInt(item.dataset.vehicleId) === vehicle.id) {
                item.classList.add('selected');
            }
        });
        
        console.log(`Current vehicle set to: ${vehicle.name}`);
    }

    switchVehicle(vehicle) {
        if (!vehicle) return;
        
        console.log(`Switching to vehicle: ${vehicle.name}`);
        
        if (this.socket && this.socket.readyState === WebSocket.OPEN) {
            this.socket.send(JSON.stringify({ 
                action: 'switch_vehicle', 
                payload: vehicle 
            }));
        }
        
        this.setCurrentVehicle(vehicle);
        this.addSystemMessage(`Switched to ${vehicle.name}`);
        
        // Request updated vehicle state and waypoints
        setTimeout(() => {
            this.requestVehicleState();
            this.requestWaypoints();
        }, 500);
    }

    toggleVehicleDropdown() {
        const isOpen = this.vehicleDropdown.classList.contains('show');
        
        if (isOpen) {
            this.closeVehicleDropdown();
        } else {
            this.openVehicleDropdown();
        }
    }

    openVehicleDropdown() {
        this.vehicleDropdown.classList.add('show');
        this.vehicleSwitcherBtn.classList.add('open');
        
        // Request fresh vehicles list when opening
        this.requestVehicles();
    }

    closeVehicleDropdown() {
        this.vehicleDropdown.classList.remove('show');
        this.vehicleSwitcherBtn.classList.remove('open');
    }

    updateAttitudeIndicator(pitch, roll) {
        /**
         * Update the attitude indicator (HUD) based on pitch and roll values
         * This works like Mission Planner's HUD:
         * - Roll rotates the horizon (sky/ground)
         * - Pitch moves the horizon up/down
         * - The viewport (black border box) stays FIXED
         */
        if (!this.attitudeHorizon) return;
        
        // Clamp pitch to reasonable values (-90 to +90 degrees)
        pitch = Math.max(-90, Math.min(90, pitch));
        
        // Clamp roll to reasonable values (-180 to +180 degrees)  
        roll = Math.max(-180, Math.min(180, roll));
        
        // Calculate pitch offset (pixels per degree - adjust this for sensitivity)
        // Positive pitch = nose up = horizon moves down (more sky visible)
        const pitchPixelsPerDegree = 3; // Adjust this value for more/less sensitivity
        const pitchOffset = -pitch * pitchPixelsPerDegree;
        
        // Apply transform to the HORIZON only (not the entire viewport)
        // This rotates and translates the sky/ground background
        this.attitudeHorizon.style.transform = `rotate(${roll}deg) translateY(${pitchOffset}px)`;
        
        // Update numeric displays
        if (this.pitchValue) {
            this.pitchValue.textContent = `${pitch.toFixed(1)}°`;
        }
        if (this.rollValue) {
            this.rollValue.textContent = `${roll.toFixed(1)}°`;
        }
        
        // Debug logging (optional - comment out in production)
        // console.log(`HUD Update - Pitch: ${pitch.toFixed(1)}°, Roll: ${roll.toFixed(1)}°`);
    }

    updateHeadingIndicator(heading) {
        /**
         * Update the compass rose to show current heading
         * Heading is in degrees (0-360)
         */
        if (!this.compassRose || !this.headingDisplay) return;
        
        // Ensure heading is 0-360
        heading = ((heading % 360) + 360) % 360;
        
        // Rotate the compass rose (counter-clockwise to show correct heading)
        // Negative because compass rotates opposite to aircraft
        this.compassRose.style.transform = `rotate(${-heading}deg)`;
        
        // Update numeric heading display
        const headingStr = Math.round(heading).toString().padStart(3, '0');
        this.headingDisplay.textContent = `${headingStr}°`;
    }
}

// Global functions for modal
function showApiKeyModal() {
    document.getElementById('apiKeyModal').style.display = 'block';
    document.getElementById('apiKeyInput').focus();
}

function hideApiKeyModal() {
    document.getElementById('apiKeyModal').style.display = 'none';
}

function setApiKey() {
    const apiKey = document.getElementById('apiKeyInput').value.trim();
    if (apiKey) {
        if (sevaInterface.socket && sevaInterface.socket.readyState === WebSocket.OPEN) {
            sevaInterface.socket.send(JSON.stringify({ 
                action: 'set_api_key', 
                payload: apiKey 
            }));
        }
        hideApiKeyModal();
        sevaInterface.addSystemMessage('OpenAI API Key updated successfully');
    }
}

// Initialize interface when page loads
let sevaInterface;
document.addEventListener('DOMContentLoaded', () => {
    sevaInterface = new SevaWebInterface();
    
    // Add welcome messages
    setTimeout(() => {
        if (sevaInterface.chatMessages.children.length <= 2) { // Only add if not many messages already
            sevaInterface.addSystemMessage('Enhanced GCS Interface Ready');
            sevaInterface.addSystemMessage('Voice commands, mission planning, and real-time telemetry active');
        }
    }, 1500);
});

// Handle modal keyboard events
document.addEventListener('keydown', (e) => {
    const modal = document.getElementById('apiKeyModal');
    if (modal && modal.style.display === 'block') {
        if (e.key === 'Enter') {
            setApiKey();
        } else if (e.key === 'Escape') {
            hideApiKeyModal();
        }
    }
});