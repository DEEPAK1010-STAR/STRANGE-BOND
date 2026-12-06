/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState, useRef, useEffect } from "react";
import { Mic, Square, Trash2, Send, Play, Pause, AlertCircle } from "lucide-react";

interface VoiceRecorderProps {
  onSendVoice: (voiceBase64: string) => void;
  onCancel: () => void;
}

export default function VoiceRecorder({ onSendVoice, onCancel }: VoiceRecorderProps) {
  const [recording, setRecording] = useState(false);
  const [duration, setDuration] = useState(0);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [audioBlob, setAudioBlob] = useState<Blob | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [microphoneError, setMicrophoneError] = useState<string | null>(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<any>(null);
  const previewAudioRef = useRef<HTMLAudioElement | null>(null);

  // Clean up timers and recorder
  useEffect(() => {
    return () => {
      stopTimer();
      if (previewAudioRef.current) {
        previewAudioRef.current.pause();
      }
    };
  }, []);

  const startTimer = () => {
    setDuration(0);
    timerRef.current = setInterval(() => {
      setDuration((prev) => prev + 1);
    }, 1000);
  };

  const stopTimer = () => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
  };

  const startRecording = async () => {
    setMicrophoneError(null);
    setAudioUrl(null);
    setAudioBlob(null);
    audioChunksRef.current = [];

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mediaRecorder = new MediaRecorder(stream);
      mediaRecorderRef.current = mediaRecorder;

      mediaRecorder.ondataavailable = (event) => {
        if (event.data.size > 0) {
          audioChunksRef.current.push(event.data);
        }
      };

      mediaRecorder.onstop = () => {
        const audioBlobObj = new Blob(audioChunksRef.current, { type: "audio/webm" });
        const url = URL.createObjectURL(audioBlobObj);
        setAudioBlob(audioBlobObj);
        setAudioUrl(url);
        
        // Stop all tracks on the stream to release microphone light
        stream.getTracks().forEach((track) => track.stop());
      };

      mediaRecorder.start();
      setRecording(true);
      startTimer();
    } catch (err: any) {
      console.error("Microphone access failed:", err);
      setMicrophoneError(
        "Could not access microphone module. Ensure metadata permissions are loaded."
      );
    }
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current && recording) {
      mediaRecorderRef.current.stop();
      setRecording(false);
      stopTimer();
    }
  };

  const handlePreviewPlayToggle = () => {
    if (!audioUrl) return;

    if (!previewAudioRef.current) {
      const audio = new Audio(audioUrl);
      audio.onended = () => setIsPlaying(false);
      previewAudioRef.current = audio;
    }

    if (isPlaying) {
      previewAudioRef.current.pause();
      setIsPlaying(false);
    } else {
      previewAudioRef.current.play();
      setIsPlaying(true);
    }
  };

  const handleSend = async () => {
    if (!audioBlob) return;

    // Convert Blob to Base64 safely
    const reader = new FileReader();
    reader.readAsDataURL(audioBlob);
    reader.onloadend = () => {
      const base64data = reader.result as string;
      onSendVoice(base64data);
    };
  };

  // Format second counts beautifully: e.g. 0:05
  const formatTime = (secs: number) => {
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${m}:${s < 10 ? "0" : ""}${s}`;
  };

  return (
    <div className="flex flex-col p-5 bg-zinc-950 border border-white/[0.04] rounded-[24px] max-w-sm w-full shadow-2xl relative overflow-hidden transition-all duration-300">
      {/* Background waves effect on recording */}
      {recording && (
        <div className="absolute inset-0 bg-red-500/5 flex items-center justify-center pointer-events-none">
          <div className="w-24 h-24 bg-red-500/10 rounded-full animate-ping" />
        </div>
      )}

      <div className="flex items-center justify-between mb-4">
        <h4 className="text-[10px] font-bold text-zinc-400 tracking-widest uppercase flex items-center gap-1.5 font-mono">
          <span className={`w-2 h-2 rounded-full ${recording ? "bg-red-500 animate-pulse" : "bg-zinc-600"}`} />
          {recording ? "Recording Voice Doc" : audioUrl ? "Verify Recording" : "Voice message recorder"}
        </h4>
        <button
          onClick={onCancel}
          className="text-[9px] font-bold font-mono tracking-widest uppercase text-zinc-450 hover:text-white bg-zinc-900 border border-white/[0.04] px-3 py-1 rounded-lg cursor-pointer"
        >
          Cancel
        </button>
      </div>

      {microphoneError && (
        <div className="flex items-start gap-2 text-xs bg-red-500/5 border border-red-500/15 text-red-400 p-3 rounded-xl mb-4">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{microphoneError}</span>
        </div>
      )}

      {/* Main interaction state */}
      <div className="flex flex-col items-center justify-center py-6">
        {recording ? (
          <div className="flex flex-col items-center gap-3">
            <span className="text-3xl font-mono text-white font-extrabold">{formatTime(duration)}</span>
            <span className="text-[10px] text-red-400 blink tracking-wider uppercase font-bold font-mono">TAP SQUARE TO SEAL</span>
            <button
              onClick={stopRecording}
              className="w-14 h-14 rounded-full bg-red-600 hover:bg-red-500 text-white flex items-center justify-center shadow-lg hover:scale-105 transition active:scale-95 cursor-pointer border border-red-500/30"
            >
              <Square className="w-5 h-5 fill-white" />
            </button>
          </div>
        ) : audioUrl ? (
          <div className="flex flex-col items-center gap-4.5 w-full">
            <div className="flex items-center gap-4 w-full bg-[#0d0d12]/95 p-3.5 rounded-2xl border border-white/[0.04]">
              <button
                onClick={handlePreviewPlayToggle}
                className="w-10 h-10 rounded-full bg-emerald-500 hover:bg-emerald-400 text-slate-950 flex items-center justify-center shadow hover:scale-105 duration-200 cursor-pointer"
              >
                {isPlaying ? <Pause className="w-5 h-5 text-black" /> : <Play className="w-5 h-5 text-black ml-0.5" />}
              </button>
              <div className="flex-1 flex flex-col justify-center">
                <span className="text-[11.5px] font-bold text-white font-sans">Voice Note Preview</span>
                <span className="text-[9px] font-mono text-zinc-500 font-bold mt-0.5">DURATION: {formatTime(duration)}</span>
              </div>
            </div>

            <div className="flex items-center gap-3 w-full">
              <button
                onClick={() => {
                  setAudioUrl(null);
                  setAudioBlob(null);
                  if (previewAudioRef.current) {
                    previewAudioRef.current.pause();
                    previewAudioRef.current = null;
                  }
                  setIsPlaying(false);
                }}
                className="flex-1 flex items-center justify-center gap-1.5 py-2.5 px-3 border border-white/[0.04] text-xs font-bold text-zinc-400 hover:text-white rounded-xl hover:bg-white/[0.01] transition cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Discard</span>
              </button>

              <button
                onClick={handleSend}
                className="flex-1 flex items-center justify-center gap-1.5 py-2.5 px-3 bg-emerald-500 hover:bg-emerald-400 text-xs text-black font-extrabold rounded-xl transition shadow-lg cursor-pointer hover:scale-[1.01] active:scale-[0.99]"
              >
                <Send className="w-3.5 h-3.5 text-black" />
                <span>SEND CIPHER</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="flex flex-col items-center gap-4">
            <span className="text-xs text-zinc-450 text-center max-w-[210px] mb-2 leading-relaxed">
              Record a secure audio session locally. Content is packed with 256-bit keys on submission.
            </span>
            <button
              onClick={startRecording}
              className="w-16 h-16 rounded-full bg-emerald-500 hover:bg-emerald-400 text-slate-950 flex items-center justify-center shadow-lg shadow-emerald-500/10 hover:scale-105 transition active:scale-95 cursor-pointer"
            >
              <Mic className="w-6.5 h-6.5 text-black" />
            </button>
            <span className="text-[9.5px] font-bold font-mono tracking-widest text-emerald-450 uppercase">TAP TO RECORD</span>
          </div>
        )}
      </div>
    </div>
  );
}
