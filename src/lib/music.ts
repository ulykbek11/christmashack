// Lightweight Web Audio API holiday music box loop (no external MP3/CORS dependency).

const NOTES: Record<string, number> = {
  C4: 261.63, D4: 293.66, E4: 329.63, F4: 349.23, G4: 392.0, A4: 440.0, B4: 493.88,
  C5: 523.25, D5: 587.33, E5: 659.25, F5: 698.46, G5: 783.99, A5: 880.0,
};

// Warm nostalgic winter pop chord + bell melody loop (16 steps)
const MELODY: (keyof typeof NOTES | null)[] = [
  "E5", "E5", "D5", null,
  "A4", "E5", "E5", "F5",
  "D5", null, "D5", "E5",
  "F5", "E5", "D5", "C5",
];

const CHORDS: (keyof typeof NOTES)[][] = [
  ["C4", "E4", "G4"],
  ["A4", "C5", "E5"],
  ["D4", "F4", "A4"],
  ["G4", "B4", "D5"],
];

class HolidayMusicPlayer {
  private ctx: AudioContext | null = null;
  private timer: number | null = null;
  private step = 0;
  private playing = false;

  isPlaying(): boolean {
    return this.playing;
  }

  start(): boolean {
    if (this.playing) return true;
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return false;
    try {
      if (!this.ctx) this.ctx = new AudioCtx();
      if (this.ctx.state === "suspended") {
        void this.ctx.resume();
      }
      this.playing = true;
      this.tick();
      this.timer = window.setInterval(() => this.tick(), 360);
      return true;
    } catch {
      this.playing = false;
      return false;
    }
  }

  stop(): void {
    this.playing = false;
    if (this.timer != null) {
      window.clearInterval(this.timer);
      this.timer = null;
    }
  }

  private tick(): void {
    if (!this.ctx || !this.playing) return;
    const now = this.ctx.currentTime;
    const idx = this.step % MELODY.length;

    const noteName = MELODY[idx];
    if (noteName && NOTES[noteName]) {
      this.playTone(NOTES[noteName], now, 0.34, 0.055, "triangle");
      this.playTone(NOTES[noteName] * 2, now, 0.18, 0.014, "sine");
    }

    if (idx % 4 === 0) {
      const chord = CHORDS[Math.floor(idx / 4) % CHORDS.length];
      for (const c of chord) {
        this.playTone(NOTES[c] * 0.5, now, 1.25, 0.018, "sine");
      }
    }

    this.step += 1;
  }

  private playTone(freq: number, when: number, dur: number, peak: number, type: OscillatorType): void {
    if (!this.ctx) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, when);
    gain.gain.setValueAtTime(0.0001, when);
    gain.gain.exponentialRampToValueAtTime(peak, when + 0.025);
    gain.gain.exponentialRampToValueAtTime(0.0001, when + dur);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(when);
    osc.stop(when + dur + 0.03);
  }
}

export const holidayMusic = new HolidayMusicPlayer();
