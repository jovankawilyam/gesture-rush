let audioCtx: AudioContext | null = null;

export function initAudio() {
  if (!audioCtx) audioCtx = new AudioContext();
  if (audioCtx.state === "suspended") audioCtx.resume();
}

function playTone(
  freq: number,
  type: OscillatorType,
  duration: number,
  vol = 0.1
) {
  if (!audioCtx) return;
  try {
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, audioCtx.currentTime);
    gain.gain.setValueAtTime(vol, audioCtx.currentTime);
    gain.gain.exponentialRampToValueAtTime(
      0.001,
      audioCtx.currentTime + duration
    );
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start();
    osc.stop(audioCtx.currentTime + duration);
  } catch {}
}

export function playHitSound() {
  playTone(800, "sine", 0.1, 0.15);
  playTone(1200, "triangle", 0.1, 0.15);
}

export function playMissSound() {
  playTone(100, "sawtooth", 0.2, 0.08);
}

export function playCountdownBeep() {
  playTone(400, "sine", 0.2, 0.15);
}

export function playGoSound() {
  playTone(800, "square", 0.5, 0.15);
}

export function playVictoryJingle() {
  playTone(400, "triangle", 0.2, 0.12);
  setTimeout(() => playTone(600, "triangle", 0.2, 0.12), 200);
  setTimeout(() => playTone(800, "triangle", 0.4, 0.15), 400);
}

export function playBeatSound() {
  playTone(150, "square", 0.1, 0.05);
  setTimeout(() => playTone(50, "sine", 0.2, 0.15), 100);
}
