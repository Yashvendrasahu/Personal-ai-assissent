import { useCallback, useEffect, useRef, useState } from 'react';

interface SpeechRecognitionEventLike {
  results: {
    length: number;
    [index: number]: {
      isFinal: boolean;
      [index: number]: { transcript: string };
    };
  };
}

interface SpeechRecognitionErrorEventLike {
  error: string;
}

interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start: () => void;
  stop: () => void;
  abort: () => void;
  onstart: (() => void) | null;
  onend: (() => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

export function useVoiceAssistant(options: {
  language: 'en' | 'hi';
  voiceRate: number;
  onFinalTranscript: (text: string) => void;
}) {
  const [isListening, setIsListening] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [interimTranscript, setInterimTranscript] = useState('');
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [voiceModeActive, setVoiceModeActive] = useState(false);

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const onFinalRef = useRef(options.onFinalTranscript);
  onFinalRef.current = options.onFinalTranscript;

  const speechInputSupported = Boolean(getSpeechRecognitionCtor());
  const speechOutputSupported =
    typeof window !== 'undefined' && 'speechSynthesis' in window;

  const stopSpeaking = useCallback(() => {
    if (!speechOutputSupported) return;
    window.speechSynthesis.cancel();
    setIsSpeaking(false);
  }, [speechOutputSupported]);

  const stopListening = useCallback(() => {
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // Ignore stop errors when already stopped
      }
    }
    setIsListening(false);
    setInterimTranscript('');
  }, []);

  const startListening = useCallback(() => {
    setVoiceError(null);
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      setVoiceError(
        'Voice input is not supported in this browser. Try Chrome, Edge, or Safari, or type your message below.'
      );
      return;
    }

    stopSpeaking();

    try {
      const recognition = new Ctor();
      recognition.lang = options.language === 'hi' ? 'hi-IN' : 'en-US';
      recognition.continuous = false;
      recognition.interimResults = true;

      let finalBuffer = '';

      recognition.onstart = () => {
        setIsListening(true);
        setInterimTranscript('');
      };

      recognition.onresult = (event) => {
        let interim = '';
        for (let i = 0; i < event.results.length; i++) {
          const res = event.results[i];
          const text = res[0]?.transcript || '';
          if (res.isFinal) {
            finalBuffer += text + ' ';
          } else {
            interim += text;
          }
        }
        setInterimTranscript((finalBuffer + interim).trim());
      };

      recognition.onerror = (event) => {
        setIsListening(false);
        if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
          setVoiceError(
            'Microphone access was denied. Enable microphone permission in your browser settings to use voice input.'
          );
        } else if (event.error === 'no-speech') {
          setVoiceError('No speech detected. Tap the microphone and speak clearly.');
        } else if (event.error !== 'aborted') {
          setVoiceError(`Voice recognition error (${event.error}). Please try again.`);
        }
      };

      recognition.onend = () => {
        setIsListening(false);
        const committed = finalBuffer.trim();
        setInterimTranscript('');
        if (committed) {
          onFinalRef.current(committed);
        }
      };

      recognitionRef.current = recognition;
      recognition.start();
    } catch {
      setIsListening(false);
      setVoiceError('Unable to start microphone capture. Please check your browser permissions.');
    }
  }, [options.language, stopSpeaking]);

  const speak = useCallback(
    (rawText: string) => {
      if (!speechOutputSupported || !rawText.trim()) return;
      window.speechSynthesis.cancel();

      // Strip basic markdown symbols for natural spoken output
      const cleanText = rawText
        .replace(/```[\s\S]*?```/g, ' Code block omitted. ')
        .replace(/[#*_`>~-]/g, ' ')
        .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 1600);

      if (!cleanText) return;

      const utterance = new SpeechSynthesisUtterance(cleanText);
      const isDevanagari = /[\u0900-\u097F]/.test(cleanText);
      const targetLang = isDevanagari || options.language === 'hi' ? 'hi-IN' : 'en-US';
      utterance.lang = targetLang;
      utterance.rate = Math.min(1.6, Math.max(0.6, options.voiceRate || 1.0));

      const voices = window.speechSynthesis.getVoices();
      const matched =
        voices.find((v) => v.lang.toLowerCase().startsWith(targetLang.slice(0, 2).toLowerCase())) ||
        voices.find((v) => v.default);
      if (matched) {
        utterance.voice = matched;
      }

      utterance.onstart = () => setIsSpeaking(true);
      utterance.onend = () => setIsSpeaking(false);
      utterance.onerror = () => setIsSpeaking(false);

      window.speechSynthesis.speak(utterance);
    },
    [options.language, options.voiceRate, speechOutputSupported]
  );

  useEffect(() => {
    return () => {
      recognitionRef.current?.abort();
      if (speechOutputSupported) {
        window.speechSynthesis.cancel();
      }
    };
  }, [speechOutputSupported]);

  return {
    speechInputSupported,
    speechOutputSupported,
    isListening,
    isSpeaking,
    interimTranscript,
    voiceError,
    clearVoiceError: () => setVoiceError(null),
    voiceModeActive,
    setVoiceModeActive,
    startListening,
    stopListening,
    speak,
    stopSpeaking,
  };
}
