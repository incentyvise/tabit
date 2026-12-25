import { useCallback, useEffect, useRef, useState } from "react";
import { getPlatform } from "@/lib/platform";

function getSpeechRecognition(): typeof SpeechRecognition | undefined {
  if (typeof window === "undefined") return undefined;
  // The installed iPhone app has the API, but it never hears anything.
  const { os, standalone } = getPlatform();
  if (os === "ios" && standalone) return undefined;
  return window.SpeechRecognition ?? window.webkitSpeechRecognition;
}

/** Whether the app itself can listen; otherwise the keyboard's mic has to do. */
export const isSpeechRecognitionSupported = () => !!getSpeechRecognition();

export function useSpeechRecognition(options?: {
  onResult?: (transcript: string) => void;
  onError?: (error: string) => void;
  lang?: string;
}) {
  const [isListening, setIsListening] = useState(false);
  const [isSupported, setIsSupported] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const recognitionRef = useRef<InstanceType<
    NonNullable<typeof SpeechRecognition>
  > | null>(null);
  /** Asking for the microphone takes a while; this tells a start that was given up on. */
  const startId = useRef(0);
  const onResultRef = useRef(options?.onResult);
  const onErrorRef = useRef(options?.onError);
  const langRef = useRef(options?.lang ?? "en-US");

  onResultRef.current = options?.onResult;
  onErrorRef.current = options?.onError;
  langRef.current = options?.lang ?? "en-US";

  useEffect(() => {
    setIsSupported(!!getSpeechRecognition());
  }, []);

  /** Stops at once and drops whatever is still being heard. */
  const cancel = useCallback(() => {
    startId.current++;
    const recognition = recognitionRef.current;
    recognitionRef.current = null;
    recognition?.abort();
    setIsListening(false);
  }, []);

  const start = useCallback(() => {
    const SpeechRecognitionClass = getSpeechRecognition();
    if (!SpeechRecognitionClass) {
      const msg = "Speech recognition is not supported in this browser";
      setError(msg);
      onErrorRef.current?.(msg);
      return;
    }

    setError(null);
    cancel();
    const id = startId.current;

    const startRecognition = () => {
      if (id !== startId.current) return;
      try {
        const recognition = new SpeechRecognitionClass();
        recognition.continuous = true;
        recognition.interimResults = true;
        recognition.lang = langRef.current;

        const isCurrent = () => recognitionRef.current === recognition;

        recognition.onstart = () => {
          if (isCurrent()) setIsListening(true);
        };
        recognition.onend = () => {
          if (!isCurrent()) return;
          recognitionRef.current = null;
          setIsListening(false);
        };

        recognition.onresult = (event: SpeechRecognitionEvent) => {
          if (!isCurrent()) return;
          let transcript = "";
          for (let i = 0; i < event.results.length; i++) {
            transcript += event.results[i][0].transcript;
          }
          if (transcript.trim()) {
            onResultRef.current?.(transcript);
          }
        };

        recognition.onerror = (event: SpeechRecognitionErrorEvent) => {
          if (!isCurrent()) return;
          if (event.error === "not-allowed") {
            setError("Microphone access denied");
            onErrorRef.current?.("Microphone access denied");
          } else if (event.error === "no-speech") {
            setError("No speech detected");
            onErrorRef.current?.("No speech detected");
          } else if (event.error === "network") {
            const msg =
              "Voice input failed. Try disabling ad blockers or VPN, or use the text field instead.";
            setError(msg);
            onErrorRef.current?.(msg);
          } else {
            setError(event.error);
            onErrorRef.current?.(event.error);
          }
          setIsListening(false);
        };

        recognitionRef.current = recognition;
        recognition.start();
      } catch (err) {
        recognitionRef.current = null;
        const msg = err instanceof Error ? err.message : String(err);
        setError(msg);
        onErrorRef.current?.(msg);
      }
    };

    // Pre-request mic permission via getUserMedia before starting speech recognition.
    // Browsers persist getUserMedia grants but may re-prompt on every SpeechRecognition.start()
    // call without this. Stopping the tracks immediately — we only need the permission grant.
    // Small delay before starting recognition helps avoid "network" errors on Mac/Chrome when
    // the recognition service connects to Google before the mic stream is fully released.
    if (navigator.mediaDevices?.getUserMedia) {
      navigator.mediaDevices
        .getUserMedia({ audio: true })
        .then((stream) => {
          stream.getTracks().forEach((track) => track.stop());
          setTimeout(() => startRecognition(), 150);
        })
        .catch(() => {
          startRecognition();
        });
    } else {
      startRecognition();
    }
  }, [cancel]);

  /** The last words still come in after this. */
  const stop = useCallback(() => {
    startId.current++;
    recognitionRef.current?.stop();
    setIsListening(false);
  }, []);

  const toggle = useCallback(() => {
    if (isListening) {
      stop();
    } else {
      start();
    }
  }, [isListening, start, stop]);

  useEffect(() => {
    return () => {
      startId.current++;
      const recognition = recognitionRef.current;
      recognitionRef.current = null;
      recognition?.abort();
    };
  }, []);

  return { isListening, isSupported, error, start, stop, cancel, toggle };
}
