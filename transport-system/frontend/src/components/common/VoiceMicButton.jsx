import React, { useRef, useState, useEffect, useCallback } from 'react';
import { Mic } from 'lucide-react';

export function VoiceMicButton({ onResult, inputRef, className = '' }) {
  const [listening, setListening] = useState(false);
  const [supported, setSupported] = useState(null);
  const recognitionRef = useRef(null);
  const interimTranscriptRef = useRef('');

  useEffect(() => {
    if (typeof window === 'undefined') {
      setSupported(false);
      return;
    }
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      setSupported(false);
      return;
    }
    setSupported(true);

    const recognition = new SpeechRecognition();
    recognition.lang = 'en-IN';
    recognition.interimResults = true;
    recognition.continuous = false;
    recognition.maxAlternatives = 1;

    recognition.onstart = () => {
      setListening(true);
    };

    recognition.onresult = (event) => {
      let interim = '';
      let finalTranscript = '';

      for (let i = event.resultIndex; i < event.results.length; i++) {
        const transcript = event.results[i][0].transcript;
        if (event.results[i].isFinal) {
          finalTranscript += transcript;
        } else {
          interim += transcript;
        }
      }

      interimTranscriptRef.current = interim;

      if (finalTranscript) {
        const cleanTranscript = finalTranscript.trim();
        const capitalized = cleanTranscript.charAt(0).toUpperCase() + cleanTranscript.slice(1);
        onResult?.(capitalized);
      }
    };

    recognition.onerror = (event) => {
      if (event.error === 'not-allowed') {
        console.warn('[VoiceMic] Microphone permission denied');
      } else if (event.error !== 'aborted') {
        console.warn('[VoiceMic] Recognition error:', event.error);
      }
      setListening(false);
    };

    recognition.onend = () => {
      setListening(false);
    };

    recognitionRef.current = recognition;

    return () => {
      if (recognitionRef.current) {
        recognitionRef.current.stop();
        recognitionRef.current = null;
      }
    };
  }, [onResult]);

  const toggleListening = useCallback(() => {
    if (!supported || !recognitionRef.current) return;

    if (listening) {
      recognitionRef.current.stop();
    } else {
      try {
        recognitionRef.current.start();
      } catch (e) {
        console.warn('[VoiceMic] Could not start recognition:', e);
      }
    }
  }, [listening, supported]);

  if (!supported) return null;

  return (
    <button
      type="button"
      onClick={toggleListening}
      disabled={!supported}
      className={`
        w-7 h-7 rounded-md flex items-center justify-center shrink-0
        transition-all duration-150
        ${listening
          ? 'bg-rose-50 text-rose-600 ring-1 ring-rose-200/90'
          : 'text-slate-400 hover:text-slate-700 hover:bg-slate-100/90'
        }
        ${className}
      `}
      title={listening ? 'Listening... Click to stop' : 'Dictate with voice'}
      aria-label={listening ? 'Stop voice dictation' : 'Start voice dictation'}
      aria-pressed={listening}
    >
      <Mic className="h-[14px] w-[14px] stroke-[2] flex-shrink-0" />
      {listening && (
        <span className="absolute -top-0.5 -right-0.5 w-1.5 h-1.5 rounded-full bg-rose-500 animate-pulse" aria-hidden="true" />
      )}
    </button>
  );
}

export default VoiceMicButton;