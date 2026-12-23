import { useCallback, useEffect, useRef, useState } from "react";

/**
 * Browser-native Voice Input hook using Web Speech API (SpeechRecognition / webkitSpeechRecognition).
 * Zero third-party servers, zero audio persisted; gracefully disabled on unsupported browsers.
 */
export function useVoiceInput({ onTranscript, lang = "en-IN" } = {}) {
  const SpeechRec =
    typeof window !== "undefined"
      ? window.SpeechRecognition || window.webkitSpeechRecognition || null
      : null;

  const supported = Boolean(SpeechRec);
  const [listening, setListening] = useState(false);
  const [voiceError, setVoiceError] = useState("");
  const recRef = useRef(null);
  const onTranscriptRef = useRef(onTranscript);

  useEffect(() => {
    onTranscriptRef.current = onTranscript;
  }, [onTranscript]);

  const stop = useCallback(() => {
    try {
      recRef.current?.stop();
    } catch {
      // ignore
    }
    setListening(false);
  }, []);

  const toggle = useCallback(() => {
    if (!SpeechRec) {
      setVoiceError("Voice input is not supported in this browser (try Chrome or Edge).");
      return;
    }
    if (listening) {
      stop();
      return;
    }
    setVoiceError("");
    try {
      const rec = new SpeechRec();
      rec.lang = lang;
      rec.interimResults = false;
      rec.maxAlternatives = 1;
      rec.continuous = false;

      rec.onstart = () => setListening(true);
      rec.onend = () => setListening(false);
      rec.onerror = (evt) => {
        setListening(false);
        const code = evt?.error || "";
        if (code === "not-allowed" || code === "service-not-allowed") {
          setVoiceError("Microphone access denied. Please allow mic permission in your browser.");
        } else if (code !== "no-speech" && code !== "aborted") {
          setVoiceError("Could not capture voice input. Please try again.");
        }
      };
      rec.onresult = (evt) => {
        let finalText = "";
        for (let i = evt.resultIndex; i < evt.results.length; i += 1) {
          if (evt.results[i]?.isFinal) {
            finalText += evt.results[i][0]?.transcript || "";
          }
        }
        const cleaned = finalText.trim();
        if (cleaned && onTranscriptRef.current) {
          onTranscriptRef.current(cleaned);
        }
      };

      recRef.current = rec;
      rec.start();
    } catch {
      setListening(false);
      setVoiceError("Unable to start voice recognition.");
    }
  }, [SpeechRec, lang, listening, stop]);

  useEffect(() => () => stop(), [stop]);

  return { supported, listening, voiceError, toggle, stop };
}
