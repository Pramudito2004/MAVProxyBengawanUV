"""
AI Chat Module Window - Enhanced Version
Randy Mackay, December 2023 - Improved January 2025

Modern chat window for MAVProxy AI integration with enhanced UI/UX

AP_FLAKE8_CLEAN
"""

# Standard library imports
import os
import re
from queue import Queue
from threading import Thread
from typing import Optional, List, Callable
import logging
from dataclasses import dataclass

# Third-party imports
import pyttsx3

# MAVProxy imports
from MAVProxy.modules.lib.wx_loader import wx
from MAVProxy.modules.mavproxy_chat import chat_openai, chat_voice_to_text


@dataclass
class CommandKeywords:
    """Dataclass to organize command keywords"""
    arm: List[str]
    disarm: List[str]
    takeoff: List[str]


class TTSManager:
    """Manages Text-to-Speech functionality with streaming support"""
    
    def __init__(self):
        self.speak_queue = Queue()
        self.is_active = True
        self.engine = None
        self._setup_speaker_thread()
    
    def _initialize_engine(self):
        """Initializes the TTS engine in its own thread."""
        self.engine = pyttsx3.init()
        rate = self.engine.getProperty('rate')
        self.engine.setProperty('rate', rate + 50)  # Increase speed
        
        # Try to set Indonesian female voice
        voices = self.engine.getProperty('voices')
        if voices:
            # Look for Indonesian female voice
            indonesian_female_voice = None
            for voice in voices:
                if 'id' in voice.id.lower() or 'indonesia' in voice.name.lower():
                    if any(keyword in voice.name.lower() for keyword in ['female', 'woman', 'zira', 'hazel', 'susan']):
                        indonesian_female_voice = voice
                        break
            
            # If no Indonesian female voice found, try any Indonesian voice
            if not indonesian_female_voice:
                for voice in voices:
                    if 'id' in voice.id.lower() or 'indonesia' in voice.name.lower():
                        indonesian_female_voice = voice
                        break
            
            if indonesian_female_voice:
                self.engine.setProperty('voice', indonesian_female_voice.id)
                logging.info(f"TTS: Using Indonesian voice - {indonesian_female_voice.name}")
            
            # Set higher pitch for female voice
            self.engine.setProperty('rate', rate + 50)
            # Note: pyttsx3 doesn't have direct pitch control, but we can adjust rate slightly

    def _setup_speaker_thread(self):
        """Initialize and start the TTS processing thread"""
        speaker_thread = Thread(target=self._process_speak_queue, daemon=True)
        speaker_thread.start()
        logging.info("TTS Manager initialized")
    
    def _process_speak_queue(self):
        """Process sentences from the speak queue in background thread"""
        self._initialize_engine()
        logging.info("TTS Engine initialized in thread.")
        while self.is_active:
            try:
                sentence = self.speak_queue.get(timeout=1)
                
                if sentence is None:  # Sentinel value
                    self.speak_queue.task_done()
                    continue
                
                if sentence.strip():
                    self.engine.say(sentence)
                    self.engine.runAndWait()
                    
            except Exception as e:
                # On some systems, the queue can be empty and still raise an exception
                pass
    
    def add_text_chunk(self, text: str):
        """
        Add text to be spoken.
        The text is split into sentences and queued for speaking.
        """
        # Split text into sentences for more natural-sounding speech flow
        sentences = re.split(r'(?<=[.!?\n])\s*', text)
        for sentence in sentences:
            if sentence.strip():
                self.speak_queue.put(sentence.strip())
    
    def flush_buffer(self):
        """
        This method is kept for interface compatibility but is less critical
        with the new sentence-based queuing.
        """
        pass
    
    def shutdown(self):
        """Shutdown the TTS manager"""
        self.is_active = False


class CommandInterceptor:
    """Handles instant command interception and execution"""
    
    def __init__(self, mpstate, status_callback: Callable[[str], None]):
        self.mpstate = mpstate
        self.status_callback = status_callback
        self.keywords = CommandKeywords(
            arm=["arm", "arming", "hidupkan", "nyalakan"],
            disarm=["disarm", "matikan", "emergency stop"],
            takeoff=["take off", "takeoff", "launch"]
        )
    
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
        
        # Priority 3: Takeoff (set GUIDED mode, continue to AI)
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
        
        logging.warning(f"Emergency disarm executed for: {original_text}")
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
        
        logging.info(f"Arm command executed for: {original_text}")
        return True
    
    def _prepare_for_takeoff(self):
        """Set GUIDED mode in preparation for takeoff"""
        self.status_callback("✈️ Preparing for takeoff (GUIDED mode)...")
        
        # Set GUIDED mode and arm
        # MAV_CMD_DO_SET_MODE = 176
        self.mpstate.master().mav.command_long_send(
            self.mpstate.settings.target_system,
            self.mpstate.settings.target_component,
            176, 0, 1, 15, 0, 0, 0, 0, 0
        )
        
        # Also arm the vehicle
        self.mpstate.master().mav.command_long_send(
            self.mpstate.settings.target_system,
            self.mpstate.settings.target_component,
            400, 0, 1, 0, 0, 0, 0, 0, 0
        )


class ChatWindow:
    """Enhanced Chat Window with modern UI and improved functionality"""
    
    def __init__(self, mpstate, wait_for_command_ack_fn):
        # Core components
        self.mpstate = mpstate
        self.chat_openai = chat_openai.chat_openai(
            self.mpstate, self._update_status, self._handle_ai_response, wait_for_command_ack_fn
        )
        self.chat_voice_to_text = chat_voice_to_text.chat_voice_to_text()
        
        # Enhanced managers
        # self.tts_manager = TTSManager()
        self.command_interceptor = CommandInterceptor(mpstate, self._update_status)
        
        # UI state
        self.is_processing = False
        
        # Initialize UI
        self._setup_application()
        self._setup_main_window()
        self._setup_api_key_dialog()
        self._create_layout()
        self._bind_events()
        
        # Start the application
        self._finalize_setup()
    
    def _setup_application(self):
        """Initialize the wxPython application"""
        self.app = wx.App()
        logging.info("Chat application initialized")
    
    def _setup_main_window(self):
        """Setup the main chat window with modern styling"""
        self.frame = wx.Frame(
            None, 
            title="🤖 MAVProxy AI Assistant", 
            size=(800, 600),
            style=wx.DEFAULT_FRAME_STYLE | wx.STAY_ON_TOP
        )
        
        # Set modern colors
        self.frame.SetBackgroundColour(wx.Colour(45, 45, 48))  # Dark theme
        
        # Create menu
        self._create_menu()
    
    def _create_menu(self):
        """Create enhanced menu bar"""
        menu_bar = wx.MenuBar()
        
        # Settings menu
        settings_menu = wx.Menu()
        settings_menu.Append(101, "🔑 Set API Key\tCtrl+K", "Configure OpenAI API Key")
        settings_menu.AppendSeparator()
        settings_menu.Append(102, "🔊 Toggle TTS\tCtrl+T", "Enable/Disable Text-to-Speech")
        settings_menu.Append(103, "📝 Clear Chat\tCtrl+L", "Clear chat history")
        
        # Help menu
        help_menu = wx.Menu()
        help_menu.Append(201, "ℹ️ About", "About MAVProxy AI Chat")
        help_menu.Append(202, "❓ Commands", "View available commands")
        
        menu_bar.Append(settings_menu, "&Settings")
        menu_bar.Append(help_menu, "&Help")
        
        self.frame.SetMenuBar(menu_bar)
        
        # Bind menu events
        self.frame.Bind(wx.EVT_MENU, self._show_api_key_dialog, id=101)
        self.frame.Bind(wx.EVT_MENU, self._toggle_tts, id=102)
        self.frame.Bind(wx.EVT_MENU, self._clear_chat, id=103)
        self.frame.Bind(wx.EVT_MENU, self._show_about, id=201)
        self.frame.Bind(wx.EVT_MENU, self._show_commands, id=202)
    
    def _setup_api_key_dialog(self):
        """Create modern API key input dialog"""
        self.api_dialog = wx.Dialog(
            self.frame, 
            title="🔑 OpenAI API Key Configuration", 
            size=(500, 150),
            style=wx.DEFAULT_DIALOG_STYLE
        )
        
        # Create sizer
        sizer = wx.BoxSizer(wx.VERTICAL)
        
        # Instructions
        instructions = wx.StaticText(
            self.api_dialog, 
            label="Enter your OpenAI API key to enable AI functionality:"
        )
        instructions.SetForegroundColour(wx.Colour(220, 220, 220))
        
        # API key input
        self.api_key_input = wx.TextCtrl(
            self.api_dialog, 
            style=wx.TE_PASSWORD | wx.TE_PROCESS_ENTER,
            size=(450, 30)
        )
        
        # Buttons
        button_sizer = wx.BoxSizer(wx.HORIZONTAL)
        ok_btn = wx.Button(self.api_dialog, wx.ID_OK, "✓ Set Key")
        cancel_btn = wx.Button(self.api_dialog, wx.ID_CANCEL, "✗ Cancel")
        
        button_sizer.Add(ok_btn, 0, wx.ALL, 5)
        button_sizer.Add(cancel_btn, 0, wx.ALL, 5)
        
        # Layout
        sizer.Add(instructions, 0, wx.ALL | wx.EXPAND, 10)
        sizer.Add(self.api_key_input, 0, wx.ALL | wx.EXPAND, 10)
        sizer.Add(button_sizer, 0, wx.ALL | wx.CENTER, 10)
        
        self.api_dialog.SetSizer(sizer)
        
        # Bind events
        self.api_dialog.Bind(wx.EVT_BUTTON, self._set_api_key, ok_btn)
        self.api_dialog.Bind(wx.EVT_TEXT_ENTER, self._set_api_key, self.api_key_input)
    
    def _create_layout(self):
        """Create the main layout with modern styling"""
        main_sizer = wx.BoxSizer(wx.VERTICAL)
        
        # Chat history area
        self._create_chat_area(main_sizer)
        
        # Status bar
        self._create_status_bar(main_sizer)
        
        # Input controls
        self._create_input_controls(main_sizer)
        
        self.frame.SetSizer(main_sizer)
    
    def _create_chat_area(self, parent_sizer):
        """Create the chat display area"""
        chat_panel = wx.Panel(self.frame)
        chat_panel.SetBackgroundColour(wx.Colour(32, 32, 35))
        
        chat_sizer = wx.BoxSizer(wx.VERTICAL)
        
        # Title
        title = wx.StaticText(chat_panel, label="💬 Chat History")
        title.SetFont(wx.Font(12, wx.FONTFAMILY_DEFAULT, wx.FONTSTYLE_NORMAL, wx.FONTWEIGHT_BOLD))
        title.SetForegroundColour(wx.Colour(255, 255, 255))
        
        # Chat text control with modern styling
        self.chat_display = wx.TextCtrl(
            chat_panel,
            style=wx.TE_MULTILINE | wx.TE_READONLY | wx.TE_RICH2 | wx.BORDER_NONE,
            size=(-1, 350)
        )
        self.chat_display.SetBackgroundColour(wx.Colour(25, 25, 28))
        self.chat_display.SetForegroundColour(wx.Colour(220, 220, 220))
        self.chat_display.SetFont(wx.Font(10, wx.FONTFAMILY_MODERN, wx.FONTSTYLE_NORMAL, wx.FONTWEIGHT_NORMAL))
        
        chat_sizer.Add(title, 0, wx.ALL, 10)
        chat_sizer.Add(self.chat_display, 1, wx.ALL | wx.EXPAND, 10)
        
        chat_panel.SetSizer(chat_sizer)
        parent_sizer.Add(chat_panel, 1, wx.ALL | wx.EXPAND, 5)
    
    def _create_status_bar(self, parent_sizer):
        """Create status display area"""
        self.status_display = wx.TextCtrl(
            self.frame,
            style=wx.TE_READONLY | wx.BORDER_SIMPLE,
            size=(-1, 30)
        )
        self.status_display.SetBackgroundColour(wx.Colour(40, 40, 45))
        self.status_display.SetForegroundColour(wx.Colour(100, 200, 100))
        self.status_display.SetValue("Ready - Enter a message or use voice input")
        
        parent_sizer.Add(self.status_display, 0, wx.ALL | wx.EXPAND, 5)
    
    def _create_input_controls(self, parent_sizer):
        """Create input controls with modern design"""
        input_panel = wx.Panel(self.frame)
        input_panel.SetBackgroundColour(wx.Colour(40, 40, 45))
        
        input_sizer = wx.BoxSizer(wx.HORIZONTAL)
        
        # Voice record button
        self.record_btn = wx.Button(
            input_panel, 
            label="🎤 Record", 
            size=(100, 35)
        )
        self.record_btn.SetBackgroundColour(wx.Colour(60, 60, 65))
        self.record_btn.SetForegroundColour(wx.Colour(255, 255, 255))
        
        # Text input
        self.text_input = wx.TextCtrl(
            input_panel,
            style=wx.TE_PROCESS_ENTER | wx.BORDER_SIMPLE,
            size=(400, 35)
        )
        self.text_input.SetBackgroundColour(wx.Colour(50, 50, 55))
        self.text_input.SetForegroundColour(wx.Colour(255, 255, 255))
        self.text_input.SetHint("Type your message here...")
        
        # Send button
        self.send_btn = wx.Button(
            input_panel,
            label="🚀 Send",
            size=(80, 35)
        )
        self.send_btn.SetBackgroundColour(wx.Colour(0, 120, 215))
        self.send_btn.SetForegroundColour(wx.Colour(255, 255, 255))
        
        # Cancel button
        self.cancel_btn = wx.Button(
            input_panel,
            label="⏹️ Stop",
            size=(80, 35)
        )
        self.cancel_btn.SetBackgroundColour(wx.Colour(196, 43, 28))
        self.cancel_btn.SetForegroundColour(wx.Colour(255, 255, 255))
        self.cancel_btn.Disable()
        
        # Layout
        input_sizer.Add(self.record_btn, 0, wx.ALL | wx.ALIGN_CENTER_VERTICAL, 5)
        input_sizer.Add(self.text_input, 1, wx.ALL | wx.ALIGN_CENTER_VERTICAL, 5)
        input_sizer.Add(self.send_btn, 0, wx.ALL | wx.ALIGN_CENTER_VERTICAL, 5)
        input_sizer.Add(self.cancel_btn, 0, wx.ALL | wx.ALIGN_CENTER_VERTICAL, 5)
        
        input_panel.SetSizer(input_sizer)
        parent_sizer.Add(input_panel, 0, wx.ALL | wx.EXPAND, 5)
    
    def _bind_events(self):
        """Bind all UI events"""
        # Input events
        self.record_btn.Bind(wx.EVT_LEFT_DOWN, self._start_recording)
        self.record_btn.Bind(wx.EVT_LEFT_UP, self._stop_recording)
        self.send_btn.Bind(wx.EVT_BUTTON, self._send_message)
        self.cancel_btn.Bind(wx.EVT_BUTTON, self._cancel_operation)
        self.text_input.Bind(wx.EVT_TEXT_ENTER, self._send_message)
        
        # Window events
        self.frame.Bind(wx.EVT_CLOSE, self._on_close)
    
    def _finalize_setup(self):
        """Finalize the setup and show the window"""
        self.text_input.SetFocus()
        self.frame.Show()
        
        # Welcome message
        welcome_msg = (
            "🤖 MAVProxy AI Assistant Ready!\n"
            "Features:\n"
            "• Natural language commands\n"
            "• Voice input (hold Record button)\n"
            "• Instant safety commands (arm/disarm)\n"
            "• Text-to-speech responses\n\n"
            "Try saying: 'What's my current altitude?' or 'Take off to 100 meters'\n"
            f"{'='*60}\n\n"
        )
        
        self.chat_display.SetDefaultStyle(wx.TextAttr(wx.Colour(100, 150, 255)))
        self.chat_display.AppendText(welcome_msg)
        
        logging.info("Chat window ready")
        self.app.MainLoop()
    
    # Event handlers
    def _send_message(self, event=None):
        """Enhanced message sending with command interception"""
        message = self.text_input.GetValue().strip()
        if not message:
            return
        
        # Clear input immediately
        self.text_input.Clear()
        
        # Display user message
        self._display_user_message(message)
        
        # Check for instant commands
        if self.command_interceptor.process_command(message):
            self._display_system_message("Command executed instantly.")
            return
        
        # Send to AI in background thread
        Thread(target=self._process_ai_request, args=(message,), daemon=True).start()
    
    def _process_ai_request(self, message: str):
        """Process AI request in background thread"""
        try:
            self._set_processing_state(True)
            self.chat_openai.send_to_assistant(message)
        except Exception as e:
            self._display_error_message(f"Error processing request: {e}")
            logging.error(f"AI request error: {e}")
        finally:
            self._set_processing_state(False)
    
    def _display_user_message(self, message: str):
        """Display user message in chat"""
        wx.CallAfter(self.chat_display.SetDefaultStyle, wx.TextAttr(wx.Colour(100, 200, 100)))
        wx.CallAfter(self.chat_display.AppendText, f"👤 You: {message}\n")
    
    def _display_system_message(self, message: str):
        """Display system message in chat"""
        wx.CallAfter(self.chat_display.SetDefaultStyle, wx.TextAttr(wx.Colour(255, 200, 100)))
        wx.CallAfter(self.chat_display.AppendText, f"⚙️ System: {message}\n\n")
    
    def _display_error_message(self, message: str):
        """Display error message in chat"""
        wx.CallAfter(self.chat_display.SetDefaultStyle, wx.TextAttr(wx.Colour(255, 100, 100)))
        wx.CallAfter(self.chat_display.AppendText, f"❌ Error: {message}\n\n")
    
    def _handle_ai_response(self, text: str):
        """Handle AI response chunks"""
        wx.CallAfter(self.chat_display.SetDefaultStyle, wx.TextAttr(wx.Colour(150, 150, 255)))
        wx.CallAfter(self.chat_display.AppendText, text)
        
        # Add to TTS queue
        # self.tts_manager.add_text_chunk(text)
    
    def _update_status(self, text: str):
        """Update status display"""
        wx.CallAfter(self.status_display.SetValue, text)
        
        # Handle completion
        completion_states = ["completed", "failed", "cancelled", "expired", "done"]
        if text.lower() in completion_states:
            # self.tts_manager.flush_buffer()
            wx.CallAfter(self.chat_display.AppendText, "\n" + "="*50 + "\n\n")
    
    def _set_processing_state(self, processing: bool):
        """Update UI based on processing state"""
        self.is_processing = processing
        wx.CallAfter(self.send_btn.Enable, not processing)
        wx.CallAfter(self.record_btn.Enable, not processing)
        wx.CallAfter(self.text_input.Enable, not processing)
        wx.CallAfter(self.cancel_btn.Enable, processing)
        
        if not processing:
            wx.CallAfter(self.text_input.SetFocus)
    
    # Voice input handlers
    def _start_recording(self, event):
        """Start voice recording"""
        Thread(target=self._record_voice, daemon=True).start()
    
    def _stop_recording(self, event):
        """Stop voice recording"""
        chat_voice_to_text.stop_recording[0] = True
    
    def _record_voice(self):
        """Handle voice recording process"""
        try:
            self._update_status("🎤 Recording audio...")
            filename = self.chat_voice_to_text.record_audio()
            
            if not filename:
                self._update_status("❌ Recording failed")
                return
            
            self._update_status("🔄 Converting speech to text...")
            text = self.chat_voice_to_text.convert_audio_to_text(filename)
            
            if not text:
                self._update_status("❌ Speech conversion failed")
                return
            
            wx.CallAfter(self.text_input.SetValue, text)
            self._update_status("✅ Speech converted - processing...")
            self._send_message()
            
        except Exception as e:
            self._update_status(f"❌ Voice input error: {e}")
            logging.error(f"Voice input error: {e}")
    
    # Menu handlers
    def _show_api_key_dialog(self, event):
        """Show API key configuration dialog"""
        if self.api_dialog.ShowModal() == wx.ID_OK:
            pass  # Handled by _set_api_key
    
    def _set_api_key(self, event):
        """Set the API key"""
        api_key = self.api_key_input.GetValue()
        if api_key:
            self.chat_openai.set_api_key(api_key)
            self.chat_voice_to_text.set_api_key(api_key)
            self._update_status("✅ API Key configured successfully")
            self.api_dialog.EndModal(wx.ID_OK)
        else:
            wx.MessageBox("Please enter a valid API key", "Error", wx.OK | wx.ICON_ERROR)
    
    def _toggle_tts(self, event):
        """Toggle text-to-speech functionality"""
        # Implementation would toggle TTS on/off
        self._update_status("🔊 TTS toggle - Feature coming soon!")
    
    def _clear_chat(self, event):
        """Clear chat history"""
        self.chat_display.Clear()
        self._update_status("🗑️ Chat history cleared")
    
    def _show_about(self, event):
        """Show about dialog"""
        about_text = (
            "MAVProxy AI Assistant v2.0\n\n"
            "Enhanced chat interface for MAVProxy with:\n"
            "• OpenAI GPT integration\n"
            "• Voice input/output\n"
            "• Instant safety commands\n"
            "• Modern dark theme UI\n\n"
            "Created by Randy Mackay\n"
            "Enhanced version - January 2025"
        )
        wx.MessageBox(about_text, "About", wx.OK | wx.ICON_INFORMATION)
    
    def _show_commands(self, event):
        """Show available commands"""
        commands_text = (
            "Available Instant Commands:\n\n"
            "🔴 DISARM: 'disarm', 'matikan', 'emergency stop'\n"
            "🟢 ARM: 'arm', 'arming', 'hidupkan', 'nyalakan'\n"
            "✈️ TAKEOFF: 'take off', 'takeoff', 'launch'\n\n"
            "Natural Language Examples:\n"
            "• 'What is my current altitude?'\n"
            "• 'Take off to 50 meters'\n"
            "• 'Return to launch'\n"
            "• 'What's my battery level?'\n"
            "• 'Set mode to AUTO'\n"
        )
        wx.MessageBox(commands_text, "Commands Help", wx.OK | wx.ICON_INFORMATION)
    
    def _cancel_operation(self, event):
        """Cancel current operation"""
        self.chat_openai.cancel_run()
        self._update_status("❌ Operation cancelled")
    
    def _on_close(self, event):
        """Handle window closing"""
        # self.tts_manager.shutdown()
        self.frame.Destroy()
        logging.info("Chat window closed")
    
    # Public interface methods
    def show(self):
        """Show the chat window"""
        wx.CallAfter(self.frame.Show)
    
    def hide(self):
        """Hide the chat window"""
        self.frame.Hide()
    
    def close(self):
        """Close the chat window"""
        self._on_close(None)
    
    


# Maintain compatibility with original interface
chat_window = ChatWindow