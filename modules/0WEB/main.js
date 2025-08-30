class SevaWebInterface {
    constructor() {
        this.socket = null;
        this.isRecording = false;
        this.isAIResponding = false;
        this.currentAIMessage = null;
        this.speechBuffer = "";
        
        // UI Elements
        this.recordButton = document.getElementById('recordButton');
        this.sendButton = document.getElementById('sendButton');
        this.textInput = document.getElementById('textInput');
        this.chatMessages = document.getElementById('chatMessages');
        this.statusBar = document.getElementById('statusBar');
        this.connectionStatus = document.getElementById('connectionStatus');
        this.armButton = document.getElementById('armButton');
        
        // Dashboard elements
        this.currentMode = document.getElementById('currentMode');
        this.currentAltitude = document.getElementById('currentAltitude');
        this.airSpeed = document.getElementById('airSpeed');
        this.currentYaw = document.getElementById('currentYaw');
        this.groundSpeed = document.getElementById('groundSpeed');
        this.gpsStatus = document.getElementById('gpsStatus');
        this.hdopValue = document.getElementById('hdopValue');
        this.telemetrySignal = document.getElementById('telemetrySignal');
        this.escTemp = document.getElementById('escTemp');
        this.escVoltage = document.getElementById('escVoltage');
        this.escCurrent = document.getElementById('escCurrent');
        this.escHumidity = document.getElementById('escHumidity');

        // Speech synthesis for TTS
        this.speechSynth = window.speechSynthesis;
        this.currentUtterance = null;
        
        // Vehicle state
        this.vehicleState = {
            armed: false,
            mode: 0,
            altitude: 0,
            speed: 0,
            gps_satellites: 0,
            hdop: 0,
            battery_percentage: 100
        };

        this.initializeEventListeners();
        this.connectWebSocket();
        
        // Update dashboard every 2 seconds
        setInterval(() => this.requestVehicleState(), 2000);
    }

    initializeEventListeners() {
        // Voice recording - Push to talk (hold and release)
        this.recordButton.addEventListener('mousedown', () => this.startRecording());
        this.recordButton.addEventListener('mouseup', () => this.stopRecording());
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

        // Handle window closing to stop any ongoing speech
        window.addEventListener('beforeunload', () => {
            if (this.currentUtterance) {
                this.speechSynth.cancel();
            }
        });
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
            };

            this.socket.onmessage = (event) => {
                this.handleWebSocketMessage(event);
            };

            this.socket.onclose = () => {
                console.log('WebSocket connection closed');
                this.updateConnectionStatus(false);
                this.addSystemMessage('Disconnected from MAVProxy - Attempting reconnection...');
                // Only reconnect if not manually closed
                if (this.socket.readyState === WebSocket.CLOSED) {
                    setTimeout(() => this.connectWebSocket(), 3000);
                }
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
                    // Don't auto-add user message here, it will be added when processing starts
                    this.textInput.value = message.payload;
                    break;
                case 'voice_text_ready':
                    // Voice text is ready, show in input and process as normal text
                    this.textInput.value = message.payload;
                    this.processVoiceText(message.payload);
                    break;
                case 'vehicle_state':
                    this.updateDashboardFromVehicleState(message.payload);
                    break;
                default:
                    console.log('Unknown message type:', message.type);
            }
        } catch (error) {
            console.error('Error parsing WebSocket message:', error);
        }
    }

    processVoiceText(text) {
        // Treat voice input exactly like typing text manually
        this.addUserMessage(text);
        this.isAIResponding = true;
        this.disableInputs();
        this.currentAIMessage = null; // Reset for new AI response
        this.updateStatus('Seva is thinking...');
        
        // Text is already being processed by backend, just wait for AI response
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
        // Find the last AI message or create a new one
        if (!this.currentAIMessage) {
            this.currentAIMessage = document.createElement('div');
            this.currentAIMessage.className = 'message ai-message';
            this.chatMessages.appendChild(this.currentAIMessage);
        }
        
        this.currentAIMessage.textContent += text;
        this.scrollToBottom();

        // Buffer text for speech synthesis
        this.speechBuffer += text;
        
        // Check for complete sentences and speak them
        this.processSpeechBuffer();
    }

    processSpeechBuffer() {
        // Look for complete sentences (ending with . ! ? or newline)
        const sentences = this.speechBuffer.match(/[^.!?\n]*[.!?\n]/g);
        
        if (sentences) {
            sentences.forEach(sentence => {
                if (sentence.trim()) {
                    this.speakText(sentence.trim());
                }
            });
            
            // Remove spoken sentences from buffer
            this.speechBuffer = this.speechBuffer.replace(/[^.!?\n]*[.!?\n]/g, '');
        }
    }

    speakText(text) {
        if (!this.speechSynth || !text.trim()) return;

        // Create new utterance
        const utterance = new SpeechSynthesisUtterance(text);
        utterance.lang = 'id-ID'; // Indonesian language
        utterance.rate = 0.9;
        utterance.pitch = 1;
        utterance.volume = 0.8;

        // Queue the speech
        this.speechSynth.speak(utterance);
    }

    scrollToBottom() {
        this.chatMessages.scrollTop = this.chatMessages.scrollHeight;
    }

    startRecording() {
        if (this.isRecording || this.isAIResponding) return;

        this.isRecording = true;
        this.recordButton.classList.add('recording');
        this.recordButton.textContent = '⏹️';
        this.disableInputs();
        this.updateStatus('Recording... (hold button and speak)');

        // Send start recording command to backend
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

        // Send stop recording command to backend
        if (this.socket && this.socket.readyState === WebSocket.OPEN) {
            this.socket.send(JSON.stringify({ action: 'stop_recording' }));
        }
        
        // Don't enable inputs yet - wait for the voice processing to complete
    }

    sendTextCommand() {
        const text = this.textInput.value.trim();
        if (!text || this.isAIResponding) return;

        // Check for instant commands first
        if (this.handleInstantCommands(text)) {
            return; // Command was handled instantly
        }

        this.addUserMessage(text);
        this.textInput.value = '';
        this.isAIResponding = true;
        this.disableInputs();
        this.currentAIMessage = null; // Reset for new AI response

        // Send to backend
        if (this.socket && this.socket.readyState === WebSocket.OPEN) {
            this.socket.send(JSON.stringify({ 
                action: 'send_text', 
                payload: text 
            }));
        }
    }

    handleInstantCommands(text) {
        const lowerText = text.toLowerCase();
        
        // Instant mode changes
        const modeCommands = {
            'auto': 10,
            'qloiter': 19,
            'qhover': 18,
            'manual': 0,
            'qstabilize': 17,
            'fbwa': 5,
            'guided': 15,
            'rtl': 11
        };

        for (const [modeName, modeNumber] of Object.entries(modeCommands)) {
            if (lowerText.includes(modeName)) {
                this.executeInstantModeChange(modeName, modeNumber);
                this.addSystemMessage(`Instant command: Switching to ${modeName.toUpperCase()} mode`);
                return true;
            }
        }

        // Instant arm/disarm commands
        const armKeywords = ['arm', 'arming', 'hidupkan', 'nyalakan'];
        const disarmKeywords = ['disarm', 'disarming', 'matikan'];
        
        if (disarmKeywords.some(keyword => lowerText.includes(keyword))) {
            this.executeInstantCommand('disarm');
            this.addSystemMessage('Instant command: FORCE DISARM sent');
            return true;
        }
        
        if (armKeywords.some(keyword => lowerText.includes(keyword))) {
            this.executeInstantCommand('arm');
            this.addSystemMessage('Instant command: ARM sent');
            return true;
        }

        // RTL command
        if (lowerText.includes('return to launch') || lowerText.includes('rtl')) {
            this.executeRTL();
            this.addSystemMessage('Instant command: Return to Launch');
            return true;
        }

        return false; // No instant command found
    }

    executeInstantCommand(command) {
        if (this.socket && this.socket.readyState === WebSocket.OPEN) {
            this.socket.send(JSON.stringify({ 
                action: 'instant_command', 
                payload: command 
            }));
        }
    }

    executeInstantModeChange(modeName, modeNumber) {
        if (this.socket && this.socket.readyState === WebSocket.OPEN) {
            this.socket.send(JSON.stringify({ 
                action: 'instant_mode_change', 
                payload: { name: modeName, number: modeNumber }
            }));
        }
        
        // Update UI immediately
        this.updateModeButtons(modeName);
        this.currentMode.textContent = modeName.charAt(0).toUpperCase() + modeName.slice(1);
    }

    updateModeButtons(activeMode) {
        document.querySelectorAll('.mode-btn').forEach(btn => {
            btn.classList.remove('active');
            if (btn.dataset.mode === activeMode.toLowerCase()) {
                btn.classList.add('active');
            }
        });
    }

    setFlightMode(mode) {
        const modeNumbers = {
            'manual': 0,
            'auto': 10,
            'qloiter': 19,
            'qhover': 18,
            'qstabilize': 17,
            'fbwa': 5
        };
        
        const modeNumber = modeNumbers[mode];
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

    updateDashboardFromVehicleState(data) {
        // Update vehicle state
        Object.assign(this.vehicleState, data);

        // Update UI elements
        if (data.armed !== undefined) {
            this.armButton.textContent = data.armed ? 'Disarm' : 'Arm';
            this.armButton.className = data.armed ? 'control-btn arm-btn disarm' : 'control-btn arm-btn';
        }

        if (data.mode !== undefined) {
            const modeString = this.getModeString(data.mode);
            this.currentMode.textContent = modeString;
            this.updateModeButtons(modeString.toLowerCase());
        }

        if (data.altitude !== undefined) {
            this.currentAltitude.textContent = `${data.altitude.toFixed(1)} m`;
        }

        if (data.air_speed !== undefined) {
            this.airSpeed.textContent = `${data.air_speed.toFixed(1)} m/s`;
        }

        if (data.ground_speed !== undefined) {
            this.groundSpeed.textContent = `${data.ground_speed.toFixed(1)} m/s`;
        }

        if (data.yaw !== undefined) {
            this.currentYaw.textContent = `${data.yaw.toFixed(1)}°`;
        }

        if (data.gps_satellites !== undefined) {
            this.gpsStatus.textContent = `${data.gps_satellites} Sat`;
        }

        if (data.hdop !== undefined) {
            this.hdopValue.textContent = data.hdop.toFixed(1);
        }

        if (data.telemetry !== undefined) {
            this.telemetrySignal.textContent = `${data.telemetry}%`;
        }

        // ESC data
        if (data.esc_temp !== undefined) {
            this.escTemp.textContent = `${data.esc_temp}°C`;
        }

        if (data.esc_voltage !== undefined) {
            this.escVoltage.textContent = `${data.esc_voltage.toFixed(1)} Volt`;
        }

        if (data.esc_current !== undefined) {
            this.escCurrent.textContent = `${data.esc_current.toFixed(1)} A`;
        }

        if (data.esc_humidity !== undefined) {
            this.escHumidity.textContent = `${data.esc_humidity}%`;
        }

        // Waypoint info
        if (data.waypoint_count !== undefined) {
            document.getElementById('waypointCount').textContent = `${data.waypoint_count} Waypoints`;
        }

        if (data.total_distance !== undefined) {
            document.getElementById('totalDistance').textContent = `${data.total_distance.toFixed(1)} meter`;
        }

        if (data.total_time !== undefined) {
            document.getElementById('totalTime').textContent = `${data.total_time.toFixed(2)} detik`;
        }
    }

    getModeString(modeNumber) {
        const modes = {
            0: 'Manual',
            1: 'Circle',
            2: 'Stabilize', 
            3: 'Training',
            4: 'Acro',
            5: 'FBWA',
            6: 'FBWB',
            7: 'Cruise',
            8: 'Autotune',
            10: 'Auto',
            11: 'RTL',
            12: 'Loiter',
            13: 'Takeoff',
            14: 'Avoid_ADSB',
            15: 'Guided',
            16: 'Initializing',
            17: 'QStabilize',
            18: 'QHover',
            19: 'QLoiter',
            20: 'QLand',
            21: 'QRTL',
            22: 'QAutotune',
            23: 'QAcro'
        };
        return modes[modeNumber] || `Mode ${modeNumber}`;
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
        this.textInput.focus();
    }

    sendMessage(action, payload = null) {
        if (this.socket && this.socket.readyState === WebSocket.OPEN) {
            this.socket.send(JSON.stringify({ action, payload }));
        }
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
        // Send API key to backend
        if (sevaInterface.socket && sevaInterface.socket.readyState === WebSocket.OPEN) {
            sevaInterface.socket.send(JSON.stringify({ 
                action: 'set_api_key', 
                payload: apiKey 
            }));
        }
        hideApiKeyModal();
        sevaInterface.addSystemMessage('OpenAI API Key updated');
    }
}

// Initialize the interface when page loads
let sevaInterface;
document.addEventListener('DOMContentLoaded', () => {
    sevaInterface = new SevaWebInterface();
});

// Handle API key modal keyboard events
document.addEventListener('keydown', (e) => {
    const modal = document.getElementById('apiKeyModal');
    if (modal.style.display === 'block') {
        if (e.key === 'Enter') {
            setApiKey();
        } else if (e.key === 'Escape') {
            hideApiKeyModal();
        }
    }
});