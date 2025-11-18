// ============================================================================
// SEVA WEB INTERFACE - Main JavaScript File
// ============================================================================
// This file handles:
// - WebSocket connection to MAVProxy
// - Voice and text commands
// - Real-time telemetry display (HUD, map, etc.)
// - Flight mode controls
// - Vehicle messages
// ============================================================================

class SevaWebInterface {
    constructor() {
        // Connection status
        this.socket = null;
        
        // Recording and AI status
        this.isRecording = false;
        this.isAIResponding = false;
        this.currentAIMessage = null;
        this.currentAIMessageText = '';  // Buffer for AI message text (before markdown conversion)
        this.speechBuffer = "";  // Buffer for text-to-speech
        
        // Map and waypoint management
        this.map = null;
        this.droneMarker = null;
        this.missionPolyline = null;
        this.waypoints = [];
        this.waypointMarkers = [];
        this.isMapInitializedToVehicle = false;
        
        // Default map center (Lanud Sutan Syahrir)
        this.defaultCenter = [-0.8770044874841701, 100.35248661805791];
        
        // Get references to all HTML elements
        this.initializeUIElements();
        
        // Text-to-speech setup
        this.speechSynth = window.speechSynthesis;
        this.currentUtterance = null;
        this.isSpeaking = false;
        
        // Vehicle management
        this.availableVehicles = [];
        this.currentVehicle = null;
        
        // Vehicle telemetry state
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
        
        // Vehicle messages storage
        this.vehicleMessages = [];
        this.maxMessages = 100;  // Keep last 100 messages
        
        // Initialize everything
        this.initializeMap();
        this.initializeEventListeners();
        this.connectWebSocket();
        
        // Update telemetry at 10Hz (every 100ms) for smooth display
        setInterval(() => this.requestVehicleState(), 100);
        
        // Request waypoints every 5 seconds to keep mission data updated
        setInterval(() => this.requestWaypoints(), 5000);
        
        // Request vehicles list after connection
        setTimeout(() => this.requestVehicles(), 2000);
    }
    
    // ========================================================================
    // INITIALIZATION FUNCTIONS
    // ========================================================================
    
    initializeUIElements() {
        /**
         * Get references to all HTML elements we need to update
         * This is done once at startup to improve performance
         */
        
        // Main control elements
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
        this.groundSpeed = document.getElementById('groundSpeed');
        this.gpsStatus = document.getElementById('gpsStatus');
        this.hdopValue = document.getElementById('hdopValue');
        this.telemetrySignal = document.getElementById('telemetrySignal');
        
        // Attitude indicator (HUD) elements
        this.attitudeHorizon = document.querySelector('.attitude-horizon');
        this.pitchValue = document.getElementById('pitchValue');
        this.rollValue = document.getElementById('rollValue');
        
        // HUD indicators
        this.airspeedDisplay = document.getElementById('airspeedDisplay');
        this.altitudeDisplay = document.getElementById('altitudeDisplay');
        this.headingDisplay = document.getElementById('headingDisplay');
        this.compassRose = document.getElementById('compassRose');
        
        // Vehicle switcher elements
        this.vehicleSwitcherBtn = document.getElementById('vehicleSwitcherBtn');
        this.vehicleDropdown = document.getElementById('vehicleDropdown');
        this.vehicleList = document.getElementById('vehicleList');
        this.currentVehicleName = document.getElementById('currentVehicleName');
        
        // Mission/waypoint displays
        this.waypointCount = document.getElementById('waypointCount');
        this.totalDistance = document.getElementById('totalDistance');
        this.totalTime = document.getElementById('totalTime');
        this.currentWaypointNumber = document.getElementById('currentWaypointNumber');
        this.nextWaypointName = document.getElementById('nextWaypointName');
        this.nextWaypointDistance = document.getElementById('nextWaypointDistance');
        
        // Map control elements
        this.mapRefreshBtn = document.getElementById('mapRefreshBtn');
        
        // Tab elements
        this.tabButtons = document.querySelectorAll('.tab-button');
        this.tabContents = {
            chat: document.getElementById('chatTab'),
            messages: document.getElementById('messagesTab')
        };
        this.vehicleMessagesContainer = document.getElementById('vehicleMessages');
        this.messagesCount = document.getElementById('messagesCount');
        this.clearMessagesBtn = document.getElementById('clearMessagesBtn');
    }
    
    initializeMap() {
        /**
         * Initialize the Leaflet map for showing vehicle position and waypoints
         */
        
        // Create map centered on default coordinates
        this.map = L.map('map').setView(this.defaultCenter, 15);

        // Add OpenStreetMap tiles
        L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
            maxZoom: 19,
            attribution: '&copy; <a href="http://www.openstreetmap.org/copyright">OpenStreetMap</a>'
        }).addTo(this.map);
        
        // Create drone marker icon
        const droneIcon = L.divIcon({
            className: 'drone-icon',
            html: '<div style="background: #10b981; color: white; border-radius: 50%; width: 30px; height: 30px; display: flex; align-items: center; justify-content: center; font-size: 18px; border: 2px solid white; box-shadow: 0 2px 8px rgba(0,0,0,0.3);">🛩️</div>',
            iconSize: [30, 30]
        });

        // Add drone marker to map
        this.droneMarker = L.marker(this.defaultCenter, { 
            icon: droneIcon,
            rotationAngle: 0
        }).addTo(this.map);

        this.droneMarker.bindPopup("<b>Vehicle Location</b><br>Waiting for telemetry data...");

        // Create mission path line (empty at start)
        this.missionPolyline = L.polyline([], { 
            color: '#0ea5e9', 
            weight: 3,
            opacity: 0.8
        }).addTo(this.map);
        
        console.log('Map initialized');
    }

    initializeEventListeners() {
        /**
         * Set up all button clicks, keyboard events, etc.
         */
        
        // Voice recording - press and hold to record
        this.recordButton.addEventListener('mousedown', (e) => {
            e.preventDefault();
            this.startRecording();
        });
        this.recordButton.addEventListener('mouseup', (e) => {
            e.preventDefault();
            this.stopRecording();
        });
        this.recordButton.addEventListener('mouseleave', () => this.stopRecording());
        
        // Touch events for mobile devices
        this.recordButton.addEventListener('touchstart', (e) => {
            e.preventDefault();
            this.startRecording();
        });
        this.recordButton.addEventListener('touchend', (e) => {
            e.preventDefault();
            this.stopRecording();
        });
        
        // Text input - send button and Enter key
        this.sendButton.addEventListener('click', () => this.sendTextCommand());
        this.textInput.addEventListener('keypress', (e) => {
            if (e.key === 'Enter' && !this.isAIResponding) {
                this.sendTextCommand();
            }
        });

        // Arm/Disarm button
        this.armButton.addEventListener('click', () => this.toggleArmDisarm());
        
        // Skip speech button
        this.skipButton.addEventListener('click', () => this.skipSpeech());

        // Mode buttons (Auto, QLoiter, etc.)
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

        // Stop speech when closing window
        window.addEventListener('beforeunload', () => {
            if (this.currentUtterance) {
                this.speechSynth.cancel();
            }
        });
        
        // Tab switching (Chat vs Vehicle Messages)
        this.tabButtons.forEach(btn => {
            btn.addEventListener('click', (e) => {
                const targetTab = e.target.dataset.tab;
                this.switchTab(targetTab);
            });
        });
        
        // Clear messages button
        if (this.clearMessagesBtn) {
            this.clearMessagesBtn.addEventListener('click', () => {
                this.clearVehicleMessages();
            });
        }
        
        // Vehicle switcher dropdown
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
        
        // Map refresh button - center on vehicle GPS position
        if (this.mapRefreshBtn) {
            this.mapRefreshBtn.addEventListener('click', () => {
                this.centerMapOnVehicle();
            });
        }
        
        console.log('Event listeners initialized');
    }

    // ========================================================================
    // WEBSOCKET CONNECTION
    // ========================================================================

    connectWebSocket() {
        /**
         * Connect to the MAVProxy WebSocket server
         * Handles connection, messages, and auto-reconnect
         */
        
        // Don't connect if already connected
        if (this.socket && (this.socket.readyState === WebSocket.CONNECTING || this.socket.readyState === WebSocket.OPEN)) {
            console.log('WebSocket already connected');
            return;
        }

        try {
            // Connect to WebSocket server on localhost:8765
            this.socket = new WebSocket('ws://localhost:8765');
            
            // When connection opens
            this.socket.onopen = () => {
                console.log('WebSocket connected to MAVProxy');
                this.updateConnectionStatus(true);
                this.addSystemMessage('Connected to MAVProxy - Seva AI ready');
                
                // Center map on default coordinates
                this.map.setView(this.defaultCenter, 15);
                
                // Request initial data after 1 second
                setTimeout(() => {
                    this.requestVehicleState();
                    this.requestWaypoints();
                }, 1000);
            };

            // When message received from server
            this.socket.onmessage = (event) => {
                this.handleWebSocketMessage(event);
            };

            // When connection closes
            this.socket.onclose = () => {
                console.log('WebSocket connection closed');
                this.updateConnectionStatus(false);
                this.addSystemMessage('Disconnected from MAVProxy - Attempting reconnection...');
                
                // Auto-reconnect after 3 seconds
                setTimeout(() => this.connectWebSocket(), 3000);
            };

            // When error occurs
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
        /**
         * Process messages received from the WebSocket server
         * Different message types: status, reply, vehicle_state, etc.
         */
        try {
            const message = JSON.parse(event.data);
            console.log('Received message:', message);

            // Handle different message types
            switch (message.type) {
                case 'status':
                    // Status update (e.g., "Recording...", "Processing...")
                    this.updateStatus(message.payload);
                    break;
                    
                case 'reply':
                    // AI response text
                    this.appendAIReply(message.payload);
                    break;
                    
                case 'voice_text_ready':
                    // Voice converted to text
                    this.textInput.value = message.payload;
                    this.processVoiceText(message.payload);
                    break;
                    
                case 'vehicle_state':
                    // Telemetry data update
                    this.updateDashboardFromVehicleState(message.payload);
                    break;
                    
                case 'waypoints_data':
                    // Mission waypoints
                    this.updateWaypoints(message.payload);
                    break;
                    
                case 'vehicles_list':
                    // Available vehicles list
                    this.updateVehiclesList(message.payload);
                    break;
                    
                case 'debug_info':
                    // Debug information
                    this.displayDebugInfo(message.payload);
                    break;
                    
                case 'vehicle_message':
                    // Vehicle status message (PreArm, EKF, etc.)
                    this.addVehicleMessage(message.payload);
                    break;
                    
                default:
                    console.log('Unknown message type:', message.type);
            }
        } catch (error) {
            console.error('Error parsing WebSocket message:', error);
        }
    }

    // ========================================================================
    // WAYPOINT/MISSION FUNCTIONS
    // ========================================================================

    updateWaypoints(data) {
        /**
         * Update the mission waypoints display and map
         */
        console.log('Updating waypoints:', data);
        
        if (data.waypoints && data.waypoints.length > 0) {
            this.waypoints = data.waypoints;
            
            // Update text displays
            if (this.waypointCount) this.waypointCount.textContent = `${data.count} Waypoints`;
            if (this.totalDistance) this.totalDistance.textContent = `${data.total_distance.toFixed(1)} meters`;
            if (this.totalTime) this.totalTime.textContent = `${data.estimated_time.toFixed(1)} seconds`;
            
            // Show waypoints on map
            this.displayWaypointsOnMap(data.waypoints);
            
            // Update waypoint display with current waypoint
            if (data.current_waypoint !== undefined) {
                this.updateWaypointDisplay(
                    data.current_waypoint, 
                    this.vehicleState.lat, 
                    this.vehicleState.lon
                );
            }
            
            // Add system message
            this.addSystemMessage(`Mission loaded: ${data.count} waypoints, ${data.total_distance.toFixed(0)}m total distance`);
            
            console.log(`Displayed ${data.count} waypoints on map`);
        } else {
            // No waypoints - clear display
            if (this.waypointCount) this.waypointCount.textContent = '0 Waypoints';
            if (this.totalDistance) this.totalDistance.textContent = '0 meters';
            if (this.totalTime) this.totalTime.textContent = '0 seconds';
            
            this.clearWaypointsFromMap();
        }
    }

    displayWaypointsOnMap(waypoints) {
        /**
         * Draw waypoint markers and mission path on the map
         */
        
        // Remove old markers
        this.clearWaypointsFromMap();
        
        // Add new waypoint markers
        for (let i = 0; i < waypoints.length; i++) {
            const wp = waypoints[i];
            
            // Only show waypoints with valid coordinates
            if (wp.lat && wp.lon && wp.lat !== 0 && wp.lon !== 0) {
                // Create marker
                const marker = L.marker([wp.lat, wp.lon], {
                    icon: L.divIcon({
                        className: 'waypoint-marker',
                        html: `<div style="background: #0ea5e9; color: white; border-radius: 50%; width: 25px; height: 25px; display: flex; align-items: center; justify-content: center; font-weight: bold; font-size: 11px; border: 2px solid white; box-shadow: 0 2px 6px rgba(0,0,0,0.3);">${i}</div>`,
                        iconSize: [25, 25]
                    })
                }).addTo(this.map);
                
                // Add popup with waypoint info
                let popupContent = `<b>Waypoint ${i}</b><br>`;
                popupContent += `Alt: ${wp.alt}m<br>`;
                popupContent += `Lat: ${wp.lat.toFixed(6)}<br>`;
                popupContent += `Lon: ${wp.lon.toFixed(6)}`;
                
                marker.bindPopup(popupContent);
                this.waypointMarkers.push(marker);
            }
        }
        
        // Draw mission path line
        const validWaypoints = waypoints.filter((wp, index) => {
            // Skip waypoint 0 and invalid coordinates
            return index > 0 && 
                   wp.lat && wp.lon && 
                   Math.abs(wp.lat) > 0.0001 && 
                   Math.abs(wp.lon) > 0.0001;
        });
        
        if (validWaypoints.length > 0) {
            const latLngs = validWaypoints.map(wp => [wp.lat, wp.lon]);
            this.missionPolyline.setLatLngs(latLngs);
            
            // Auto-zoom to fit mission
            if (latLngs.length > 1) {
                const allPoints = [...latLngs];
                
                // Include drone position if available
                if (this.vehicleState.lat !== 0 && this.vehicleState.lon !== 0) {
                    allPoints.push([this.vehicleState.lat, this.vehicleState.lon]);
                }
                
                const bounds = L.latLngBounds(allPoints);
                this.map.fitBounds(bounds, { padding: [30, 30] });
            }
        }
    }

    clearWaypointsFromMap() {
        /**
         * Remove all waypoint markers from the map
         */
        for (let i = 0; i < this.waypointMarkers.length; i++) {
            this.map.removeLayer(this.waypointMarkers[i]);
        }
        this.waypointMarkers = [];
        this.missionPolyline.setLatLngs([]);
    }

    requestWaypoints() {
        /**
         * Ask the server for the current mission waypoints
         */
        if (this.socket && this.socket.readyState === WebSocket.OPEN) {
            this.socket.send(JSON.stringify({ action: 'get_waypoints' }));
            console.log('Requested waypoints from MAVProxy');
        }
    }

    updateWaypointDisplay(currentWpIndex, vehicleLat, vehicleLon) {
        /**
         * Update the waypoint display and calculate distance to next waypoint
         */
        
        // Update current waypoint number
        if (this.currentWaypointNumber) {
            this.currentWaypointNumber.textContent = `Waypoint ${currentWpIndex}`;
        }
        
        // If we have waypoints loaded and valid vehicle position
        // Check for undefined/null, not falsy (0 is a valid coordinate!)
        if (this.waypoints && this.waypoints.length > 0 && 
            vehicleLat !== undefined && vehicleLat !== null && 
            vehicleLon !== undefined && vehicleLon !== null) {
            
            // Find the next waypoint with valid coordinates (skip command waypoints)
            let nextWpIndex = currentWpIndex + 1;
            let nextWp = null;
            
            // Search for next waypoint with valid coordinates
            while (nextWpIndex < this.waypoints.length) {
                const wp = this.waypoints[nextWpIndex];
                // Valid waypoint has non-zero lat/lon (command waypoints have 0,0)
                if (wp && Math.abs(wp.lat) > 0.0001 && Math.abs(wp.lon) > 0.0001) {
                    nextWp = wp;
                    break;
                }
                nextWpIndex++;
            }
            
            // If we found a valid next waypoint
            if (nextWp) {
                // Update next waypoint name
                if (this.nextWaypointName) {
                    this.nextWaypointName.textContent = `Waypoint ${nextWpIndex}`;
                }
                
                // Calculate distance
                const distance = this.calculateDistance(vehicleLat, vehicleLon, nextWp.lat, nextWp.lon);
                
                // Update distance display
                if (this.nextWaypointDistance) {
                    this.nextWaypointDistance.textContent = `in ${distance.toFixed(0)} m`;
                }
            } else {
                // No more waypoints with coordinates (mission end or only command waypoints left)
                if (this.nextWaypointName) {
                    this.nextWaypointName.textContent = 'Mission End';
                }
                if (this.nextWaypointDistance) {
                    this.nextWaypointDistance.textContent = '';
                }
            }
        } else {
            // No waypoints loaded or no vehicle position yet
            if (this.nextWaypointName) {
                this.nextWaypointName.textContent = 'No mission';
            }
            if (this.nextWaypointDistance) {
                this.nextWaypointDistance.textContent = '';
            }
        }
    }
    
    calculateDistance(lat1, lon1, lat2, lon2) {
        /**
         * Calculate distance between two GPS coordinates using Haversine formula
         * Returns distance in meters
         */
        const R = 6371e3; // Earth's radius in meters
        const φ1 = lat1 * Math.PI / 180;
        const φ2 = lat2 * Math.PI / 180;
        const Δφ = (lat2 - lat1) * Math.PI / 180;
        const Δλ = (lon2 - lon1) * Math.PI / 180;
        
        const a = Math.sin(Δφ / 2) * Math.sin(Δφ / 2) +
                  Math.cos(φ1) * Math.cos(φ2) *
                  Math.sin(Δλ / 2) * Math.sin(Δλ / 2);
        const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
        
        return R * c; // Distance in meters
    }

    // ========================================================================
    // TELEMETRY DISPLAY UPDATE
    // ========================================================================

    updateDashboardFromVehicleState(data) {
        /**
         * Update all telemetry displays with new data from the vehicle
         * This runs at 10Hz for smooth updates
         */
        
        // Update our vehicle state object
        Object.assign(this.vehicleState, data);
        
        // ARM/DISARM button
        if (data.armed !== undefined) {
            this.armButton.textContent = data.armed ? 'DISARM' : 'ARM';
            this.armButton.className = data.armed ? 'control-btn arm-btn disarm' : 'control-btn arm-btn';
        }

        // Flight mode display
        if (data.mode !== undefined) {
            const modeString = this.getModeString(data.mode);
            if (this.currentMode) this.currentMode.textContent = modeString;
            this.updateModeButtons(modeString.toLowerCase());
        }

        // Attitude indicator (HUD) - pitch and roll
        if (data.pitch !== undefined && data.roll !== undefined) {
            this.updateAttitudeIndicator(data.pitch, data.roll);
        }
        
        // HUD airspeed display
        if (data.air_speed !== undefined && this.airspeedDisplay) {
            this.airspeedDisplay.textContent = `${data.air_speed.toFixed(1)} m/s`;
        }
        
        // HUD altitude display
        if (data.altitude !== undefined && this.altitudeDisplay) {
            this.altitudeDisplay.textContent = `${data.altitude.toFixed(1)} m`;
        }
        
        // HUD heading/compass
        if (data.yaw !== undefined) {
            this.updateHeadingIndicator(data.yaw);
        }

        // Detailed telemetry section
        if (data.altitude !== undefined && this.currentAltitude) {
            this.currentAltitude.textContent = `${data.altitude.toFixed(1)} m`;
        }
        if (data.air_speed !== undefined && this.airSpeed) {
            this.airSpeed.textContent = `${data.air_speed.toFixed(1)} m/s`;
        }
        if (data.ground_speed !== undefined && this.groundSpeed) {
            this.groundSpeed.textContent = `${data.ground_speed.toFixed(1)} m/s`;
        }
        
        // GPS satellite count
        if (data.gps_satellites !== undefined && this.gpsStatus) {
            const satCount = data.gps_satellites || 0;
            this.gpsStatus.textContent = `${satCount} Sat`;
            
            // Color code based on satellite count
            if (satCount >= 8) {
                this.gpsStatus.style.color = '#10b981';  // Green - Excellent
            } else if (satCount >= 6) {
                this.gpsStatus.style.color = '#fbbf24';  // Yellow - Good
            } else if (satCount >= 4) {
                this.gpsStatus.style.color = '#f97316';  // Orange - Fair
            } else {
                this.gpsStatus.style.color = '#ef4444';  // Red - Poor
            }
        }
        
        // HDOP (GPS accuracy)
        if (data.hdop !== undefined && this.hdopValue) {
            const hdopVal = data.hdop || 99.9;
            this.hdopValue.textContent = hdopVal.toFixed(1);
            
            // Color code HDOP (lower is better)
            if (hdopVal <= 1.0) {
                this.hdopValue.style.color = '#10b981';  // Green
            } else if (hdopVal <= 2.0) {
                this.hdopValue.style.color = '#fbbf24';  // Yellow
            } else if (hdopVal <= 5.0) {
                this.hdopValue.style.color = '#f97316';  // Orange
            } else {
                this.hdopValue.style.color = '#ef4444';  // Red
            }
        }
        
        // Telemetry signal strength
        if (data.telemetry !== undefined && this.telemetrySignal) {
            const telemetryVal = data.telemetry || 0;
            this.telemetrySignal.textContent = `${telemetryVal}%`;
            
            // Color code signal strength
            if (telemetryVal >= 70) {
                this.telemetrySignal.style.color = '#10b981';  // Green
            } else if (telemetryVal >= 40) {
                this.telemetrySignal.style.color = '#fbbf24';  // Yellow
            } else {
                this.telemetrySignal.style.color = '#ef4444';  // Red
            }
        }

        // Update drone position on map
        if (data.lat !== undefined && data.lon !== undefined && data.lat !== 0 && data.lon !== 0) {
            const newLatLng = [data.lat, data.lon];
            this.droneMarker.setLatLng(newLatLng);
            
            // Update popup info
            let popupContent = '<b>Vehicle Position</b><br>';
            popupContent += `Alt: ${(data.altitude || 0).toFixed(1)}m<br>`;
            popupContent += `Speed: ${(data.air_speed || 0).toFixed(1)}m/s<br>`;
            popupContent += `GPS: ${data.gps_satellites || 0} sats`;
            this.droneMarker.bindPopup(popupContent);
            
            // Center map on vehicle on first GPS fix
            if (!this.isMapInitializedToVehicle) {
                if (Math.abs(data.lat) > 0.0001 && Math.abs(data.lon) > 0.0001) {
                    this.map.setView(newLatLng, 15);
                    console.log('Map centered on vehicle GPS position');
                } else {
                    this.map.setView(this.defaultCenter, 15);
                    console.log('Map centered on default coordinates');
                }
                this.isMapInitializedToVehicle = true;
            }
        }
        
        // Update current waypoint and calculate distance to next waypoint
        if (data.current_waypoint !== undefined) {
            this.updateWaypointDisplay(data.current_waypoint, data.lat, data.lon);
        }
    }
    
    centerMapOnVehicle() {
        /**
         * Center the map on the vehicle's current GPS position
         * This is called when the refresh button is clicked
         */
        if (this.vehicleState.lat !== undefined && this.vehicleState.lon !== undefined) {
            // Check if we have valid GPS coordinates
            if (Math.abs(this.vehicleState.lat) > 0.0001 && Math.abs(this.vehicleState.lon) > 0.0001) {
                const vehiclePosition = [this.vehicleState.lat, this.vehicleState.lon];
                
                // Smoothly pan to vehicle position with animation
                this.map.setView(vehiclePosition, 15, {
                    animate: true,
                    duration: 1.0
                });
                
                // Open the vehicle marker popup to confirm location
                if (this.droneMarker) {
                    this.droneMarker.openPopup();
                }
                
                console.log('Map centered on vehicle at:', vehiclePosition);
                this.updateStatus('📍 Map centered on vehicle GPS position');
                
                // Clear status message after 2 seconds
                setTimeout(() => {
                    this.updateStatus('Ready to receive commands...');
                }, 2000);
            } else {
                // No valid GPS fix yet
                console.log('No valid GPS position available');
                this.updateStatus('⚠️ No GPS fix available - cannot center map');
                
                setTimeout(() => {
                    this.updateStatus('Ready to receive commands...');
                }, 3000);
            }
        } else {
            // Vehicle state not initialized
            console.log('Vehicle state not available');
            this.updateStatus('⚠️ Waiting for vehicle telemetry...');
            
            setTimeout(() => {
                this.updateStatus('Ready to receive commands...');
            }, 3000);
        }
    }

    processVoiceText(text) {
        /**
         * Process voice command that was converted to text
         */
        this.addUserMessage(text);
        this.isAIResponding = true;
        this.disableInputs();
        this.currentAIMessage = null;
        this.currentAIMessageText = '';
        this.updateStatus('Seva is processing...');
    }

    // ========================================================================
    // UI UPDATE FUNCTIONS
    // ========================================================================

    updateConnectionStatus(connected) {
        /**
         * Update the connection status indicator
         */
        if (connected) {
            this.connectionStatus.textContent = '🔗 Connected';
            this.connectionStatus.className = 'connection-status status-connected';
        } else {
            this.connectionStatus.textContent = '🔗 Connect';
            this.connectionStatus.className = 'connection-status status-disconnected';
        }
    }

    updateStatus(statusText) {
        /**
         * Update the status bar text
         * Check if AI processing is complete
         */
        this.statusBar.textContent = statusText;
        
        // Check if AI response is complete
        const finalStatuses = ["completed", "failed", "cancelled", "expired", "done"];
        const isComplete = finalStatuses.some(status => statusText.toLowerCase().includes(status));
        
        if (isComplete) {
            this.isAIResponding = false;
            this.enableInputs();
            
            // Speak any remaining buffered text
            if (this.speechBuffer.trim()) {
                this.speakText(this.speechBuffer);
                this.speechBuffer = "";
            }
        }
    }

    // ========================================================================
    // CHAT MESSAGE FUNCTIONS
    // ========================================================================

    addUserMessage(text) {
        /**
         * Add a user message to the chat display
         */
        const messageDiv = document.createElement('div');
        messageDiv.className = 'message user-message';
        messageDiv.textContent = text;
        this.chatMessages.appendChild(messageDiv);
        this.scrollToBottom();
    }

    addSystemMessage(text) {
        /**
         * Add a system message to the chat display
         */
        const messageDiv = document.createElement('div');
        messageDiv.className = 'message system-message';
        messageDiv.textContent = text;
        this.chatMessages.appendChild(messageDiv);
        this.scrollToBottom();
    }

    convertMarkdownToHTML(text) {
        /**
         * Convert simple markdown formatting to HTML
         * Handles: bold, italic, numbered lists, line breaks
         */
        // Escape HTML to prevent XSS
        text = text.replace(/&/g, '&amp;')
                   .replace(/</g, '&lt;')
                   .replace(/>/g, '&gt;');
        
        // Bold: **text** or __text__
        text = text.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
        text = text.replace(/__(.+?)__/g, '<strong>$1</strong>');
        
        // Italic: *text* or _text_
        text = text.replace(/\*(.+?)\*/g, '<em>$1</em>');
        text = text.replace(/_(.+?)_/g, '<em>$1</em>');
        
        // Numbered lists: 1. 2. 3. etc
        text = text.replace(/^(\d+\.\s+.+)$/gm, '<div style="margin-left: 20px; margin-top: 8px;">$1</div>');
        
        // Line breaks: \n\n becomes paragraph break
        text = text.replace(/\n\n/g, '<br><br>');
        
        // Single line breaks
        text = text.replace(/\n/g, '<br>');
        
        return text;
    }

    appendAIReply(text) {
        /**
         * Add text to the AI response message
         * Text comes in chunks, so we append to the same message
         */
        if (!this.currentAIMessage) {
            this.currentAIMessage = document.createElement('div');
            this.currentAIMessage.className = 'message ai-message';
            this.chatMessages.appendChild(this.currentAIMessage);
            this.currentAIMessageText = '';  // Track raw text separately
        }
        
        // Add to raw text buffer
        this.currentAIMessageText += text;
        
        // Convert markdown to HTML and update display
        this.currentAIMessage.innerHTML = this.convertMarkdownToHTML(this.currentAIMessageText);
        this.scrollToBottom();

        // Buffer text for speech synthesis
        this.speechBuffer += text;
        this.processSpeechBuffer();
    }

    processSpeechBuffer() {
        /**
         * Process buffered text for text-to-speech
         * Speak complete sentences as they come in
         */
        const sentences = this.speechBuffer.match(/[^.!?\n]*[.!?\n]/g);
        
        if (sentences) {
            for (let i = 0; i < sentences.length; i++) {
                const sentence = sentences[i];
                if (sentence.trim()) {
                    this.speakText(sentence.trim());
                }
            }
            
            // Remove spoken sentences from buffer
            this.speechBuffer = this.speechBuffer.replace(/[^.!?\n]*[.!?\n]/g, '');
        }
    }

    speakText(text) {
        /**
         * Convert text to speech (Indonesian female voice)
         */
        if (!this.speechSynth || !text.trim()) return;

        const utterance = new SpeechSynthesisUtterance(text);
        utterance.lang = 'id-ID';  // Indonesian language
        utterance.rate = 0.9;
        utterance.pitch = 1.2;  // Higher pitch for female voice
        utterance.volume = 0.8;

        // Try to find an Indonesian female voice
        const voices = this.speechSynth.getVoices();
        const indonesianFemaleVoice = voices.find(voice => 
            voice.lang.startsWith('id') && 
            (voice.name.toLowerCase().includes('female') || 
             voice.name.toLowerCase().includes('woman') ||
             voice.name.toLowerCase().includes('zira') ||
             voice.name.toLowerCase().includes('hazel'))
        );
        
        if (indonesianFemaleVoice) {
            utterance.voice = indonesianFemaleVoice;
        } else {
            // Fallback: any Indonesian voice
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
        /**
         * Scroll chat to show latest message
         */
        this.chatMessages.scrollTop = this.chatMessages.scrollHeight;
    }

    showSkipButton() {
        this.skipButton.style.display = 'flex';
    }

    hideSkipButton() {
        this.skipButton.style.display = 'none';
    }

    skipSpeech() {
        /**
         * Stop the current text-to-speech
         */
        if (this.speechSynth && this.isSpeaking) {
            this.speechSynth.cancel();
            this.isSpeaking = false;
            this.currentUtterance = null;
            this.hideSkipButton();
            this.updateStatus('Speech skipped');
        }
    }

    // ========================================================================
    // VOICE RECORDING FUNCTIONS
    // ========================================================================

    startRecording() {
        /**
         * Start voice recording (press and hold)
         */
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
        /**
         * Stop voice recording (release button)
         */
        if (!this.isRecording) return;

        this.isRecording = false;
        this.recordButton.classList.remove('recording');
        this.recordButton.textContent = '🎙️';
        this.updateStatus('Processing voice...');

        if (this.socket && this.socket.readyState === WebSocket.OPEN) {
            this.socket.send(JSON.stringify({ action: 'stop_recording' }));
        }
    }

    // ========================================================================
    // TEXT COMMAND FUNCTIONS
    // ========================================================================

    sendTextCommand() {
        /**
         * Send a text command to the server for AI processing
         * NO instant command checking for typed text (only voice triggers instant commands)
         */
        const text = this.textInput.value.trim();
        if (!text || this.isAIResponding) return;

        // Stop any current speech
        if (this.isSpeaking) {
            this.skipSpeech();
        }

        // Send directly to AI (no instant command checking for typed text)
        this.addUserMessage(text);
        this.textInput.value = '';
        this.isAIResponding = true;
        this.disableInputs();
        this.currentAIMessage = null;
        this.currentAIMessageText = '';

        if (this.socket && this.socket.readyState === WebSocket.OPEN) {
            // Send with source='text' so instant commands are NOT triggered on typed text
            this.socket.send(JSON.stringify({ 
                action: 'send_text', 
                payload: text,
                source: 'text'  // Mark as typed text, not voice
            }));
        }
    }

    handleInstantCommands(text) {
        /**
         * Check if text is an instant command and execute it
         * Returns true if instant command was found and executed
         */
        const lowerText = text.toLowerCase();
        
        // Mode commands (auto, qloiter, qland, etc.)
        const modeCommands = { 
            'auto': 10, 'qloiter': 19, 'qland': 20, 'manual': 0, 
            'qstabilize': 17, 'fbwa': 5, 'guided': 15, 'rtl': 11 
        };

        for (const modeName in modeCommands) {
            const modeNumber = modeCommands[modeName];
            if (lowerText === modeName || lowerText === `set ${modeName}` || lowerText === `mode ${modeName}`) {
                this.executeInstantModeChange(modeName, modeNumber);
                this.addSystemMessage(`Command executed: Switching to ${modeName.toUpperCase()} mode`);
                return true;
            }
        }

        // Arm commands
        const armKeywords = ['arm', 'arming', 'enable motors'];
        for (let i = 0; i < armKeywords.length; i++) {
            if (lowerText.includes(armKeywords[i])) {
                this.executeInstantCommand('arm');
                this.addSystemMessage('Command executed: ARM MOTORS');
                return true;
            }
        }
        
        // Disarm commands
        const disarmKeywords = ['disarm', 'disarming', 'disable motors', 'emergency stop'];
        for (let i = 0; i < disarmKeywords.length; i++) {
            if (lowerText.includes(disarmKeywords[i])) {
                this.executeInstantCommand('disarm');
                this.addSystemMessage('Command executed: FORCE DISARM');
                return true;
            }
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
        /**
         * Execute instant command (arm/disarm)
         */
        if (this.socket && this.socket.readyState === WebSocket.OPEN) {
            this.socket.send(JSON.stringify({ action: 'instant_command', payload: command }));
        }
    }

    executeInstantModeChange(modeName, modeNumber) {
        /**
         * Execute instant mode change
         */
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
        /**
         * Highlight the active mode button
         */
        document.querySelectorAll('.mode-btn').forEach(btn => {
            btn.classList.remove('active');
            if (btn.dataset.mode.toLowerCase() === activeMode.toLowerCase()) {
                btn.classList.add('active');
            }
        });
    }

    setFlightMode(mode) {
        /**
         * Set flight mode from mode button click
         */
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
        /**
         * Toggle between arm and disarm
         */
        if (this.vehicleState.armed) {
            this.executeInstantCommand('disarm');
            this.addSystemMessage('Manual DISARM command sent');
        } else {
            this.executeInstantCommand('arm');
            this.addSystemMessage('Manual ARM command sent');
        }
    }

    executeRTL() {
        /**
         * Execute Return to Launch
         */
        if (this.socket && this.socket.readyState === WebSocket.OPEN) {
            this.socket.send(JSON.stringify({ 
                action: 'instant_mode_change', 
                payload: { name: 'rtl', number: 11 }
            }));
        }
        this.addSystemMessage('Return to Launch initiated');
    }

    requestVehicleState() {
        /**
         * Request current vehicle telemetry
         */
        if (this.socket && this.socket.readyState === WebSocket.OPEN) {
            this.socket.send(JSON.stringify({ action: 'get_vehicle_state' }));
        }
    }

    getModeString(modeNumber) {
        /**
         * Convert mode number to readable string
         */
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
        /**
         * Disable inputs while processing
         */
        this.sendButton.disabled = true;
        this.textInput.disabled = true;
        this.recordButton.disabled = true;
    }

    enableInputs() {
        /**
         * Enable inputs after processing
         */
        this.sendButton.disabled = false;
        this.textInput.disabled = false;
        this.recordButton.disabled = false;
        if (this.textInput) this.textInput.focus();
    }

    // ========================================================================
    // VEHICLE MANAGEMENT FUNCTIONS
    // ========================================================================

    requestVehicles() {
        /**
         * Request list of available vehicles
         */
        if (this.socket && this.socket.readyState === WebSocket.OPEN) {
            this.socket.send(JSON.stringify({ action: 'get_vehicles' }));
            console.log('Requested vehicles list');
        }
    }

    debugConnection() {
        /**
         * Request debug information about the connection
         */
        if (this.socket && this.socket.readyState === WebSocket.OPEN) {
            this.socket.send(JSON.stringify({ action: 'debug_connection' }));
            this.updateStatus('Requesting debug info...');
        } else {
            this.updateStatus('Not connected to MAVProxy');
        }
    }

    displayDebugInfo(debugInfo) {
        /**
         * Display debug information in the status bar and console
         */
        console.log('Debug connection info:', debugInfo);
        
        let debugText = 'Debug: ';
        if (debugInfo.master_exists) {
            debugText += `Master: ${debugInfo.master_type}, `;
            debugText += `Modules: ${debugInfo.modules_count}`;
        } else {
            debugText += 'No Master Connection';
        }
        
        this.updateStatus(debugText);
        
        // Log detailed info to console
        console.log('=== MAVProxy Connection Debug ===');
        for (const key in debugInfo) {
            console.log(`${key}: ${JSON.stringify(debugInfo[key])}`);
        }
        console.log('================================');
    }

    updateVehiclesList(data) {
        /**
         * Update the vehicle switcher dropdown with available vehicles
         */
        console.log('Updating vehicles list:', data);
        
        this.availableVehicles = data.vehicles || [];
        
        if (this.availableVehicles.length === 0) {
            this.currentVehicleName.textContent = 'No Vehicles';
            this.vehicleList.innerHTML = '<div class="vehicle-item loading">No vehicles detected</div>';
            return;
        }
        
        // Clear and rebuild vehicle list
        this.vehicleList.innerHTML = '';
        
        for (let i = 0; i < this.availableVehicles.length; i++) {
            const vehicle = this.availableVehicles[i];
            const vehicleItem = document.createElement('div');
            vehicleItem.className = 'vehicle-item';
            vehicleItem.dataset.vehicleId = vehicle.id;
            
            const statusIcon = vehicle.status === 'connected' ? '🟢' : '🔴';
            
            vehicleItem.innerHTML = `
                <span class="vehicle-icon">${vehicle.icon}</span>
                <span class="vehicle-name">${vehicle.name}</span>
                <span class="vehicle-status">${statusIcon}</span>
            `;
            
            vehicleItem.addEventListener('click', () => {
                this.switchVehicle(vehicle);
                this.closeVehicleDropdown();
            });
            
            this.vehicleList.appendChild(vehicleItem);
        }
        
        // Set current vehicle (first one by default)
        if (!this.currentVehicle && this.availableVehicles.length > 0) {
            this.setCurrentVehicle(this.availableVehicles[0]);
        }
    }

    setCurrentVehicle(vehicle) {
        /**
         * Set the current active vehicle
         */
        this.currentVehicle = vehicle;
        this.currentVehicleName.textContent = `${vehicle.icon} ${vehicle.name}`;
        
        // Update selected state in dropdown
        this.vehicleList.querySelectorAll('.vehicle-item').forEach(item => {
            item.classList.remove('selected');
            if (parseInt(item.dataset.vehicleId) === vehicle.id) {
                item.classList.add('selected');
            }
        });
    }

    switchVehicle(vehicle) {
        /**
         * Switch to a different vehicle
         */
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
        
        // Request updated data
        setTimeout(() => {
            this.requestVehicleState();
            this.requestWaypoints();
        }, 500);
    }

    toggleVehicleDropdown() {
        /**
         * Toggle the vehicle switcher dropdown
         */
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
        this.requestVehicles();  // Refresh list
    }

    closeVehicleDropdown() {
        this.vehicleDropdown.classList.remove('show');
        this.vehicleSwitcherBtn.classList.remove('open');
    }

    // ========================================================================
    // HUD (HEADS-UP DISPLAY) FUNCTIONS
    // ========================================================================

    updateAttitudeIndicator(pitch, roll) {
        /**
         * Update the attitude indicator (artificial horizon) in the HUD
         * This shows the aircraft's pitch (nose up/down) and roll (bank angle)
         * Works like Mission Planner's HUD:
         * - Roll rotates the horizon
         * - Pitch moves the horizon up/down
         */
        if (!this.attitudeHorizon) return;
        
        // Limit pitch to reasonable values
        pitch = Math.max(-90, Math.min(90, pitch));
        
        // Limit roll to reasonable values
        roll = Math.max(-180, Math.min(180, roll));
        
        // Calculate pitch offset in pixels
        // Positive pitch = nose up = horizon moves down (more sky visible)
        const pitchPixelsPerDegree = 3;
        const pitchOffset = -pitch * pitchPixelsPerDegree;
        
        // Apply rotation (roll) and translation (pitch) to the horizon
        this.attitudeHorizon.style.transform = `rotate(${roll}deg) translateY(${pitchOffset}px)`;
        
        // Update numeric displays
        if (this.pitchValue) {
            this.pitchValue.textContent = `${pitch.toFixed(1)}°`;
        }
        if (this.rollValue) {
            this.rollValue.textContent = `${roll.toFixed(1)}°`;
        }
    }

    updateHeadingIndicator(heading) {
        /**
         * Update the compass rose to show current heading
         * Heading is in degrees (0-360, where 0 is North)
         */
        if (!this.compassRose || !this.headingDisplay) return;
        
        // Ensure heading is 0-360
        heading = ((heading % 360) + 360) % 360;
        
        // Rotate the compass rose (counter-clockwise)
        this.compassRose.style.transform = `rotate(${-heading}deg)`;
        
        // Update numeric heading display
        const headingStr = Math.round(heading).toString().padStart(3, '0');
        this.headingDisplay.textContent = `${headingStr}°`;
    }
    
    // ========================================================================
    // TAB MANAGEMENT
    // ========================================================================
    
    switchTab(tabName) {
        /**
         * Switch between Chat and Vehicle Messages tabs
         */
        // Update tab buttons
        this.tabButtons.forEach(btn => {
            btn.classList.remove('active');
            if (btn.dataset.tab === tabName) {
                btn.classList.add('active');
            }
        });
        
        // Update tab contents
        for (const key in this.tabContents) {
            if (this.tabContents[key]) {
                this.tabContents[key].classList.remove('active');
            }
        }
        
        if (this.tabContents[tabName]) {
            this.tabContents[tabName].classList.add('active');
        }
    }
    
    // ========================================================================
    // VEHICLE MESSAGES MANAGEMENT
    // ========================================================================
    
    addVehicleMessage(messageData) {
        /**
         * Add a vehicle message (PreArm check, EKF status, etc.)
         */
        
        // Create timestamp
        const now = new Date();
        const timestamp = `${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}:${now.getSeconds().toString().padStart(2, '0')}`;
        
        // Get message text and severity
        const text = messageData.text || messageData;
        const severity = this.determineSeverity(text);
        
        // Add to messages array
        const message = {
            timestamp: timestamp,
            text: text,
            severity: severity
        };
        
        this.vehicleMessages.push(message);
        
        // Keep only last maxMessages
        if (this.vehicleMessages.length > this.maxMessages) {
            this.vehicleMessages.shift();
        }
        
        // Update display
        this.updateVehicleMessagesDisplay();
    }
    
    determineSeverity(text) {
        /**
         * Determine message severity based on keywords
         * Returns: 'critical', 'error', 'warning', or 'info'
         */
        const textLower = text.toLowerCase();
        
        // Critical/Emergency keywords
        if (textLower.includes('critical') || 
            textLower.includes('emergency') ||
            textLower.includes('crash') ||
            textLower.includes('ekf failsafe')) {
            return 'critical';
        }
        
        // Error keywords
        if (textLower.includes('error') || 
            textLower.includes('fail') ||
            textLower.includes('prearm')) {
            return 'error';
        }
        
        // Warning keywords
        if (textLower.includes('warning') || 
            textLower.includes('low') ||
            textLower.includes('check') ||
            textLower.includes('failsafe')) {
            return 'warning';
        }
        
        // Default to info
        return 'info';
    }
    
    updateVehicleMessagesDisplay() {
        /**
         * Update the vehicle messages tab display
         */
        if (!this.vehicleMessagesContainer) return;
        
        // Clear existing messages
        this.vehicleMessagesContainer.innerHTML = '';
        
        // Update count
        if (this.messagesCount) {
            this.messagesCount.textContent = `${this.vehicleMessages.length} Messages`;
        }
        
        // Show "no messages" if empty
        if (this.vehicleMessages.length === 0) {
            const noMessagesDiv = document.createElement('div');
            noMessagesDiv.className = 'no-messages';
            noMessagesDiv.textContent = 'No messages yet. Waiting for vehicle status...';
            this.vehicleMessagesContainer.appendChild(noMessagesDiv);
            return;
        }
        
        // Display messages (newest first)
        const reversedMessages = [...this.vehicleMessages].reverse();
        for (let i = 0; i < reversedMessages.length; i++) {
            const msg = reversedMessages[i];
            const messageDiv = document.createElement('div');
            messageDiv.className = `vehicle-message ${msg.severity}`;
            
            const severityBadge = document.createElement('span');
            severityBadge.className = `message-severity ${msg.severity}`;
            severityBadge.textContent = msg.severity;
            
            const timestamp = document.createElement('span');
            timestamp.className = 'message-timestamp';
            timestamp.textContent = msg.timestamp;
            
            const messageText = document.createElement('span');
            messageText.className = 'message-text';
            messageText.textContent = msg.text;
            
            messageDiv.appendChild(timestamp);
            messageDiv.appendChild(severityBadge);
            messageDiv.appendChild(messageText);
            
            // Add AI help button for error, warning, and critical messages
            if (msg.severity === 'error' || msg.severity === 'warning' || msg.severity === 'critical') {
                const aiButton = document.createElement('button');
                aiButton.className = 'ai-help-btn';
                aiButton.textContent = 'AI';
                aiButton.title = 'Ask to Seva';
                
                // Click handler to ask AI about this error
                aiButton.addEventListener('click', (e) => {
                    e.stopPropagation();
                    this.askAIAboutError(msg.text);
                });
                
                messageDiv.appendChild(aiButton);
            }
            
            this.vehicleMessagesContainer.appendChild(messageDiv);
        }
        
        // Auto-scroll to top (showing newest)
        this.vehicleMessagesContainer.scrollTop = 0;
    }
    
    clearVehicleMessages() {
        /**
         * Clear all vehicle messages
         */
        this.vehicleMessages = [];
        this.updateVehicleMessagesDisplay();
        console.log('Vehicle messages cleared');
    }
    
    askAIAboutError(errorText) {
        /**
         * Ask Seva AI to explain and solve an error
         */
        // Switch to chat tab
        this.switchTab('chat');
        
        // Create the message with Indonesian prompt
        const promptText = `Jelaskan dan Selesaikan Error ini :\n${errorText}`;
        
        // Set the text in the input field
        this.textInput.value = promptText;
        
        // Focus on the input field
        this.textInput.focus();
        
        // Optionally auto-send the message (uncomment next line for auto-send)
        // this.sendTextCommand();
        
        console.log(`Prepared AI query for error: ${errorText}`);
    }
}

// ============================================================================
// GLOBAL FUNCTIONS (for buttons in HTML)
// ============================================================================

function showApiKeyModal() {
    /**
     * Show the OpenAI API key input modal
     */
    document.getElementById('apiKeyModal').style.display = 'block';
    document.getElementById('apiKeyInput').focus();
}

function hideApiKeyModal() {
    /**
     * Hide the OpenAI API key input modal
     */
    document.getElementById('apiKeyModal').style.display = 'none';
}

function setApiKey() {
    /**
     * Save the OpenAI API key
     */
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

// ============================================================================
// INITIALIZATION
// ============================================================================

// Create the main interface when page loads
let sevaInterface;
document.addEventListener('DOMContentLoaded', () => {
    sevaInterface = new SevaWebInterface();
    
    // Add welcome messages
    setTimeout(() => {
        if (sevaInterface.chatMessages.children.length <= 2) {
            sevaInterface.addSystemMessage('Enhanced GCS Interface Ready');
            sevaInterface.addSystemMessage('Voice commands, mission planning, and real-time telemetry active');
        }
    }, 1500);
});

// Handle modal keyboard events (Enter to save, Escape to close)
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
