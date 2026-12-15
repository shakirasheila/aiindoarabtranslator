export interface RecordedAudioResult {
  blob: Blob;
  base64: string;
  mimeType: string;
  durationMs: number;
}

interface WebkitWindow extends Window {
  webkitAudioContext?: typeof AudioContext;
}

const PREFERRED_MIME_TYPES = [
  "audio/webm;codecs=opus",
  "audio/webm",
  "audio/mp4;codecs=mp4a.40.2",
  "audio/mp4",
  "audio/aac",
  "audio/ogg;codecs=opus",
];

/**
 * Picks the best compressed audio MIME type supported by the current browser:
 * - Android Chrome / Desktop: audio/webm (Opus)
 * - iOS Safari: audio/mp4 (AAC)
 */
export function selectSupportedMimeType(): string {
  if (typeof MediaRecorder === "undefined" || typeof MediaRecorder.isTypeSupported !== "function") {
    return "";
  }
  for (const candidate of PREFERRED_MIME_TYPES) {
    try {
      if (MediaRecorder.isTypeSupported(candidate)) {
        return candidate;
      }
    } catch {
      // Some older Safari builds throw on unsupported codec queries
    }
  }
  return "";
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Gagal membaca rekaman suara."));
    reader.onloadend = () => {
      const result = typeof reader.result === "string" ? reader.result : "";
      const commaIdx = result.indexOf(",");
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.readAsDataURL(blob);
  });
}

/**
 * Low-bitrate (16 kbps) MediaRecorder wrapper designed for Android Chrome and iOS Safari:
 * - Never auto-stops when the user pauses to breathe
 * - Streams real-time 5-band waveform levels via AnalyserNode while recording
 * - Releases microphone tracks on stop so iOS Safari switches back to loudspeaker for TTS
 */
export class VoiceRecorder {
  private stream: MediaStream | null = null;
  private recorder: MediaRecorder | null = null;
  private chunks: Blob[] = [];
  private startedAt = 0;
  private activeMimeType = "audio/webm";

  private meterCtx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private meterRafId: number | null = null;
  private meterBins: Uint8Array<ArrayBuffer> | null = null;

  private stopResolver: ((result: RecordedAudioResult | null) => void) | null = null;
  private isCancelled = false;

  get isRecording(): boolean {
    return this.recorder !== null && this.recorder.state === "recording";
  }

  async start(onWaveLevels?: (bars: number[]) => void): Promise<void> {
    if (this.isRecording) return;

    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error(
        "Browser tidak mendukung akses mikrofon. Pastikan halaman dibuka lewat HTTPS.",
      );
    }

    if (typeof MediaRecorder === "undefined") {
      throw new Error(
        "Fitur perekaman audio (MediaRecorder) tidak tersedia pada browser ini.",
      );
    }

    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
        channelCount: 1,
      },
      video: false,
    });

    this.stream = stream;
    this.chunks = [];
    this.isCancelled = false;

    const chosenMime = selectSupportedMimeType();
    const options: MediaRecorderOptions = {
      audioBitsPerSecond: 16000,
    };
    if (chosenMime) {
      options.mimeType = chosenMime;
    }

    let recorder: MediaRecorder;
    try {
      recorder = new MediaRecorder(stream, options);
    } catch {
      // Fallback without mimeType/bitrate option if a strict mobile browser rejects it
      try {
        recorder = new MediaRecorder(stream, { audioBitsPerSecond: 16000 });
      } catch {
        recorder = new MediaRecorder(stream);
      }
    }

    this.activeMimeType =
      recorder.mimeType || chosenMime || "audio/webm";
    this.recorder = recorder;
    this.startedAt = Date.now();

    recorder.ondataavailable = (event: BlobEvent) => {
      if (event.data && event.data.size > 0) {
        this.chunks.push(event.data);
      }
    };

    recorder.onstop = async () => {
      const durationMs = Math.max(0, Date.now() - this.startedAt);
      const mime = this.activeMimeType || this.chunks[0]?.type || "audio/webm";
      const collected = this.chunks;
      const cancelled = this.isCancelled;
      const resolve = this.stopResolver;

      this.cleanupResources();

      if (!resolve) return;

      if (cancelled || collected.length === 0) {
        resolve(null);
        return;
      }

      const blob = new Blob(collected, { type: mime });
      if (blob.size < 120) {
        resolve(null);
        return;
      }

      try {
        const base64 = await blobToBase64(blob);
        resolve({
          blob,
          base64,
          mimeType: mime,
          durationMs,
        });
      } catch {
        resolve(null);
      }
    };

    recorder.onerror = () => {
      const resolve = this.stopResolver;
      this.cleanupResources();
      resolve?.(null);
    };

    // Start live waveform metering
    if (onWaveLevels) {
      this.startWaveMeter(stream, onWaveLevels);
    }

    // Use 250ms timeslice so iOS Safari and Android Chrome flush data chunks reliably
    try {
      recorder.start(250);
    } catch {
      recorder.start();
    }
  }

  stop(): Promise<RecordedAudioResult | null> {
    if (!this.recorder || this.recorder.state === "inactive") {
      this.cleanupResources();
      return Promise.resolve(null);
    }

    return new Promise((resolve) => {
      this.stopResolver = resolve;
      try {
        if (this.recorder && this.recorder.state === "recording") {
          try {
            this.recorder.requestData();
          } catch {
            // Safari occasionally throws on requestData right before stop
          }
          this.recorder.stop();
        } else {
          this.cleanupResources();
          resolve(null);
        }
      } catch {
        this.cleanupResources();
        resolve(null);
      }
    });
  }

  cancel(): void {
    this.isCancelled = true;
    if (this.recorder && this.recorder.state === "recording") {
      try {
        this.recorder.stop();
      } catch {
        this.cleanupResources();
      }
    } else {
      this.cleanupResources();
    }
  }

  private startWaveMeter(
    stream: MediaStream,
    onWaveLevels: (bars: number[]) => void,
  ): void {
    try {
      const w = window as unknown as WebkitWindow;
      const AudioCtx = window.AudioContext || w.webkitAudioContext;
      if (!AudioCtx) return;

      const ctx = new AudioCtx();
      if (ctx.state === "suspended") {
        void ctx.resume();
      }
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 64;
      analyser.smoothingTimeConstant = 0.65;
      source.connect(analyser);

      const bins = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));
      this.meterCtx = ctx;
      this.analyser = analyser;
      this.meterBins = bins;

      const tick = () => {
        if (!this.analyser || !this.meterBins) return;
        this.analyser.getByteFrequencyData(this.meterBins);
        // Sample 7 voice-frequency bands into normalized 0.15..1.0 bar heights
        const indices = [1, 2, 3, 5, 7, 9, 12];
        const bars = indices.map((idx) => {
          const val = this.meterBins![Math.min(idx, this.meterBins!.length - 1)] / 255;
          return Math.max(0.16, Math.min(1, 0.16 + val * 1.15));
        });
        onWaveLevels(bars);
        this.meterRafId = window.requestAnimationFrame(tick);
      };

      this.meterRafId = window.requestAnimationFrame(tick);
    } catch {
      // Waveform metering is purely visual; recording continues even if unavailable
    }
  }

  private stopWaveMeter(): void {
    if (this.meterRafId !== null) {
      window.cancelAnimationFrame(this.meterRafId);
      this.meterRafId = null;
    }
    this.analyser = null;
    this.meterBins = null;
    if (this.meterCtx) {
      const ctx = this.meterCtx;
      this.meterCtx = null;
      void ctx.close().catch(() => undefined);
    }
  }

  private cleanupResources(): void {
    this.stopWaveMeter();
    if (this.stream) {
      this.stream.getTracks().forEach((track) => {
        try {
          track.stop();
        } catch {
          // ignore
        }
      });
      this.stream = null;
    }
    this.recorder = null;
    this.chunks = [];
    this.stopResolver = null;
  }

  dispose(): void {
    this.cancel();
    this.cleanupResources();
  }
}
