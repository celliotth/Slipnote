"use client";

import { useCallback, useRef, useState } from "react";

function pickMimeType(): string | undefined {
  if (typeof MediaRecorder === "undefined") return undefined;
  const candidates = [
    "audio/webm;codecs=opus",
    "audio/webm",
    "audio/mp4",
    "audio/aac",
    "video/mp4",
  ];
  return candidates.find((t) => MediaRecorder.isTypeSupported(t));
}

export function useVoiceRecorder() {
  const [recording, setRecording] = useState(false);
  const [micDenied, setMicDenied] = useState(false);
  const [unsupported, setUnsupported] = useState(false);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const mimeRef = useRef<string>("audio/webm");

  const start = useCallback(async () => {
    setMicDenied(false);
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      setUnsupported(true);
      return false;
    }
    const mime = pickMimeType();
    if (!mime) {
      setUnsupported(true);
      return false;
    }
    mimeRef.current = mime;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      chunksRef.current = [];
      const rec = new MediaRecorder(stream, { mimeType: mime });
      rec.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };
      rec.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
      };
      recorderRef.current = rec;
      rec.start(250);
      setRecording(true);
      return true;
    } catch {
      setMicDenied(true);
      return false;
    }
  }, []);

  const stop = useCallback((): Blob | null => {
    const rec = recorderRef.current;
    if (!rec || rec.state === "inactive") return null;
    rec.stop();
    setRecording(false);
    if (chunksRef.current.length === 0) return null;
    return new Blob(chunksRef.current, { type: mimeRef.current });
  }, []);

  return { recording, micDenied, unsupported, start, stop, mimeType: mimeRef.current };
}