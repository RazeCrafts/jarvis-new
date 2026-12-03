import { useEffect, useRef, useState } from 'react';
import { GoogleGenAI, type InteractionWebRTCConnection } from '@google/genai';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Box,
  Gamepad2,
  Globe2,
  Pause,
  Play,
  RotateCcw,
  Square,
  Upload,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { jarvisApi } from '../client/api';
import { compressImageForGenieSeed } from '../client/audio';

type WorldsTab = 'game' | 'scene' | 'genie';
type GamePhase = 'title' | 'playing' | 'paused' | 'victory' | 'gameover';

function isSoftwareWebGL(): boolean {
  try {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl2') || c.getContext('webgl');
    if (!gl) return true;
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    if (!dbg) return false;
    const renderer = String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || '');
    return /SwiftShader|llvmpipe|Software/i.test(renderer);
  } catch {
    return true;
  }
}

function createInterceptorCraft(accentHex = 0x38bdf8): THREE.Group {
  const craft = new THREE.Group();
  const hullMat = new THREE.MeshStandardMaterial({
    color: 0xd8dee9,
    metalness: 0.72,
    roughness: 0.25,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: accentHex,
    emissive: accentHex,
    emissiveIntensity: 0.35,
    metalness: 0.5,
    roughness: 0.3,
  });
  const canopyMat = new THREE.MeshPhysicalMaterial({
    color: 0x0f172a,
    metalness: 0.2,
    roughness: 0.08,
    clearcoat: 1.0,
  });

  const fuselage = new THREE.Mesh(new THREE.ConeGeometry(0.42, 2.2, 8), hullMat);
  fuselage.rotation.x = -Math.PI / 2;
  craft.add(fuselage);

  const canopy = new THREE.Mesh(new THREE.SphereGeometry(0.28, 16, 12), canopyMat);
  canopy.scale.set(0.85, 0.65, 1.5);
  canopy.position.set(0, 0.2, -0.05);
  craft.add(canopy);

  const wingGeo = new THREE.BoxGeometry(2.5, 0.08, 0.75);
  const wings = new THREE.Mesh(wingGeo, hullMat);
  wings.position.set(0, -0.04, 0.3);
  craft.add(wings);

  const leftThruster = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 0.7, 12), trimMat);
  leftThruster.rotation.x = Math.PI / 2;
  leftThruster.position.set(-0.72, -0.05, 0.55);
  craft.add(leftThruster);

  const rightThruster = leftThruster.clone();
  rightThruster.position.x = 0.72;
  craft.add(rightThruster);

  const tailFin = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.6, 0.5), trimMat);
  tailFin.position.set(0, 0.3, 0.7);
  craft.add(tailFin);

  return craft;
}

function createScoutDrone(colorHex = 0xf97316): THREE.Group {
  const drone = new THREE.Group();
  const shellMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    metalness: 0.78,
    roughness: 0.28,
  });
  const coreMat = new THREE.MeshStandardMaterial({
    color: colorHex,
    emissive: colorHex,
    emissiveIntensity: 0.9,
    metalness: 0.2,
    roughness: 0.2,
  });

  const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.55, 1), coreMat);
  drone.add(core);

  const ringA = new THREE.Mesh(new THREE.TorusGeometry(0.82, 0.07, 10, 28), shellMat);
  drone.add(ringA);

  const ringB = new THREE.Mesh(new THREE.TorusGeometry(0.95, 0.05, 8, 28), shellMat);
  ringB.rotation.x = Math.PI / 2.4;
  drone.add(ringB);

  const finGeo = new THREE.BoxGeometry(1.75, 0.12, 0.25);
  const fin = new THREE.Mesh(finGeo, shellMat);
  drone.add(fin);

  return drone;
}

// =========================================================================
// TAB 1: FULL-VIEWPORT PROCEDURAL THREE.JS GAME ("ORBITAL DEFENSE")
// =========================================================================
function OrbitalDefenseGame() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [phase, setPhase] = useState<GamePhase>('title');
  const phaseRef = useRef<GamePhase>('title');

  const [score, setScore] = useState(0);
  const [wave, setWave] = useState(1);
  const [integrity, setIntegrity] = useState(100);
  const [muted, setMuted] = useState(false);
  const mutedRef = useRef(false);

  const audioCtxRef = useRef<AudioContext | null>(null);

  useEffect(() => {
    phaseRef.current = phase;
  }, [phase]);

  useEffect(() => {
    mutedRef.current = muted;
  }, [muted]);

  const playSfx = (kind: 'fire' | 'hit' | 'damage' | 'wave') => {
    if (mutedRef.current) return;
    try {
      if (!audioCtxRef.current) {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        audioCtxRef.current = new AudioCtx();
      }
      const ctx = audioCtxRef.current;
      if (ctx.state === 'suspended') {
        void ctx.resume();
      }
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain);
      gain.connect(ctx.destination);

      const now = ctx.currentTime;
      if (kind === 'fire') {
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(680, now);
        osc.frequency.exponentialRampToValueAtTime(220, now + 0.09);
        gain.gain.setValueAtTime(0.08, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
        osc.start(now);
        osc.stop(now + 0.1);
      } else if (kind === 'hit') {
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(280, now);
        osc.frequency.exponentialRampToValueAtTime(90, now + 0.16);
        gain.gain.setValueAtTime(0.11, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
        osc.start(now);
        osc.stop(now + 0.17);
      } else if (kind === 'damage') {
        osc.type = 'square';
        osc.frequency.setValueAtTime(140, now);
        osc.frequency.linearRampToValueAtTime(65, now + 0.24);
        gain.gain.setValueAtTime(0.12, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.25);
        osc.start(now);
        osc.stop(now + 0.26);
      } else {
        osc.type = 'sine';
        osc.frequency.setValueAtTime(440, now);
        osc.frequency.setValueAtTime(660, now + 0.1);
        gain.gain.setValueAtTime(0.09, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
        osc.start(now);
        osc.stop(now + 0.27);
      }
    } catch {
      // ignore audio context restrictions
    }
  };

  const resetSignalRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const width = container.clientWidth || 960;
    const height = container.clientHeight || 560;
    const softGl = isSoftwareWebGL();

    const renderer = new THREE.WebGLRenderer({
      antialias: !softGl,
      preserveDrawingBuffer: softGl,
      powerPreference: 'high-performance',
    });
    renderer.setPixelRatio(softGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x060913);
    scene.fog = new THREE.FogExp2(0x060913, 0.022);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const envScene = new RoomEnvironment();
    const envTarget = pmrem.fromScene(envScene, 0.04);
    scene.environment = envTarget.texture;
    envScene.dispose();

    const camera = new THREE.PerspectiveCamera(58, width / height, 0.1, 140);
    camera.position.set(0, 4.4, 9.5);
    camera.lookAt(0, 0.5, -8);

    const keyLight = new THREE.DirectionalLight(0xf8fafc, 2.2);
    keyLight.position.set(6, 12, 8);
    scene.add(keyLight);

    const rimLight = new THREE.PointLight(0x38bdf8, 12, 40);
    rimLight.position.set(-5, 3, 2);
    scene.add(rimLight);

    // Starfield
    const starPositions = new Float32Array(700 * 3);
    for (let i = 0; i < 700; i++) {
      starPositions[i * 3] = (Math.random() - 0.5) * 70;
      starPositions[i * 3 + 1] = (Math.random() - 0.5) * 40 + 4;
      starPositions[i * 3 + 2] = -Math.random() * 90 + 10;
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPositions, 3));
    const starMat = new THREE.PointsMaterial({ color: 0xcbd5e1, size: 0.14 });
    const stars = new THREE.Points(starGeo, starMat);
    scene.add(stars);

    // Player Interceptor Craft
    const playerCraft = createInterceptorCraft(0x38bdf8);
    playerCraft.position.set(0, 0, 3.2);
    scene.add(playerCraft);

    interface Bolt {
      mesh: THREE.Mesh;
      z: number;
      x: number;
      y: number;
    }
    interface Enemy {
      group: THREE.Group;
      x: number;
      y: number;
      z: number;
      speed: number;
      spin: number;
    }

    const bolts: Bolt[] = [];
    const enemies: Enemy[] = [];
    const boltGeo = new THREE.CylinderGeometry(0.06, 0.06, 0.85, 8);
    boltGeo.rotateX(Math.PI / 2);
    const boltMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x38bdf8,
      emissiveIntensity: 1.8,
    });

    let scoreVal = 0;
    let integrityVal = 100;
    let waveVal = 1;
    let spawnCooldown = 0.7;
    let fireCooldown = 0;

    const spawnEnemy = (currentWave: number) => {
      const group = createScoutDrone(currentWave >= 3 ? 0xf43f5e : 0xf97316);
      const x = (Math.random() - 0.5) * 11;
      const y = (Math.random() - 0.5) * 3.8;
      const z = -48;
      group.position.set(x, y, z);
      scene.add(group);
      enemies.push({
        group,
        x,
        y,
        z,
        speed: 9 + currentWave * 2.2 + Math.random() * 3.5,
        spin: (Math.random() - 0.5) * 3,
      });
    };

    const clearEntities = () => {
      while (bolts.length) {
        const b = bolts.pop()!;
        scene.remove(b.mesh);
      }
      while (enemies.length) {
        const e = enemies.pop()!;
        scene.remove(e.group);
      }
      scoreVal = 0;
      integrityVal = 100;
      waveVal = 1;
      spawnCooldown = 0.6;
      playerCraft.position.set(0, 0, 3.2);
      playerCraft.rotation.set(0, 0, 0);
      setScore(0);
      setIntegrity(100);
      setWave(1);
    };
    resetSignalRef.current = clearEntities;

    const keys = new Set<string>();
    const onKeyDown = (e: KeyboardEvent) => {
      keys.add(e.code);
      if (e.code === 'KeyP' && (phaseRef.current === 'playing' || phaseRef.current === 'paused')) {
        setPhase((prev) => (prev === 'playing' ? 'paused' : 'playing'));
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      keys.delete(e.code);
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);

    const onResize = () => {
      if (!container) return;
      const w = container.clientWidth || 960;
      const h = container.clientHeight || 560;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', onResize);

    let lastTime = performance.now();
    let rafId = 0;

    const animate = (now: number) => {
      rafId = requestAnimationFrame(animate);
      const dt = Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;

      // Ambient background starfield motion even on title screen
      const posAttr = starGeo.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < 700; i++) {
        let z = posAttr.getZ(i) + dt * (phaseRef.current === 'playing' ? 18 : 5);
        if (z > 12) z = -82;
        posAttr.setZ(i, z);
      }
      posAttr.needsUpdate = true;

      if (phaseRef.current === 'title') {
        playerCraft.position.y = Math.sin(now * 0.002) * 0.25;
        playerCraft.rotation.z = Math.sin(now * 0.0014) * 0.14;
      }

      if (phaseRef.current === 'playing') {
        const moveX =
          (keys.has('ArrowRight') || keys.has('KeyD') ? 1 : 0) -
          (keys.has('ArrowLeft') || keys.has('KeyA') ? 1 : 0);
        const moveY =
          (keys.has('ArrowUp') || keys.has('KeyW') ? 1 : 0) -
          (keys.has('ArrowDown') || keys.has('KeyS') ? 1 : 0);

        playerCraft.position.x = THREE.MathUtils.clamp(
          playerCraft.position.x + moveX * dt * 9.2,
          -5.8,
          5.8,
        );
        playerCraft.position.y = THREE.MathUtils.clamp(
          playerCraft.position.y + moveY * dt * 6.5,
          -2.4,
          3.2,
        );
        playerCraft.rotation.z = THREE.MathUtils.lerp(
          playerCraft.rotation.z,
          -moveX * 0.42,
          dt * 10,
        );
        playerCraft.rotation.x = THREE.MathUtils.lerp(
          playerCraft.rotation.x,
          moveY * 0.22,
          dt * 10,
        );

        fireCooldown -= dt;
        if (keys.has('Space') && fireCooldown <= 0) {
          fireCooldown = 0.18;
          const mesh = new THREE.Mesh(boltGeo, boltMat);
          mesh.position.set(playerCraft.position.x, playerCraft.position.y, 2.2);
          scene.add(mesh);
          bolts.push({
            mesh,
            x: mesh.position.x,
            y: mesh.position.y,
            z: mesh.position.z,
          });
          playSfx('fire');
        }

        // Update bolts
        for (let i = bolts.length - 1; i >= 0; i--) {
          const b = bolts[i];
          b.z -= dt * 36;
          b.mesh.position.z = b.z;
          if (b.z < -56) {
            scene.remove(b.mesh);
            bolts.splice(i, 1);
          }
        }

        // Spawn enemies
        spawnCooldown -= dt;
        if (spawnCooldown <= 0) {
          spawnEnemy(waveVal);
          spawnCooldown = Math.max(0.38, 1.25 - waveVal * 0.16);
        }

        // Update enemies & collisions
        for (let i = enemies.length - 1; i >= 0; i--) {
          const e = enemies[i];
          e.z += dt * e.speed;
          e.group.position.z = e.z;
          e.group.rotation.y += dt * e.spin;
          e.group.rotation.x += dt * 0.8;

          let destroyed = false;
          for (let j = bolts.length - 1; j >= 0; j--) {
            const b = bolts[j];
            if (b.mesh.position.distanceTo(e.group.position) < 1.2) {
              scene.remove(b.mesh);
              bolts.splice(j, 1);
              scene.remove(e.group);
              enemies.splice(i, 1);
              scoreVal += 100;
              setScore(scoreVal);
              playSfx('hit');

              const nextWave = Math.floor(scoreVal / 800) + 1;
              if (nextWave > waveVal) {
                waveVal = nextWave;
                setWave(waveVal);
                playSfx('wave');
              }
              if (scoreVal >= 3000) {
                setPhase('victory');
              }
              destroyed = true;
              break;
            }
          }
          if (destroyed) continue;

          // Ship collision or breach
          const hitShip = e.group.position.distanceTo(playerCraft.position) < 1.35;
          if (hitShip || e.z > 5.5) {
            scene.remove(e.group);
            enemies.splice(i, 1);
            integrityVal = Math.max(0, integrityVal - (hitShip ? 25 : 15));
            setIntegrity(integrityVal);
            playSfx('damage');
            if (integrityVal <= 0) {
              setPhase('gameover');
            }
          }
        }
      }

      renderer.render(scene, camera);
    };

    rafId = requestAnimationFrame(animate);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('resize', onResize);
      envTarget.dispose();
      pmrem.dispose();
      boltGeo.dispose();
      boltMat.dispose();
      starGeo.dispose();
      starMat.dispose();
      renderer.dispose();
      if (audioCtxRef.current && audioCtxRef.current.state !== 'closed') {
        void audioCtxRef.current.close().catch(() => {});
      }
    };
  }, []);

  const startGame = () => {
    resetSignalRef.current?.();
    setPhase('playing');
  };

  return (
    <div className="relative flex-1 min-h-[460px] w-full overflow-hidden bg-[#060913]">
      <div ref={mountRef} className="absolute inset-0 w-full h-full" />

      {/* Minimal Corner HUD while playing */}
      {(phase === 'playing' || phase === 'paused') && (
        <div className="absolute top-3 left-3 right-3 flex items-center justify-between pointer-events-none">
          <div className="flex items-center gap-4 px-3.5 py-2 rounded-xl bg-slate-950/90 border border-slate-800 text-xs text-slate-100 pointer-events-auto">
            <span>
              SCORE <strong className="font-mono text-sky-400">{score}</strong> / 3000
            </span>
            <span>
              WAVE <strong className="font-mono">{wave}</strong>
            </span>
            <span className="flex items-center gap-2">
              SHIELD
              <span className="w-20 h-2 rounded-full bg-slate-800 overflow-hidden inline-block">
                <span
                  className="block h-full bg-emerald-400 transition-all"
                  style={{ width: `${integrity}%` }}
                />
              </span>
            </span>
          </div>

          <div className="flex items-center gap-2 pointer-events-auto">
            <button
              type="button"
              onClick={() => setMuted((m) => !m)}
              className="p-2 rounded-xl bg-slate-950/90 border border-slate-800 text-slate-200 hover:text-white cursor-pointer"
              aria-label="Toggle sound"
            >
              {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={() => setPhase((p) => (p === 'playing' ? 'paused' : 'playing'))}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-950/90 border border-slate-800 text-xs text-slate-200 hover:text-white cursor-pointer"
            >
              {phase === 'paused' ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
              <span>{phase === 'paused' ? 'Resume' : 'Pause'}</span>
            </button>
          </div>
        </div>
      )}

      {/* Title Screen / Pause / Victory / Game Over Overlays (solid surface, zero backdrop-blur) */}
      {phase !== 'playing' && (
        <div className="absolute inset-0 flex items-center justify-center p-6 bg-slate-950/75">
          <div className="max-w-sm w-full rounded-2xl border border-slate-700 bg-slate-900 p-6 text-center space-y-4 shadow-2xl">
            <h3 className="font-display text-2xl font-bold tracking-tight text-white">
              {phase === 'title'
                ? 'ORBITAL DEFENSE'
                : phase === 'paused'
                  ? 'PAUSED'
                  : phase === 'victory'
                    ? 'SECTOR CLEARED'
                    : 'SHIELDS DEPLETED'}
            </h3>

            {phase === 'title' ? (
              <p className="text-xs text-slate-300 leading-relaxed">
                Pilot the interceptor with <strong>WASD / Arrow Keys</strong> and press{' '}
                <strong>Spacebar</strong> to fire plasma bolts. Reach 3,000 points to secure the sector.
              </p>
            ) : (
              <p className="text-sm font-mono text-sky-400">
                Score: {score} · Wave {wave}
              </p>
            )}

            <div className="flex items-center justify-center gap-2.5 pt-1">
              {phase === 'paused' ? (
                <>
                  <button
                    type="button"
                    onClick={() => setPhase('playing')}
                    className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-semibold cursor-pointer"
                  >
                    <Play className="w-4 h-4" />
                    <span>Resume</span>
                  </button>
                  <button
                    type="button"
                    onClick={startGame}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-slate-700 text-slate-200 text-xs font-medium cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Restart</span>
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={startGame}
                  className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-semibold cursor-pointer"
                >
                  <Play className="w-4 h-4" />
                  <span>{phase === 'title' ? 'Launch Mission' : 'Play Again'}</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// =========================================================================
// TAB 2: PROCEDURAL THREE.JS 3D SCENE STUDIO
// =========================================================================
function ProceduralSceneShowcase() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [explode, setExplode] = useState(0);
  const explodeRef = useRef(0);
  const [preset, setPreset] = useState<'copper' | 'obsidian' | 'polar'>('copper');
  const presetRef = useRef<'copper' | 'obsidian' | 'polar'>('copper');
  const [autoSpin, setAutoSpin] = useState(true);
  const autoSpinRef = useRef(true);

  useEffect(() => {
    explodeRef.current = explode;
  }, [explode]);

  useEffect(() => {
    presetRef.current = preset;
  }, [preset]);

  useEffect(() => {
    autoSpinRef.current = autoSpin;
  }, [autoSpin]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const w = container.clientWidth || 960;
    const h = container.clientHeight || 540;
    const softGl = isSoftwareWebGL();

    const renderer = new THREE.WebGLRenderer({
      antialias: !softGl,
      preserveDrawingBuffer: softGl,
      powerPreference: 'high-performance',
    });
    renderer.setPixelRatio(softGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.setSize(w, h);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0b0f17);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const envScene = new RoomEnvironment();
    const envTarget = pmrem.fromScene(envScene, 0.04);
    scene.environment = envTarget.texture;
    envScene.dispose();

    const camera = new THREE.PerspectiveCamera(45, w / h, 0.1, 100);
    camera.position.set(4.5, 3.2, 6.2);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.06;
    controls.minDistance = 2.5;
    controls.maxDistance = 14;

    const dirLight = new THREE.DirectionalLight(0xffffff, 2.0);
    dirLight.position.set(5, 8, 6);
    scene.add(dirLight);

    const accentLight = new THREE.PointLight(0xd97706, 8, 25);
    accentLight.position.set(-4, 2, 4);
    scene.add(accentLight);

    // Multi-part procedural Quantum Core Reactor Assembly (8 parts)
    const root = new THREE.Group();
    scene.add(root);

    const frameMat = new THREE.MeshStandardMaterial({
      color: 0xcbd5e1,
      metalness: 0.85,
      roughness: 0.2,
    });
    const coreMat = new THREE.MeshStandardMaterial({
      color: 0xd97706,
      emissive: 0xb45309,
      emissiveIntensity: 0.85,
      metalness: 0.35,
      roughness: 0.22,
    });

    const coreSphere = new THREE.Mesh(new THREE.IcosahedronGeometry(0.75, 2), coreMat);
    root.add(coreSphere);

    const gyro1 = new THREE.Mesh(new THREE.TorusGeometry(1.35, 0.09, 16, 48), frameMat);
    root.add(gyro1);

    const gyro2 = new THREE.Mesh(new THREE.TorusGeometry(1.72, 0.075, 16, 56), frameMat);
    gyro2.rotation.x = Math.PI / 3;
    root.add(gyro2);

    const gyro3 = new THREE.Mesh(new THREE.TorusGeometry(2.08, 0.06, 16, 64), frameMat);
    gyro3.rotation.y = Math.PI / 3;
    root.add(gyro3);

    const podOffsets: [number, number, number][] = [
      [1, 0, 0],
      [-1, 0, 0],
      [0, 1, 0],
      [0, -1, 0],
    ];
    const pods: THREE.Mesh[] = [];
    const podGeo = new THREE.CylinderGeometry(0.18, 0.24, 0.55, 12);
    for (const dir of podOffsets) {
      const pod = new THREE.Mesh(podGeo, frameMat);
      pod.position.set(dir[0] * 1.4, dir[1] * 1.4, 0);
      if (dir[0] !== 0) pod.rotation.z = Math.PI / 2;
      root.add(pod);
      pods.push(pod);
    }

    const baseGrid = new THREE.GridHelper(14, 24, 0x334155, 0x1e293b);
    baseGrid.position.y = -2.45;
    scene.add(baseGrid);

    const onResize = () => {
      if (!container) return;
      const nw = container.clientWidth || 960;
      const nh = container.clientHeight || 540;
      camera.aspect = nw / nh;
      camera.updateProjectionMatrix();
      renderer.setSize(nw, nh);
    };
    window.addEventListener('resize', onResize);

    let rafId = 0;
    const animate = (now: number) => {
      rafId = requestAnimationFrame(animate);
      const t = now * 0.001;

      if (presetRef.current === 'copper') {
        scene.background = new THREE.Color(0x0b0f17);
        coreMat.color.setHex(0xd97706);
        coreMat.emissive.setHex(0xb45309);
        accentLight.color.setHex(0xd97706);
      } else if (presetRef.current === 'obsidian') {
        scene.background = new THREE.Color(0x090b10);
        coreMat.color.setHex(0x38bdf8);
        coreMat.emissive.setHex(0x0284c7);
        accentLight.color.setHex(0x38bdf8);
      } else {
        scene.background = new THREE.Color(0xe2e8f0);
        coreMat.color.setHex(0x10b981);
        coreMat.emissive.setHex(0x047857);
        accentLight.color.setHex(0x10b981);
      }

      if (autoSpinRef.current) {
        gyro1.rotation.y = t * 0.6;
        gyro2.rotation.z = t * 0.45;
        gyro3.rotation.x = t * 0.35;
        coreSphere.rotation.y = -t * 0.5;
      }

      const ex = explodeRef.current;
      gyro1.scale.setScalar(1 + ex * 0.25);
      gyro2.scale.setScalar(1 + ex * 0.45);
      gyro3.scale.setScalar(1 + ex * 0.65);
      pods.forEach((pod, idx) => {
        const d = podOffsets[idx];
        const dist = 1.4 + ex * 1.4;
        pod.position.set(d[0] * dist, d[1] * dist, 0);
      });

      controls.update();
      renderer.render(scene, camera);
    };
    rafId = requestAnimationFrame(animate);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', onResize);
      controls.dispose();
      envTarget.dispose();
      pmrem.dispose();
      podGeo.dispose();
      frameMat.dispose();
      coreMat.dispose();
      renderer.dispose();
    };
  }, []);

  return (
    <div className="relative flex-1 min-h-[460px] w-full overflow-hidden">
      <div ref={mountRef} className="absolute inset-0 w-full h-full" />

      {/* Compact Control Dock (<= 15% viewport height, solid surface) */}
      <div className="absolute bottom-3 left-1/2 -translate-x-1/2 px-4 py-2.5 rounded-2xl bg-[var(--surface-bg)] border border-[var(--border-strong)] shadow-xl flex flex-wrap items-center gap-4 text-xs">
        <label className="flex items-center gap-2 text-[var(--text-secondary)]">
          <span>Explode</span>
          <input
            type="range"
            min={0}
            max={1}
            step={0.01}
            value={explode}
            onChange={(e) => setExplode(Number(e.target.value))}
            className="w-24 accent-[var(--accent-color)]"
          />
        </label>

        <select
          value={preset}
          onChange={(e) => setPreset(e.target.value as 'copper' | 'obsidian' | 'polar')}
          className="px-2.5 py-1 rounded-lg border border-[var(--border-hairline)] bg-[var(--canvas-bg)] text-xs text-[var(--text-primary)]"
        >
          <option value="copper">Copper Studio</option>
          <option value="obsidian">Obsidian Cyan</option>
          <option value="polar">Polar Daylight</option>
        </select>

        <button
          type="button"
          onClick={() => setAutoSpin((s) => !s)}
          className="px-2.5 py-1 rounded-lg border border-[var(--border-hairline)] bg-[var(--canvas-bg)] text-xs text-[var(--text-primary)] cursor-pointer"
        >
          {autoSpin ? 'Pause Rotation' : 'Auto Rotate'}
        </button>
      </div>
    </div>
  );
}

// =========================================================================
// TAB 3: GENIE 4 PLAYABLE WORLDS (WebRTC Live Interactions)
// =========================================================================
function GenieWorldsPanel() {
  const [prompt, setPrompt] = useState(
    'A tranquil sunlit stone courtyard in Kyoto with koi ponds, wooden walkways, and cherry blossoms gently drifting in the breeze. Third-person camera.',
  );
  const [steerPrompt, setSteerPrompt] = useState('');
  const [seedImageB64, setSeedImageB64] = useState<string | null>(null);
  const [seedName, setSeedName] = useState<string | null>(null);

  const [connecting, setConnecting] = useState(false);
  const [active, setActive] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(120);
  const [error, setError] = useState<string | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const sessionRef = useRef<InteractionWebRTCConnection | null>(null);
  const timerRef = useRef<number | null>(null);

  const stopWorldSession = async () => {
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    const s = sessionRef.current;
    sessionRef.current = null;
    setActive(false);
    setConnecting(false);
    if (s) {
      try {
        await s.complete();
      } catch {
        // ignore if already terminated
      }
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  };

  useEffect(() => {
    return () => {
      void stopWorldSession();
    };
  }, []);

  const sendAction = async (movement: string) => {
    const s = sessionRef.current;
    if (!s) return;
    try {
      await s.send({
        event_type: 'user_action',
        user_action: { movement },
      });
    } catch {
      // ignore transient channel errors
    }
  };

  const sendSteer = async () => {
    const s = sessionRef.current;
    const text = steerPrompt.trim();
    if (!s || !text) return;
    try {
      await s.send({
        event_type: 'steer_world',
        steer_world: { prompt_text: text },
      });
      setSteerPrompt('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to steer world.');
    }
  };

  useEffect(() => {
    if (!active) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if (e.code === 'KeyW' || e.code === 'ArrowUp') void sendAction('move_forward');
      else if (e.code === 'KeyS' || e.code === 'ArrowDown') void sendAction('move_backward');
      else if (e.code === 'KeyA' || e.code === 'ArrowLeft') void sendAction('turn_left');
      else if (e.code === 'KeyD' || e.code === 'ArrowRight') void sendAction('turn_right');
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [active]);

  const startWorld = async () => {
    await stopWorldSession();
    setError(null);
    setConnecting(true);
    setSecondsLeft(120);

    try {
      const { interactionId, authToken } = await jarvisApi.createWorldSession();
      const clientAi = new GoogleGenAI({
        apiKey: authToken,
        apiVersion: 'v1beta',
      });

      const session = await clientAi.interactions.connect(interactionId, {
        transport: 'webrtc',
      });
      sessionRef.current = session;

      if (videoRef.current) {
        session.transport.setVideoElement(videoRef.current);
      }

      // Note: Keep world_prompt and reference_image free of "type" keys for Genie 4 strict schema
      await session.send({
        event_type: 'world_setup',
        world_prompt: { prompt_text: prompt.trim() },
        ...(seedImageB64
          ? {
              reference_image: {
                data: seedImageB64,
                mime_type: 'image/jpeg',
              },
            }
          : {}),
      });

      setConnecting(false);
      setActive(true);

      timerRef.current = window.setInterval(() => {
        setSecondsLeft((prev) => {
          if (prev <= 1) {
            void stopWorldSession();
            return 0;
          }
          return prev - 1;
        });
      }, 1000);

      void (async () => {
        try {
          for await (const evt of session.receive()) {
            const ev = evt as { event_type?: string; error?: { message?: string } };
            if (ev.event_type === 'error' && ev.error?.message) {
              setError(ev.error.message);
            }
          }
        } catch {
          // stream closed normally on complete()
        } finally {
          setActive(false);
          setConnecting(false);
        }
      })();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to start Genie 4 playable world.');
      await stopWorldSession();
    }
  };

  return (
    <div className="flex-1 overflow-y-auto p-5 sm:p-6">
      <div className="max-w-4xl mx-auto space-y-4">
        <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--surface-bg)] p-4 sm:p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[var(--text-primary)]">
              Genie 4 Interactive World Stream (models/genie-4 · WebRTC)
            </span>
            {active && (
              <span className="font-mono text-xs text-amber-400">
                Session limit: {secondsLeft}s remaining
              </span>
            )}
          </div>

          <textarea
            rows={2}
            value={prompt}
            disabled={active || connecting}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="Describe the playable 3D world environment, art style, and camera perspective..."
            className="w-full px-3 py-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--canvas-bg)] text-xs text-[var(--text-primary)] focus:outline-none resize-none"
          />

          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--canvas-bg)] text-xs text-[var(--text-secondary)] cursor-pointer">
              <Upload className="w-3.5 h-3.5" />
              <span>{seedName ? `Seed: ${seedName}` : 'Optional Seed Image (<45KB)'}</span>
              <input
                type="file"
                accept="image/*"
                className="hidden"
                disabled={active || connecting}
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  if (f) {
                    const b64 = await compressImageForGenieSeed(f);
                    setSeedImageB64(b64);
                    setSeedName(f.name);
                  }
                  e.target.value = '';
                }}
              />
            </label>

            {active || connecting ? (
              <button
                type="button"
                onClick={() => void stopWorldSession()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-red-600 text-white text-xs font-medium cursor-pointer"
              >
                <Square className="w-3.5 h-3.5 fill-current" />
                <span>{connecting ? 'Connecting WebRTC...' : 'Complete & End World'}</span>
              </button>
            ) : (
              <button
                type="button"
                disabled={!prompt.trim()}
                onClick={() => void startWorld()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-medium cursor-pointer disabled:opacity-40"
                style={{
                  backgroundColor: 'var(--accent-color)',
                  color: 'var(--accent-fg)',
                }}
              >
                <Play className="w-3.5 h-3.5" />
                <span>Generate Playable World</span>
              </button>
            )}
          </div>

          {error && (
            <div className="px-3.5 py-2 rounded-xl border border-red-500/30 bg-red-500/10 text-xs text-red-400">
              {error}
            </div>
          )}
        </div>

        {/* Video Viewport + Controls */}
        <div className="rounded-2xl border border-[var(--border-hairline)] bg-black overflow-hidden relative aspect-video flex items-center justify-center">
          <video
            ref={videoRef}
            autoPlay
            playsInline
            className="w-full h-full object-contain"
          />
          {!active && !connecting && (
            <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center text-slate-400 text-xs space-y-2 pointer-events-none">
              <Globe2 className="w-8 h-8 text-slate-500" />
              <p>Click &ldquo;Generate Playable World&rdquo; to stream an interactive Genie 4 world.</p>
              <p>Use WASD / Arrow keys or the on-screen controls once active.</p>
            </div>
          )}
        </div>

        {active && (
          <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--surface-bg)] p-4 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => void sendAction('turn_left')}
                className="p-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--canvas-bg)] cursor-pointer"
                aria-label="Turn left"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => void sendAction('move_forward')}
                className="p-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--canvas-bg)] cursor-pointer"
                aria-label="Move forward"
              >
                <ArrowUp className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => void sendAction('move_backward')}
                className="p-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--canvas-bg)] cursor-pointer"
                aria-label="Move backward"
              >
                <ArrowDown className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => void sendAction('turn_right')}
                className="p-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--canvas-bg)] cursor-pointer"
                aria-label="Turn right"
              >
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>

            <div className="flex items-center gap-2 flex-1 min-w-[220px]">
              <input
                type="text"
                value={steerPrompt}
                onChange={(e) => setSteerPrompt(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') void sendSteer();
                }}
                placeholder="Steer live world (e.g. switch weather to golden sunset rain)..."
                className="flex-1 px-3 py-1.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--canvas-bg)] text-xs text-[var(--text-primary)]"
              />
              <button
                type="button"
                onClick={() => void sendSteer()}
                className="px-3 py-1.5 rounded-xl border border-[var(--border-strong)] bg-[var(--surface-elevated)] text-xs font-medium cursor-pointer"
              >
                Steer World
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export function WorldsStudioView() {
  const [tab, setTab] = useState<WorldsTab>('game');

  return (
    <div className="flex-1 min-h-0 flex flex-col">
      {/* Compact Header Strip (clean layout, <= 12% height) */}
      <div className="h-12 px-4 lg:px-6 border-b border-[var(--border-hairline)] bg-[var(--surface-bg)] flex items-center justify-between gap-3 shrink-0">
        <span className="text-xs font-medium text-[var(--text-primary)]">
          3D Worlds, Interactive Game & Procedural Studio
        </span>

        <div className="inline-flex items-center gap-1 p-0.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--canvas-bg)]">
          <button
            type="button"
            onClick={() => setTab('game')}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium cursor-pointer ${
              tab === 'game'
                ? 'bg-[var(--surface-elevated)] text-[var(--text-primary)]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Gamepad2 className="w-3.5 h-3.5" />
            <span>3D Game</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('scene')}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium cursor-pointer ${
              tab === 'scene'
                ? 'bg-[var(--surface-elevated)] text-[var(--text-primary)]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Box className="w-3.5 h-3.5" />
            <span>3D Craft Studio</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('genie')}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium cursor-pointer ${
              tab === 'genie'
                ? 'bg-[var(--surface-elevated)] text-[var(--text-primary)]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Globe2 className="w-3.5 h-3.5" />
            <span>Genie 4 Worlds</span>
          </button>
        </div>
      </div>

      {tab === 'game' && <OrbitalDefenseGame />}
      {tab === 'scene' && <ProceduralSceneShowcase />}
      {tab === 'genie' && <GenieWorldsPanel />}
    </div>
  );
}
