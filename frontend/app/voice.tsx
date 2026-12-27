"use client";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import {
  AlertCircle,
  Check,
  Globe,
  Keyboard,
  Mic,
  RotateCcw,
  Send,
  ShieldCheck,
  Square,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { Art, useApp } from "./ui";

export type VoiceLanguage = "en" | "hi-IN";
export type VoicePrefs = {
  language: VoiceLanguage;
  autoRead: boolean;
  rate: number;
  voiceURI: string;
};
export type VoiceIssue = "" | "unsupported" | "denied" | "unavailable" | "no-speech" | "network" | "language" | "error";

type RecognitionAlternative = { transcript: string; confidence: number };
type RecognitionResult = { isFinal: boolean; length: number; [index: number]: RecognitionAlternative };
type RecognitionEvent = { resultIndex: number; results: { length: number; [index: number]: RecognitionResult } };
type RecognitionErrorEvent = { error: string; message?: string };
type RecognitionInstance = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onstart: (() => void) | null;
  onresult: ((event: RecognitionEvent) => void) | null;
  onerror: ((event: RecognitionErrorEvent) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
};
type RecognitionConstructor = new () => RecognitionInstance;
type SpeechWindow = Window & {
  SpeechRecognition?: RecognitionConstructor;
  webkitSpeechRecognition?: RecognitionConstructor;
};

const PREFS_KEY = "twiggy-voice-prefs";
const PREFS_EVENT = "twiggy-voice-prefs-change";
const RATES = [0.9, 1, 1.1];
const ISSUE_COPY: Record<Exclude<VoiceIssue, "">, string> = {
  unsupported: "Voice input is unavailable in this browser. Type your request in the transcript box or switch to typing.",
  denied:
    "Microphone permission was blocked. Allow microphone access in your browser settings, or type your request instead.",
  unavailable: "No microphone was found. Connect a microphone, type your request, or switch to typing.",
  "no-speech": "No speech was detected. Try the microphone again or type your request.",
  network: "Speech recognition could not reach the browser speech service. Check your connection or type instead.",
  language: "This browser does not support the selected speech language. Try English or type instead.",
  error: "The microphone could not start. Retry, type your request, or switch to typing.",
};

export function normalizeVoiceLanguage(value: string): VoiceLanguage {
  return value === "hi-IN" || value.startsWith("hi") ? "hi-IN" : "en";
}

export function speechRecognitionLanguage(language: VoiceLanguage | string) {
  return normalizeVoiceLanguage(language) === "hi-IN" ? "hi-IN" : "en-IN";
}

export function voiceLanguageLabel(language: VoiceLanguage | string) {
  return normalizeVoiceLanguage(language) === "hi-IN" ? "Hindi + Hinglish" : "English";
}

function sanitizePrefs(value: Partial<VoicePrefs>, fallbackLanguage: string): VoicePrefs {
  const rate = Number(value.rate);
  return {
    language: value.language ? normalizeVoiceLanguage(value.language) : normalizeVoiceLanguage(fallbackLanguage),
    autoRead: value.autoRead === true,
    rate: RATES.includes(rate) ? rate : 1,
    voiceURI: typeof value.voiceURI === "string" ? value.voiceURI.slice(0, 300) : "",
  };
}

export function readVoicePrefs(fallbackLanguage = "en"): VoicePrefs {
  const defaults = sanitizePrefs({}, fallbackLanguage);
  if (typeof window === "undefined") return defaults;
  try {
    const raw = window.localStorage.getItem(PREFS_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<VoicePrefs>;
    return {
      ...defaults,
      ...sanitizePrefs({ ...defaults, ...parsed }, fallbackLanguage),
    };
  } catch {
    return defaults;
  }
}

export function writeVoicePrefs(prefs: VoicePrefs) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    return;
  }
  window.dispatchEvent(new Event(PREFS_EVENT));
}

export function useVoicePrefs(fallbackLanguage: string) {
  const [prefs, setPrefs] = useState<VoicePrefs>(() => readVoicePrefs(fallbackLanguage));
  useEffect(() => {
    const sync = () => setPrefs(readVoicePrefs(fallbackLanguage));
    sync();
    window.addEventListener("storage", sync);
    window.addEventListener(PREFS_EVENT, sync);
    return () => {
      window.removeEventListener("storage", sync);
      window.removeEventListener(PREFS_EVENT, sync);
    };
  }, [fallbackLanguage]);
  const save = useCallback(
    (patch: Partial<VoicePrefs>) => {
      const next = sanitizePrefs({ ...prefs, ...patch }, fallbackLanguage);
      writeVoicePrefs(next);
      setPrefs(next);
    },
    [prefs, fallbackLanguage],
  );
  return { prefs, save };
}

function recognitionConstructor() {
  if (typeof window === "undefined") return undefined;
  const speechWindow = window as SpeechWindow;
  return speechWindow.SpeechRecognition || speechWindow.webkitSpeechRecognition;
}

export function speechSynthesisAvailable() {
  return (
    typeof window !== "undefined" &&
    typeof window.speechSynthesis?.speak === "function" &&
    typeof window.SpeechSynthesisUtterance === "function"
  );
}

export function useVoices() {
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  useEffect(() => {
    if (!speechSynthesisAvailable()) return;
    const synth = window.speechSynthesis;
    const load = () => setVoices(synth.getVoices());
    load();
    synth.addEventListener("voiceschanged", load);
    return () => synth.removeEventListener("voiceschanged", load);
  }, []);
  return voices;
}

export function voicesForLanguage(voices: SpeechSynthesisVoice[], language: VoiceLanguage | string) {
  const prefix = normalizeVoiceLanguage(language) === "hi-IN" ? "hi" : "en";
  return voices
    .filter((voice) => voice.lang.toLowerCase().startsWith(prefix))
    .sort((a, b) => Number(b.localService) - Number(a.localService) || a.name.localeCompare(b.name));
}

export function useSpeechOutput(prefs: VoicePrefs) {
  const [supported, setSupported] = useState(speechSynthesisAvailable);
  const voices = useVoices();
  const utteranceRef = useRef<SpeechSynthesisUtterance | null>(null);
  useEffect(() => {
    setSupported(speechSynthesisAvailable());
    return () => {
      if (speechSynthesisAvailable()) window.speechSynthesis.cancel();
      utteranceRef.current = null;
    };
  }, []);
  const stop = useCallback(() => {
    if (speechSynthesisAvailable()) window.speechSynthesis.cancel();
    utteranceRef.current = null;
  }, []);
  const speak = useCallback(
    (text: string, options?: { onStart?: () => void; onEnd?: () => void }) => {
      if (!supported) return false;
      const clean = text.trim();
      if (!clean) return false;
      try {
        const synth = window.speechSynthesis;
        synth.cancel();
        const utterance = new SpeechSynthesisUtterance(clean);
        utterance.lang = speechRecognitionLanguage(prefs.language);
        utterance.rate = prefs.rate;
        utterance.pitch = 1;
        const matching = voicesForLanguage(voices, prefs.language);
        const chosen = matching.find((voice) => voice.voiceURI === prefs.voiceURI) || matching[0];
        if (chosen) utterance.voice = chosen;
        utteranceRef.current = utterance;
        utterance.onstart = () => {
          if (utteranceRef.current === utterance) options?.onStart?.();
        };
        utterance.onend = () => {
          if (utteranceRef.current === utterance) {
            utteranceRef.current = null;
            options?.onEnd?.();
          }
        };
        utterance.onerror = () => {
          if (utteranceRef.current === utterance) {
            utteranceRef.current = null;
            options?.onEnd?.();
          }
        };
        synth.speak(utterance);
        return true;
      } catch {
        utteranceRef.current = null;
        options?.onEnd?.();
        return false;
      }
    },
    [supported, prefs, voices],
  );
  return { supported, voices, speak, stop };
}

function joinSpeech(base: string, spoken: string) {
  return [base.trim(), spoken.trim()].filter(Boolean).join(" ").trim();
}

function recognitionIssue(code: string): Exclude<VoiceIssue, ""> {
  if (code === "not-allowed" || code === "service-not-allowed") return "denied";
  if (code === "audio-capture") return "unavailable";
  if (code === "no-speech") return "no-speech";
  if (code === "network") return "network";
  if (code === "language-not-supported" || code === "bad-grammar") return "language";
  return "error";
}

export function useSpeechInput(
  language: VoiceLanguage,
  onTranscript: (transcript: string) => void,
  onStartListening?: () => void,
) {
  const [supported] = useState(() => Boolean(recognitionConstructor()));
  const [listening, setListening] = useState(false);
  const [issue, setIssue] = useState<VoiceIssue>("");
  const [message, setMessage] = useState("");
  const recognitionRef = useRef<RecognitionInstance | null>(null);
  const finalRef = useRef("");
  const baseRef = useRef("");
  const failedRef = useRef(false);
  const transcriptRef = useRef(onTranscript);
  const startRef = useRef(onStartListening);
  const languageRef = useRef(language);
  transcriptRef.current = onTranscript;
  startRef.current = onStartListening;
  languageRef.current = language;

  const detach = useCallback((instance: RecognitionInstance) => {
    instance.onstart = null;
    instance.onresult = null;
    instance.onerror = null;
    instance.onend = null;
  }, []);

  const abort = useCallback(() => {
    const current = recognitionRef.current;
    recognitionRef.current = null;
    if (current) {
      detach(current);
      try {
        current.abort();
      } catch {
        return;
      }
    }
    setListening(false);
    setIssue("");
    setMessage("");
  }, [detach]);

  useEffect(
    () => () => {
      const current = recognitionRef.current;
      recognitionRef.current = null;
      if (current) {
        detach(current);
        try {
          current.abort();
        } catch {
          return;
        }
      }
    },
    [detach],
  );

  const start = useCallback(
    (baseText = "") => {
      const Constructor = recognitionConstructor();
      if (!Constructor) {
        setIssue("unsupported");
        setMessage(ISSUE_COPY.unsupported);
        return;
      }
      const previous = recognitionRef.current;
      if (previous) {
        recognitionRef.current = null;
        detach(previous);
        try {
          previous.abort();
        } catch {
          return;
        }
      }
      baseRef.current = baseText.trim();
      finalRef.current = "";
      failedRef.current = false;
      setIssue("");
      setMessage("");
      startRef.current?.();
      const recognition = new Constructor();
      recognition.lang = speechRecognitionLanguage(languageRef.current);
      recognition.continuous = true;
      recognition.interimResults = true;
      recognition.maxAlternatives = 1;
      recognition.onstart = () => {
        if (recognitionRef.current !== recognition) return;
        setListening(true);
        setMessage("Listening. Speak naturally, then stop the recording to review your transcript.");
      };
      recognition.onresult = (event) => {
        if (recognitionRef.current !== recognition) return;
        let interim = "";
        let finalAdd = "";
        for (let index = event.resultIndex; index < event.results.length; index += 1) {
          const result = event.results[index];
          const alternative = result?.[0];
          if (!alternative?.transcript) continue;
          if (result.isFinal) finalAdd += " " + alternative.transcript;
          else interim += " " + alternative.transcript;
        }
        if (finalAdd.trim()) finalRef.current = joinSpeech(finalRef.current, finalAdd);
        const spoken = joinSpeech(finalRef.current, interim);
        transcriptRef.current(joinSpeech(baseRef.current, spoken));
      };
      recognition.onerror = (event) => {
        if (recognitionRef.current !== recognition) return;
        if (event.error === "aborted") return;
        failedRef.current = true;
        const nextIssue = recognitionIssue(event.error);
        setIssue(nextIssue);
        setListening(false);
        setMessage(ISSUE_COPY[nextIssue]);
      };
      recognition.onend = () => {
        if (recognitionRef.current !== recognition) return;
        recognitionRef.current = null;
        setListening(false);
        if (!failedRef.current) {
          setMessage("Recording stopped. Review or edit the transcript before sending.");
        }
      };
      recognitionRef.current = recognition;
      try {
        recognition.start();
      } catch {
        recognitionRef.current = null;
        detach(recognition);
        setIssue("error");
        setListening(false);
        setMessage(ISSUE_COPY.error);
      }
    },
    [detach],
  );

  const stop = useCallback(() => {
    const current = recognitionRef.current;
    if (current) {
      try {
        current.stop();
      } catch {
        recognitionRef.current = null;
      }
    }
    setListening(false);
    if (!failedRef.current) {
      setMessage("Recording stopped. Review or edit the transcript before sending.");
    }
  }, []);

  return { supported, listening, issue, message, start, stop, abort };
}

export function VoicePreferences() {
  const { profile } = useApp();
  const { prefs, save } = useVoicePrefs(profile.language);
  const voices = useVoices();
  const [supported, setSupported] = useState(speechSynthesisAvailable);
  useEffect(() => setSupported(speechSynthesisAvailable()), []);
  const matching = voicesForLanguage(voices, prefs.language);
  return (
    <section id="voice" className="card stack">
      <div className="row between">
        <h3>
          <Volume2 /> Voice &amp; speech
        </h3>
        <span className="soft">{voiceLanguageLabel(prefs.language)}</span>
      </div>
      <p>
        Voice settings stay in this browser on this device. Twiggy Genie does not store recordings or
        transcripts from speech capture beyond your submitted chat message.
      </p>
      {!supported && (
        <p className="warn">
          <AlertCircle /> Spoken replies are unavailable in this browser. Text replies and typing remain
          available.
        </p>
      )}
      <div className="grid2">
        <label>
          Voice language
          <select
            value={prefs.language}
            onChange={(event) =>
              save({ language: normalizeVoiceLanguage(event.target.value), voiceURI: "" })
            }
          >
            <option value="en">English (India)</option>
            <option value="hi-IN">Hindi + Hinglish</option>
          </select>
        </label>
        <label>
          Speech speed
          <select value={prefs.rate} onChange={(event) => save({ rate: Number(event.target.value) })}>
            <option value={0.9}>Calm · 0.9×</option>
            <option value={1}>Normal · 1×</option>
            <option value={1.1}>Brisk · 1.1×</option>
          </select>
        </label>
      </div>
      <label>
        Preferred speaking voice
        <select
          value={prefs.voiceURI}
          disabled={!matching.length}
          onChange={(event) => save({ voiceURI: event.target.value })}
        >
          <option value="">Browser default for this language</option>
          {matching.map((voice) => (
            <option key={voice.voiceURI} value={voice.voiceURI}>
              {voice.name} ({voice.lang})
            </option>
          ))}
        </select>
      </label>
      {supported && !matching.length && (
        <small>The browser did not list an installed voice for this language. It will use its default voice.</small>
      )}
      <label className="row">
        <input
          type="checkbox"
          checked={prefs.autoRead}
          onChange={(event) => save({ autoRead: event.target.checked })}
        />
        Read completed Genie replies aloud automatically
      </label>
      <small role="status">
        <Check /> Saved on this device. Auto-read is off by default. Microphone permission is controlled by your
        browser.
      </small>
      <p className="why">
        Browser speech recognition may send audio to the browser’s speech service. Availability, language
        support and Hinglish accuracy vary by browser and device. The transcript is editable and is never sent
        until you press Send transcript. You can always type.
      </p>
    </section>
  );
}

type VoicePanelProps = {
  prefs: VoicePrefs;
  savePrefs: (patch: Partial<VoicePrefs>) => void;
  transcript: string;
  setTranscript: (value: string) => void;
  onSend: (text: string) => void;
  onClose: () => void;
  onStartListening: () => void;
  disabled: boolean;
  busy: boolean;
  speaking: boolean;
  speechSupported: boolean;
  replyText: string;
  reviewPending: boolean;
  onReadReply: () => void;
  onStopSpeaking: () => void;
};

function waveformBars() {
  return Array.from({ length: 10 }, (_, index) => index);
}

export function VoicePanel({
  prefs,
  savePrefs,
  transcript,
  setTranscript,
  onSend,
  onClose,
  onStartListening,
  disabled,
  busy,
  speaking,
  speechSupported,
  replyText,
  reviewPending,
  onReadReply,
  onStopSpeaking,
}: VoicePanelProps) {
  const [sent, setSent] = useState("");
  const input = useSpeechInput(prefs.language, setTranscript, onStartListening);
  const { listening, stop, abort, start, supported: micSupported, issue, message } = input;
  const startDisabled = disabled || busy || reviewPending || !micSupported;
  const sendDisabled =
    !transcript.trim() || disabled || busy || reviewPending || listening || transcript.trim() === sent;
  const status = listening
    ? "listening"
    : busy
      ? "processing"
      : speaking
        ? "speaking"
        : issue === "denied"
          ? "denied"
          : issue === "unsupported" || !micSupported
            ? "unavailable"
            : issue
              ? "error"
              : "ready";
  const statusLabel =
    status === "listening"
      ? "Listening"
      : status === "processing"
        ? "Processing"
        : status === "speaking"
          ? "Speaking"
          : status === "denied"
            ? "Permission denied"
            : status === "unavailable"
              ? "Voice unavailable"
              : status === "error"
                ? "Try again or type"
                : "Ready to listen";

  useEffect(() => {
    if ((disabled || busy || reviewPending) && listening) stop();
  }, [disabled, busy, reviewPending, listening, stop]);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = transcript.trim();
    if (!text || sendDisabled) return;
    stop();
    setSent(text);
    onSend(text);
  }

  const begin = () => {
    if (startDisabled) return;
    start(transcript);
  };
  const cancel = () => {
    abort();
    setTranscript("");
    setSent("");
  };
  const retry = () => {
    abort();
    setTranscript("");
    input.start("");
  };
  const switchLanguage = (value: VoiceLanguage) => {
    if (listening || busy) return;
    savePrefs({ language: value, voiceURI: "" });
  };

  return (
    <section className="voice voice-panel night stack" aria-label="Voice ordering">
      <div className="voice-top">
        <span className={"voice-state " + status} role="status" aria-live="polite">
          <i aria-hidden="true" />
          {statusLabel}
        </span>
        <span className="voice-lang">
          <Globe /> {voiceLanguageLabel(prefs.language)}
        </span>
      </div>
      <div className="voice-hero">
        <Art id={11} cls="mascot" />
        <div className={"voice-wave " + (listening || speaking ? "moving" : "")} aria-hidden="true">
          {waveformBars().map((bar) => (
            <span key={bar} />
          ))}
        </div>
        <h2>Speak naturally in English, Hindi or Hinglish</h2>
        <p>Microphone access starts only when you tap Start speaking. Edit the transcript before sending.</p>
      </div>
      <form className="stack" onSubmit={submit}>
        <label className="voice-transcript">
          <span className="row between">
            <b>Live transcript</b>
            <small>{listening ? "Stop recording to edit" : "Editable"}</small>
          </span>
          <textarea
            aria-label="Voice transcript"
            value={transcript}
            rows={3}
            maxLength={1000}
            readOnly={listening}
            disabled={busy}
            onChange={(event) => setTranscript(event.target.value)}
            placeholder={
              prefs.language === "hi-IN"
                ? "Bhai, ₹300 ke andar spicy veg chahiye, peanuts nahi."
                : "Something spicy and vegetarian under ₹300, no peanuts."
            }
          />
        </label>
        <div className="chips voice-languages">
          {(["en", "hi-IN"] as const).map((value) => (
            <button
              type="button"
              key={value}
              aria-pressed={prefs.language === value}
              disabled={listening || busy}
              onClick={() => switchLanguage(value)}
            >
              {value === "en" ? "English" : "Hindi + Hinglish"}
            </button>
          ))}
        </div>
        <div className="voice-actions">
          {listening ? (
            <button type="button" className="btn lime" onClick={stop}>
              <Square /> Stop recording
            </button>
          ) : (
            <button type="button" className="btn lime" onClick={begin} disabled={startDisabled}>
              <Mic /> Start speaking
            </button>
          )}
          <button
            type="button"
            className="soft voice-ghost"
            onClick={cancel}
            disabled={busy || (!listening && !transcript)}
          >
            <X /> Cancel
          </button>
          {!listening && issue && micSupported && (
            <button type="button" className="soft voice-ghost" onClick={retry} disabled={busy}>
              <RotateCcw /> Retry
            </button>
          )}
          <button type="submit" className="btn lime" disabled={sendDisabled}>
            <Send /> Send transcript
          </button>
        </div>
      </form>
      <p
        className={"voice-message " + (issue ? "error" : "")}
        role={issue ? "alert" : "status"}
        aria-live="polite"
      >
        {message ||
          (!micSupported
            ? ISSUE_COPY.unsupported
            : "Speech is handled by your browser. Twiggy Genie does not store recordings. Typing stays available if the microphone is blocked.")}
      </p>
      <label className="row voice-toggle">
        <input
          type="checkbox"
          checked={prefs.autoRead}
          onChange={(event) => savePrefs({ autoRead: event.target.checked })}
        />
        Read completed replies aloud automatically
      </label>
      {reviewPending && (
        <div className="voice-note" role="status">
          <ShieldCheck />
          <span>A review is waiting in chat. Close this panel to approve or decline. Voice never approves actions.</span>
        </div>
      )}
      {replyText && (
        <div className="card stack voice-reply">
          <small>
            <Volume2 /> Latest Genie reply
          </small>
          <p>{replyText}</p>
          {speechSupported ? (
            <button type="button" className="soft" onClick={speaking ? onStopSpeaking : onReadReply}>
              {speaking ? <VolumeX /> : <Volume2 />}
              {speaking ? "Stop reading" : "Replay reply"}
            </button>
          ) : (
            <small>Read aloud is unavailable in this browser. Text replies remain available.</small>
          )}
        </div>
      )}
      <div className="row between voice-footer">
        <small>
          <ShieldCheck /> You review every send. Cart, budget and checkout approvals stay in chat.
        </small>
        <button type="button" className="soft voice-ghost" onClick={onClose}>
          <Keyboard /> Switch to typing
        </button>
      </div>
    </section>
  );
}
