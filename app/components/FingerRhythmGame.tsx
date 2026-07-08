"use client";

import { useEffect, useRef, useState } from "react";
import {
  initAudio,
  playHitSound,
  playMissSound,
  playBeatSound,
  playCountdownBeep,
  playGoSound,
  playVictoryJingle,
} from "./sound";

const GAME_DURATION = 60;
const MIN_SPEED = 10;
const MAX_SPEED = 25;
const TARGET_Y_PCT = 0.85;
const P2_LANE_X = 0.15;
const P1_LANE_X = 0.65;

const NOTE_COLORS = ["#FFD93D", "#6BCB77", "#4D96FF", "#FF6B35", "#9B59B6"];
const P1_COLOR = "#4ECDC4";
const P2_COLOR = "#FF6B9D";

type GameState = "MENU" | "COUNTDOWN" | "PLAYING" | "END";

interface Note {
  id: number;
  val: number;
  y: number;
  lane: "p1" | "p2";
  xPct: number;
  hit: boolean;
  color: string;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  color: string;
  size: number;
  isWave?: boolean;
}

export default function FingerRhythmGame() {
  const [camReady, setCamReady] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const handsRef = useRef<any>(null);
  const animRef = useRef(0);

  const g = useRef({
    state: "MENU" as GameState,
    timeLeft: GAME_DURATION,
    speed: MIN_SPEED,
    notes: [] as Note[],
    particles: [] as Particle[],
    nextId: 0,
    p1: { score: 0, fingers: 0, active: false, landmarks: null as { x: number; y: number; z?: number }[] | null },
    p2: { score: 0, fingers: 0, active: false, landmarks: null as { x: number; y: number; z?: number }[] | null },
    timerInterval: null as ReturnType<typeof setInterval> | null,
    musicInterval: null as ReturnType<typeof setInterval> | null,
    camStarted: false,
    processing: false,
  });

  function updateUI() {
    const s1 = document.getElementById("score-p1");
    const s2 = document.getElementById("score-p2");
    const h1 = document.getElementById("hand-p1");
    const h2 = document.getElementById("hand-p2");
    const timer = document.getElementById("game-timer");
    if (s1) s1.textContent = String(g.current.p1.score);
    if (s2) s2.textContent = String(g.current.p2.score);
    if (h1) h1.textContent = "✋ " + g.current.p1.fingers;
    if (h2) h2.textContent = "✋ " + g.current.p2.fingers;
    if (timer) timer.textContent = String(g.current.timeLeft);
  }

  function spawnNote() {
    const val1 = Math.floor(Math.random() * 5) + 1;
    const val2 = Math.floor(Math.random() * 5) + 1;
    const id1 = g.current.nextId++;
    const id2 = g.current.nextId++;
    g.current.notes.push({
      id: id1,
      val: val1,
      y: -60,
      lane: "p1",
      xPct: P1_LANE_X,
      hit: false,
      color: NOTE_COLORS[val1 - 1],
    });
    g.current.notes.push({
      id: id2,
      val: val2,
      y: -60,
      lane: "p2",
      xPct: P2_LANE_X,
      hit: false,
      color: NOTE_COLORS[val2 - 1],
    });
  }

  function showFloatingText(x: number, y: number, text: string, isShake = false) {
    const el = document.createElement("div");
    el.className = "fixed pointer-events-none z-30 font-black";
    el.textContent = text;
    el.style.left = x - 60 + "px";
    el.style.top = y + "px";
    el.style.fontSize = isShake ? "3rem" : "2.5rem";
    el.style.fontFamily = "'Nunito', sans-serif";
    if (isShake) {
      el.style.color = "#ff3333";
      el.style.animation = "shake 0.4s forwards";
    } else {
      el.style.color = "#fff";
      el.style.textShadow =
        "0 0 10px rgba(0,0,0,0.5), 2px 2px 0 rgba(0,0,0,0.3)";
      el.style.animation = "floatUp 0.6s forwards ease-out";
    }
    document.body.appendChild(el);
    setTimeout(() => el.remove(), 600);
  }

  function createExplosion(x: number, y: number) {
    const colors = ["#FFD93D", "#FF6B9D", "#4ECDC4", "#FF6B35", "#6BCB77", "#fff"];
    for (let i = 0; i < 20; i++) {
      g.current.particles.push({
        x,
        y,
        vx: (Math.random() - 0.5) * 15,
        vy: (Math.random() - 0.5) * 15,
        life: 1,
        color: colors[Math.floor(Math.random() * colors.length)],
        size: Math.random() * 8 + 4,
      });
    }
    g.current.particles.push({
      x,
      y,
      vx: 0,
      vy: 0,
      life: 1,
      color: "#fff",
      size: 5,
      isWave: true,
    });
  }

  function createMissEffect(x: number, y: number) {
    for (let i = 0; i < 10; i++) {
      g.current.particles.push({
        x,
        y,
        vx: (Math.random() - 0.5) * 5,
        vy: Math.random() * 5,
        life: 1,
        color: "#ccc",
        size: Math.random() * 5 + 2,
      });
    }
  }

  function updateParticles() {
    const ps = g.current.particles;
    for (let i = ps.length - 1; i >= 0; i--) {
      const p = ps[i];
      if (p.isWave) {
        p.size += 5;
        p.life -= 0.05;
      } else {
        p.x += p.vx;
        p.y += p.vy;
        p.life -= 0.03;
      }
      if (p.life <= 0) ps.splice(i, 1);
    }
  }

  function drawParticles(ctx: CanvasRenderingContext2D) {
    for (const p of g.current.particles) {
      ctx.globalAlpha = p.life;
      if (p.isWave) {
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.strokeStyle = p.color;
        ctx.lineWidth = 3;
        ctx.stroke();
      } else {
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
  }

  function updateNotes() {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const targetY = canvas.height * TARGET_Y_PCT;
    const hitZone = 80 + g.current.speed * 2;

    const notes = g.current.notes;
    for (const note of notes) {
      if (note.hit) continue;
      note.y += g.current.speed;

      const p =
        note.lane === "p1"
          ? { fingers: g.current.p1.fingers, player: g.current.p1 }
          : { fingers: g.current.p2.fingers, player: g.current.p2 };
      const dist = Math.abs(note.y - targetY);

      if (dist < hitZone && p.fingers === note.val) {
        note.hit = true;
        g.current.p1.score += note.lane === "p1" ? 10 : 0;
        g.current.p2.score += note.lane === "p2" ? 10 : 0;
        playHitSound();
        const nx = note.xPct * canvas.width;
        createExplosion(nx, note.y);
        showFloatingText(
          nx,
          note.y,
          "⭐ PERFECT! ⭐"
        );
        updateUI();
      }

      if (note.y > canvas.height + 60 && !note.hit) {
        note.hit = true;
        const nx = note.xPct * canvas.width;
        createMissEffect(nx, canvas.height - 50);
        showFloatingText(nx, canvas.height - 100, "💨 MISS", true);
        playMissSound();
      }
    }

    g.current.notes = notes.filter((n) => n.y < canvas.height + 100);
  }

  function countFingers(landmarks: { x: number; y: number; z?: number }[]) {
    if (landmarks.length < 21) return 0;
    let count = 0;
    const tips = [8, 12, 16, 20];
    const pips = [6, 10, 14, 18];
    for (let i = 0; i < 4; i++) {
      if (landmarks[tips[i]].y < landmarks[pips[i]].y) count++;
    }
    if (Math.abs(landmarks[4].x - landmarks[17].x) > 0.15) count++;
    return Math.min(count, 5);
  }

  function drawHandSkeleton(
    ctx: CanvasRenderingContext2D,
    landmarks: { x: number; y: number; z?: number }[],
    color: string
  ) {
    const canvas = canvasRef.current;
    if (!canvas) return;

    ctx.strokeStyle = color;
    ctx.lineWidth = 5;
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    ctx.fillStyle = color;

    for (const lm of landmarks) {
      const x = (1 - lm.x) * canvas.width;
      const y = lm.y * canvas.height;
      ctx.beginPath();
      ctx.arc(x, y, 6, 0, Math.PI * 2);
      ctx.fill();
    }

    const connections: [number, number][] = [
      [0, 1], [1, 2], [2, 3], [3, 4],
      [0, 5], [5, 6], [6, 7], [7, 8],
      [0, 9], [9, 10], [10, 11], [11, 12],
      [0, 13], [13, 14], [14, 15], [15, 16],
      [0, 17], [17, 18], [18, 19], [19, 20],
      [5, 9], [9, 13], [13, 17], [0, 5], [0, 17],
    ];

    ctx.beginPath();
    for (const [a, b] of connections) {
      const x1 = (1 - landmarks[a].x) * canvas.width;
      const y1 = landmarks[a].y * canvas.height;
      const x2 = (1 - landmarks[b].x) * canvas.width;
      const y2 = landmarks[b].y * canvas.height;
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
    }
    ctx.stroke();
  }

  function render() {
    const canvas = canvasRef.current;
    const video = videoRef.current;
    if (!canvas || !video) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.save();
    ctx.scale(-1, 1);
    ctx.translate(-canvas.width, 0);

    if (g.current.camStarted && video.readyState >= 2) {
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    } else {
      const grad = ctx.createLinearGradient(0, 0, canvas.width, canvas.height);
      grad.addColorStop(0, "#FFF5E4");
      grad.addColorStop(1, "#FFE4E1");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
    ctx.restore();

    const targetY = canvas.height * TARGET_Y_PCT;

    const p2Tx = P2_LANE_X * canvas.width;
    ctx.beginPath();
    ctx.arc(p2Tx, targetY, 55, 0, Math.PI * 2);
    ctx.strokeStyle = P2_COLOR;
    ctx.lineWidth = 6;
    ctx.setLineDash([8, 8]);
    ctx.stroke();
    ctx.setLineDash([]);

    const p1Tx = P1_LANE_X * canvas.width;
    ctx.beginPath();
    ctx.arc(p1Tx, targetY, 55, 0, Math.PI * 2);
    ctx.strokeStyle = P1_COLOR;
    ctx.lineWidth = 6;
    ctx.setLineDash([8, 8]);
    ctx.stroke();
    ctx.setLineDash([]);

    if (g.current.p2.active && g.current.p2.landmarks) {
      drawHandSkeleton(ctx, g.current.p2.landmarks, P2_COLOR);
    }
    if (g.current.p1.active && g.current.p1.landmarks) {
      drawHandSkeleton(ctx, g.current.p1.landmarks, P1_COLOR);
    }

    updateParticles();
    drawParticles(ctx);

    if (g.current.state === "PLAYING") {
      updateNotes();

      for (const note of g.current.notes) {
        if (note.hit) continue;
        const x = note.xPct * canvas.width;

        ctx.shadowBlur = 0;

        const r = 42;
        ctx.beginPath();
        ctx.roundRect(x - r, note.y - r, r * 2, r * 2, 12);
        ctx.fillStyle = note.color;
        ctx.fill();
        ctx.strokeStyle = "#fff";
        ctx.lineWidth = 3;
        ctx.stroke();

        ctx.fillStyle = "#fff";
        ctx.font = "900 36px 'Nunito', sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.shadowBlur = 0;
        ctx.fillText(String(note.val), x, note.y + 2);
      }
    }
  }

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;

    const resize = () => {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
    };
    window.addEventListener("resize", resize);

    const scriptLoaded = () => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const Hands = (window as any).Hands;
      if (!Hands) return;

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const hands = new (Hands as any)({
        locateFile: (file: string) =>
          `https://cdn.jsdelivr.net/npm/@mediapipe/hands@0.4/${file}`,
      });
      hands.setOptions({
        maxNumHands: 2,
        modelComplexity: 1,
        minDetectionConfidence: 0.5,
        minTrackingConfidence: 0.5,
      });

      hands.onResults((results: { multiHandLandmarks?: { x: number; y: number; z?: number }[][] }) => {
        let p1Detected = false;
        let p2Detected = false;

        if (results.multiHandLandmarks) {
          for (let i = 0; i < results.multiHandLandmarks.length; i++) {
            const lm = results.multiHandLandmarks[i];
            const wristX = 1 - lm[0].x;
            const fingers = countFingers(lm);

            if (wristX > 0.5) {
              g.current.p1.fingers = fingers;
              g.current.p1.active = true;
              g.current.p1.landmarks = lm;
              p1Detected = true;
            } else {
              g.current.p2.fingers = fingers;
              g.current.p2.active = true;
              g.current.p2.landmarks = lm;
              p2Detected = true;
            }
          }
        }

        if (!p1Detected) {
          g.current.p1.fingers = 0;
          g.current.p1.active = false;
          g.current.p1.landmarks = null;
        }
        if (!p2Detected) {
          g.current.p2.fingers = 0;
          g.current.p2.active = false;
          g.current.p2.landmarks = null;
        }

        updateUI();
      });

      handsRef.current = hands;
    };

    const checkScripts = setInterval(() => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      if ((window as any).Hands) {
        clearInterval(checkScripts);
        scriptLoaded();
      }
    }, 100);

    function mainLoop() {
      if (!g.current.processing && handsRef.current && videoRef.current && g.current.camStarted && videoRef.current.readyState >= 2) {
        g.current.processing = true;
        handsRef.current.send({ image: videoRef.current })
          .then(() => { g.current.processing = false; })
          .catch(() => { g.current.processing = false; });
      }
      render();
      animRef.current = requestAnimationFrame(mainLoop);
    }

    animRef.current = requestAnimationFrame(mainLoop);

    const gCleanup = g.current;
    return () => {
      window.removeEventListener("resize", resize);
      clearInterval(checkScripts);
      cancelAnimationFrame(animRef.current);
      if (gCleanup.timerInterval) clearInterval(gCleanup.timerInterval);
      if (gCleanup.musicInterval) clearInterval(gCleanup.musicInterval);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function initCamera() {
    const btn = document.getElementById("btn-cam");
    const status = document.getElementById("cam-status");
    if (btn) {
      btn.setAttribute("disabled", "true");
      btn.textContent = "LOADING...";
    }

    initAudio();

    navigator.mediaDevices
      .getUserMedia({ video: { width: 1280, height: 720 }, audio: false })
      .then(async (stream) => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          try {
            await videoRef.current.play();
          } catch {}
          g.current.camStarted = true;
        }
        if (btn) btn.style.display = "none";
        if (status) {
          status.textContent = "Kamera Siap! 📸";
          status.style.color = "#6BCB77";
        }
        setCamReady(true);
      })
      .catch((err) => {
        console.error("Camera error:", err);
        if (status) {
          status.textContent = `Kamera error: ${err.message}`;
          status.style.color = "#ff3333";
        }
        if (btn) btn.removeAttribute("disabled");
      });
  }

  function preStartGame() {
    const menu = document.getElementById("menu-overlay");
    if (menu) menu.classList.add("hidden");

    g.current.state = "COUNTDOWN";
    const cdLayer = document.getElementById("countdown-layer");
    if (cdLayer) cdLayer.classList.remove("hidden");

    const cdText = document.getElementById("cd-text");
    let count = 3;
    if (cdText) {
      cdText.style.animation = "none";
      void cdText.offsetHeight;
      cdText.style.animation = "bounceIn 0.5s ease-out";
      cdText.textContent = String(count);
    }
    playCountdownBeep();

    const cdInterval = setInterval(() => {
      count--;
      if (count > 0) {
        if (cdText) {
          cdText.style.animation = "none";
          void cdText.offsetHeight;
          cdText.style.animation = "bounceIn 0.5s ease-out";
          cdText.textContent = String(count);
        }
        playCountdownBeep();
      } else {
        clearInterval(cdInterval);
        if (cdText) {
          cdText.style.animation = "none";
          void cdText.offsetHeight;
          cdText.style.animation = "bounceIn 0.5s ease-out";
          cdText.textContent = "GO!";
        }
        playGoSound();
        setTimeout(() => {
          if (cdLayer) cdLayer.classList.add("hidden");
          startGame();
        }, 1000);
      }
    }, 1000);
  }

  function startGame() {
    g.current.state = "PLAYING";
    g.current.p1.score = 0;
    g.current.p2.score = 0;
    g.current.timeLeft = GAME_DURATION;
    g.current.speed = MIN_SPEED;
    g.current.notes = [];
    g.current.particles = [];
    updateUI();

    g.current.musicInterval = setInterval(() => {
      if (g.current.state === "PLAYING") {
        playBeatSound();
        spawnNote();
      }
    }, 600);

    g.current.timerInterval = setInterval(() => {
      g.current.timeLeft--;
      const elapsed = GAME_DURATION - g.current.timeLeft;
      const progress = elapsed / GAME_DURATION;
      g.current.speed = MIN_SPEED + (MAX_SPEED - MIN_SPEED) * progress;
      updateUI();

      if (g.current.timeLeft <= 0) endGame();
    }, 1000);
  }

  function endGame() {
    g.current.state = "END";
    if (g.current.timerInterval) clearInterval(g.current.timerInterval);
    if (g.current.musicInterval) clearInterval(g.current.musicInterval);

    const p1s = g.current.p1.score;
    const p2s = g.current.p2.score;
    let msg = "";
    if (p1s > p2s) msg = "PLAYER 1 WINS! 🏆";
    else if (p2s > p1s) msg = "PLAYER 2 WINS! 🏆";
    else msg = "DRAW! 🤝";

    const win = document.getElementById("winner-text");
    if (win) win.textContent = msg;

    const finals = document.getElementById("final-scores");
    if (finals) {
      finals.innerHTML = `
        <span style="color:${P1_COLOR};font-weight:900">Player 1: ${p1s}</span><br>
        <span style="color:${P2_COLOR};font-weight:900">Player 2: ${p2s}</span>
      `;
    }

    const go = document.getElementById("game-over");
    if (go) go.classList.remove("hidden");

    playVictoryJingle();
  }

  function restartGame() {
    const go = document.getElementById("game-over");
    if (go) go.classList.add("hidden");

    g.current.p1.score = 0;
    g.current.p2.score = 0;
    updateUI();
    const timer = document.getElementById("game-timer");
    if (timer) timer.textContent = String(GAME_DURATION);

    preStartGame();
  }

  return (
    <>
      <video ref={videoRef} style={{ display: "none" }} playsInline />
      <canvas ref={canvasRef} />

      <style>{`
        @keyframes floatUp {
          0% { transform: translateY(0) scale(0.5); opacity: 0; }
          50% { transform: translateY(-30px) scale(1.5); opacity: 1; }
          100% { transform: translateY(-60px) scale(1); opacity: 0; }
        }
        @keyframes shake {
          0% { transform: translate(0,0); }
          20% { transform: translate(-5px,5px); }
          40% { transform: translate(5px,-5px); }
          60% { transform: translate(-5px,5px); }
          80% { transform: translate(5px,-5px); }
          100% { transform: translate(0,0); opacity: 0; }
        }
        @keyframes bounceIn {
          0% { transform: scale(0); }
          60% { transform: scale(1.15); }
          100% { transform: scale(1); }
        }
        .hidden { opacity: 0 !important; pointer-events: none !important; }
      `}</style>

      <div
        className="fixed top-0 left-0 w-full h-full pointer-events-none z-10 flex flex-col justify-between"
        style={{ fontFamily: "'Nunito', sans-serif" }}
      >
        <div
          className="flex justify-between items-start px-8 pt-5 pb-6"
          style={{
            background: "linear-gradient(to bottom, rgba(0,0,0,0.6), transparent)",
          }}
        >
          <div className="text-center font-bold" style={{ color: P2_COLOR }}>
            <div className="text-xs tracking-widest opacity-80">PLAYER 2</div>
            <div
              id="score-p2"
              className="text-5xl font-black leading-tight"
              style={{ textShadow: "0 0 10px rgba(0,0,0,0.5)" }}
            >
              0
            </div>
            <div
              id="hand-p2"
              className="text-lg font-black mt-1"
              style={{ textShadow: "0 0 10px rgba(0,0,0,0.5)" }}
            >
              ✋ 0
            </div>
          </div>

          <div
            id="game-timer"
            className="text-5xl font-black px-6 py-2 rounded-2xl border-4 border-white/60 bg-black/40 backdrop-blur-sm"
            style={{ textShadow: "0 0 10px rgba(0,0,0,0.5)" }}
          >
            60
          </div>

          <div className="text-center font-bold" style={{ color: P1_COLOR }}>
            <div className="text-xs tracking-widest opacity-80">PLAYER 1</div>
            <div
              id="score-p1"
              className="text-5xl font-black leading-tight"
              style={{ textShadow: "0 0 10px rgba(0,0,0,0.5)" }}
            >
              0
            </div>
            <div
              id="hand-p1"
              className="text-lg font-black mt-1"
              style={{ textShadow: "0 0 10px rgba(0,0,0,0.5)" }}
            >
              ✋ 0
            </div>
          </div>
        </div>
      </div>

      <div
        id="menu-overlay"
        className="fixed top-0 left-0 w-full h-full z-[100] flex flex-col items-center justify-center"
        style={{
          background: "rgba(255,255,255,0.95)",
          transition: "opacity 0.3s",
          fontFamily: "'Nunito', sans-serif",
        }}
      >
        <div className="text-7xl mb-2">🖐️</div>
        <h1
          className="text-5xl font-black mb-1"
          style={{ color: "#FF6B35" }}
        >
          GESTURE RUSH
        </h1>
       <p
  className="text-center max-w-md leading-relaxed mb-4 px-4"
  style={{ color: "#666" }}
>
  <b style={{ color: "#333" }}>TANTANGAN GERAKAN!</b>
  <br />
  Nyalakan kamera dan tiru angka yang jatuh menggunakan gestur jari.
  <br />
  Adu cepat cetak poin sebelum waktu habis dan tempo makin cepat!
  <br />
  Siapkan jari-jarimu!
</p>

        <div
          id="cam-status"
          className="text-sm mb-3"
          style={{ color: "#999" }}
        >
          Kamera belum aktif 📷
        </div>
        <button
          id="btn-cam"
          className="px-12 py-4 text-lg font-black rounded-full border-2 border-[#FF6B35] text-[#FF6B35] cursor-pointer transition-all duration-200 min-w-[250px] mb-2"
          style={{ fontFamily: "'Nunito', sans-serif" }}
          onClick={initCamera}
        >
          NYALAKAN KAMERA
        </button>
        <button
          id="btn-start"
          disabled={!camReady}
          className="px-12 py-4 text-lg font-black rounded-full cursor-pointer transition-all duration-200 min-w-[250px] text-white disabled:opacity-40 disabled:cursor-not-allowed"
          style={{
            fontFamily: "'Nunito', sans-serif",
            background: "linear-gradient(135deg, #FF6B35, #FF6B9D)",
            boxShadow: "0 8px 25px rgba(255,107,53,0.3)",
          }}
          onClick={preStartGame}
        >
          MULAI GAME 🚀
        </button>

        <div className="mt-8 text-xs text-center leading-relaxed" style={{ color: "#aaa" }}>
          Made by <b style={{ color: "#666" }}>Jovanka Wilyam</b> <p>instagram @jovankawilyamm</p>
        </div>
      </div>

      <div
        id="countdown-layer"
        className="fixed top-0 left-0 w-full h-full flex items-center justify-center z-50 pointer-events-none hidden"
      >
        <span
          id="cd-text"
          className="text-[12rem] font-black"
          style={{
            color: "#FF6B35",
            textShadow: "0 0 50px rgba(255,107,53,0.5)",
            animation: "bounceIn 0.5s ease-out",
            fontFamily: "'Nunito', sans-serif",
          }}
        >
          3
        </span>
      </div>

      <div
        id="game-over"
        className="fixed top-0 left-0 w-full h-full z-[100] flex flex-col items-center justify-center hidden"
        style={{
          background: "rgba(255,255,255,0.95)",
          transition: "opacity 0.3s",
          fontFamily: "'Nunito', sans-serif",
        }}
      >
        <div className="text-7xl mb-2">🎉</div>
        <h1
          id="winner-text"
          className="text-5xl font-black mb-4"
          style={{ color: "#FF6B35" }}
        >
          TIME&apos;S UP!
        </h1>
        <div
          id="final-scores"
          className="text-2xl mb-6 text-center leading-loose"
        />
        <button
          className="px-12 py-4 text-lg font-black rounded-full text-white cursor-pointer transition-all duration-200 min-w-[250px]"
          style={{
            fontFamily: "'Nunito', sans-serif",
            background: "linear-gradient(135deg, #FF6B35, #FF6B9D)",
            boxShadow: "0 8px 25px rgba(255,107,53,0.3)",
          }}
          onClick={restartGame}
        >
          MAIN LAGI 🔥
        </button>
      </div>
    </>
  );
}
