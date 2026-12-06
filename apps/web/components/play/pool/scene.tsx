'use client';

import { Component, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Canvas, useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import { TABLE, BALL_R, POCKETS, type Ball, type Frame } from '@kavren/engine';
import { ballTexture, feltTexture } from './textures';

const L = TABLE.L, W = TABLE.W, R = BALL_R;
const toX = (x: number) => x - L / 2;
const toZ = (y: number) => y - W / 2;

export interface Playback {
  frames: Frame[];
  order: number[]; // ball numbers, matching frame layout
  start: number; // performance.now() at start
  onDone: () => void;
}

export interface Guide {
  from: [number, number];
  to: [number, number]; // ghost-ball centre or cushion point
  hit: { n: number; dir: [number, number] } | null;
}

export interface SceneProps {
  balls: readonly Ball[];
  playback: Playback | null;
  aim: [number, number] | null; // unit vector, table coords
  power: number;
  guide: Guide | null;
  placing: boolean;
  view: 'player' | 'top';
  onPointer: (x: number, y: number, kind: 'move' | 'down') => void;
}

function Table() {
  const felt = useMemo(() => feltTexture(), []);
  const rail = 0.11, h = 0.045;
  const wood = '#3b2416';
  return (
    <group>
      {/* bed */}
      <mesh position={[0, -0.005, 0]} receiveShadow>
        <boxGeometry args={[L + 0.06, 0.01, W + 0.06]} />
        <meshStandardMaterial color="#1f6a4f" map={felt} roughness={0.95} />
      </mesh>
      {/* cushions */}
      {/* long cushions: two segments per side, broken by the side pocket */}
      {[-1, 1].flatMap((side) =>
        [-1, 1].map((half) => {
          const a = 0.075, b = L / 2 - 0.12;
          return (
            <mesh key={`h${side}${half}`} position={[half * ((a + b) / 2), 0.02, side * (W / 2 + 0.02)]} castShadow receiveShadow>
              <boxGeometry args={[b - a, 0.04, 0.04]} />
              <meshStandardMaterial color="#1a5c44" roughness={0.9} />
            </mesh>
          );
        }),
      )}
      {[-1, 1].map((s) => (
        <mesh key={`v${s}`} position={[s * (L / 2 + 0.02), 0.02, 0]} castShadow receiveShadow>
          <boxGeometry args={[0.04, 0.04, W - 0.22]} />
          <meshStandardMaterial color="#1a5c44" roughness={0.9} />
        </mesh>
      ))}
      {/* wooden rails */}
      {[
        [0, W / 2 + 0.04 + rail / 2, L + 2 * rail + 0.08, rail],
        [0, -W / 2 - 0.04 - rail / 2, L + 2 * rail + 0.08, rail],
      ].map(([x, z, len, d], i) => (
        <mesh key={`r${i}`} position={[x, h / 2, z]} castShadow receiveShadow>
          <boxGeometry args={[len, h + 0.01, d]} />
          <meshStandardMaterial color={wood} roughness={0.45} metalness={0.05} />
        </mesh>
      ))}
      {[-1, 1].map((s) => (
        <mesh key={`e${s}`} position={[s * (L / 2 + 0.04 + rail / 2), h / 2, 0]} castShadow receiveShadow>
          <boxGeometry args={[rail, h + 0.01, W + 0.08]} />
          <meshStandardMaterial color={wood} roughness={0.45} metalness={0.05} />
        </mesh>
      ))}
      {/* pockets */}
      {POCKETS.map(([px, py, pr], i) => (
        <mesh key={`p${i}`} position={[toX(px), 0.001, toZ(py)]} rotation={[-Math.PI / 2, 0, 0]}>
          <circleGeometry args={[pr * 1.05, 32]} />
          <meshBasicMaterial color="#050605" />
        </mesh>
      ))}
      {/* diamonds */}
      {[0.125, 0.25, 0.375, 0.625, 0.75, 0.875].map((f) =>
        [-1, 1].map((s) => (
          <mesh key={`d${f}${s}`} position={[toX(f * L), h + 0.006, s * (W / 2 + 0.04 + rail / 2)]} rotation={[-Math.PI / 2, 0, Math.PI / 4]}>
            <planeGeometry args={[0.014, 0.014]} />
            <meshStandardMaterial color="#e8dcc2" />
          </mesh>
        )),
      )}
      {[0.25, 0.5, 0.75].map((f) =>
        [-1, 1].map((s) => (
          <mesh key={`de${f}${s}`} position={[s * (L / 2 + 0.04 + rail / 2), h + 0.006, toZ(f * W)]} rotation={[-Math.PI / 2, 0, Math.PI / 4]}>
            <planeGeometry args={[0.014, 0.014]} />
            <meshStandardMaterial color="#e8dcc2" />
          </mesh>
        )),
      )}
      {/* head string and foot spot */}
      <mesh position={[toX(L / 4), 0.0012, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[0.003, W]} />
        <meshBasicMaterial color="#ffffff" transparent opacity={0.12} />
      </mesh>
      <mesh position={[toX(L * 0.75), 0.0012, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[0.006, 16]} />
        <meshBasicMaterial color="#ffffff" transparent opacity={0.3} />
      </mesh>
    </group>
  );
}

function Balls({ balls, playback }: { balls: readonly Ball[]; playback: Playback | null }) {
  const meshes = useRef<Map<number, THREE.Mesh>>(new Map());
  const done = useRef(false);
  const lastT = useRef(0);
  if (!playback) done.current = false;

  useFrame(() => {
    const now = performance.now();
    const dt = Math.min(0.05, (now - (lastT.current || now)) / 1000);
    lastT.current = now;
    if (playback) {
      const t = (now - playback.start) / 1000;
      const fr = playback.frames;
      let i = 0;
      while (i < fr.length - 2 && fr[i + 1].t < t) i++;
      const a = fr[i], b = fr[Math.min(i + 1, fr.length - 1)];
      const k = b.t > a.t ? Math.min(1, Math.max(0, (t - a.t) / (b.t - a.t))) : 1;
      playback.order.forEach((n, j) => {
        const m = meshes.current.get(n);
        if (!m) return;
        const ax = a.p[2 * j], ay = a.p[2 * j + 1], bx = b.p[2 * j], by = b.p[2 * j + 1];
        if (Number.isNaN(bx)) {
          // Dropping into a pocket.
          m.position.y = Math.max(-0.12, m.position.y - dt * 0.8);
          m.scale.setScalar(Math.max(0.01, m.scale.x - dt * 3));
          return;
        }
        m.visible = true;
        m.scale.setScalar(1);
        m.position.set(toX(ax + (bx - ax) * k), R, toZ(ay + (by - ay) * k));
        // Physics frame (x, y, z-up) to three (X, Z, Y): pseudo-vector flips sign under the axis swap.
        const wx = a.w[3 * j], wy = a.w[3 * j + 1], wz = a.w[3 * j + 2];
        const ax3 = new THREE.Vector3(-wx, -wz, -wy);
        const speed = ax3.length();
        if (speed > 1e-6) m.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(ax3.normalize(), speed * dt));
      });
      if (t > fr[fr.length - 1].t + 0.25 && !done.current) {
        done.current = true;
        playback.onDone();
      }
    } else {
      balls.forEach((b) => {
        const m = meshes.current.get(b.n);
        if (!m) return;
        m.visible = b.on;
        m.scale.setScalar(1);
        if (b.on) m.position.set(toX(b.x), R, toZ(b.y));
      });
    }
  });

  return (
    <>
      {balls.map((b) => (
        <mesh
          key={b.n}
          ref={(m) => {
            if (m) meshes.current.set(b.n, m);
          }}
          position={[toX(b.x), R, toZ(b.y)]}
          visible={b.on}
          castShadow
        >
          <sphereGeometry args={[R, 40, 28]} />
          <meshStandardMaterial map={ballTexture(b.n)} roughness={0.18} metalness={0.02} />
        </mesh>
      ))}
    </>
  );
}

function Cue({ balls, aim, power, hidden }: { balls: readonly Ball[]; aim: [number, number] | null; power: number; hidden: boolean }) {
  const cue = balls.find((b) => b.n === 0);
  if (!cue || !cue.on || !aim || hidden) return null;
  const back = 0.03 + power * 0.18;
  const len = 1.45;
  const cx = toX(cue.x) - aim[0] * (R + back + len / 2);
  const cz = toZ(cue.y) - aim[1] * (R + back + len / 2);
  const yaw = Math.atan2(-aim[1], aim[0]);
  return (
    <group position={[cx, R + 0.035, cz]} rotation={[0, yaw, 0]}>
      <group rotation={[0, 0, -0.06]}>
        <mesh rotation={[0, 0, Math.PI / 2]} castShadow>
          <cylinderGeometry args={[0.0065, 0.0145, len, 20]} />
          <meshStandardMaterial color="#c9a27a" roughness={0.4} />
        </mesh>
        <mesh position={[-len * 0.32, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.0142, 0.0146, len * 0.36, 20]} />
          <meshStandardMaterial color="#1b1412" roughness={0.5} />
        </mesh>
        <mesh position={[len / 2 - 0.012, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.0066, 0.0066, 0.024, 16]} />
          <meshStandardMaterial color="#ece7dc" roughness={0.6} />
        </mesh>
      </group>
    </group>
  );
}

function GuideLines({ guide }: { guide: Guide | null }) {
  const geo = useMemo(() => {
    if (!guide) return null;
    const pts = [new THREE.Vector3(toX(guide.from[0]), R * 0.3, toZ(guide.from[1])), new THREE.Vector3(toX(guide.to[0]), R * 0.3, toZ(guide.to[1]))];
    return new THREE.BufferGeometry().setFromPoints(pts);
  }, [guide]);
  const obj = useMemo(() => {
    if (!guide?.hit) return null;
    const s = guide.to;
    const pts = [new THREE.Vector3(toX(s[0]), R * 0.3, toZ(s[1])), new THREE.Vector3(toX(s[0] + guide.hit.dir[0] * 0.22), R * 0.3, toZ(s[1] + guide.hit.dir[1] * 0.22))];
    return new THREE.BufferGeometry().setFromPoints(pts);
  }, [guide]);
  if (!guide || !geo) return null;
  return (
    <group>
      <line>
        <primitive object={geo} attach="geometry" />
        <lineBasicMaterial color="#ece7dc" transparent opacity={0.55} />
      </line>
      <mesh position={[toX(guide.to[0]), R, toZ(guide.to[1])]}>
        <sphereGeometry args={[R, 24, 16]} />
        <meshBasicMaterial color="#ece7dc" transparent opacity={0.16} wireframe />
      </mesh>
      {obj && (
        <line>
          <primitive object={obj} attach="geometry" />
          <lineBasicMaterial color="#e6b964" transparent opacity={0.8} />
        </line>
      )}
    </group>
  );
}

function CameraRig({ view }: { view: 'player' | 'top' }) {
  const { camera, size } = useThree();
  useFrame(() => {
    const aspect = size.width / size.height;
    const cam = camera as THREE.PerspectiveCamera;
    if (view === 'top') {
      // Fit the whole table, whichever orientation the viewport has.
      const need = aspect >= 1.6 ? (W + 0.4) / 2 : (L + 0.4) / (2 * aspect);
      const dist = need / Math.tan((cam.fov * Math.PI) / 360);
      cam.position.set(0, dist, 0.0001);
      cam.lookAt(0, 0, 0); // any sideways offset here would turn the table on its end
    } else {
      const fit = Math.max(1, 1.7 / aspect);
      cam.position.set(-1.75 * fit, 1.55 * fit, 0);
      cam.lookAt(0.08, 0, 0);
    }
    cam.updateProjectionMatrix();
  });
  return null;
}

function Pointer({ onPointer }: { onPointer: SceneProps['onPointer'] }) {
  const handle = (kind: 'move' | 'down') => (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    onPointer(e.point.x + L / 2, e.point.z + W / 2, kind);
  };
  return (
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.0005, 0]} onPointerMove={handle('move')} onPointerDown={handle('down')}>
      <planeGeometry args={[L + 1.2, W + 1.2]} />
      <meshBasicMaterial transparent opacity={0} depthWrite={false} />
    </mesh>
  );
}

function hasWebGL() {
  try {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl2');
    gl?.getExtension('WEBGL_lose_context')?.loseContext(); // phones allow few contexts; give this one back
    return !!gl;
  } catch {
    return false;
  }
}

function NoTable({ lost, onRetry }: { lost: boolean; onRetry: () => void }) {
  return (
    <div role="alert" className="grid h-full place-items-center bg-ink p-4 text-center text-sm text-bone-2">
      <div className="max-w-xs">
        <p className="font-semibold text-bone">{lost ? 'The 3D table stopped' : 'This browser cannot draw the 3D table'}</p>
        <p className="mt-1">{lost ? 'The device ran out of graphics memory. Your game is still here.' : 'It needs WebGL 2. Turn on hardware acceleration, or open Kavren in Chrome or Safari.'}</p>
        <p className="mt-3 flex justify-center gap-4"><button type="button" onClick={onRetry} className="font-semibold text-brass">Try again</button><a href="/home" className="underline underline-offset-4">Other games</a></p>
      </div>
    </div>
  );
}

class SceneBoundary extends Component<{ onError: () => void; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch() {
    this.props.onError();
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

/** The table, or a plain explanation with a retry when the device cannot draw it. */
export function PoolScene(p: SceneProps) {
  const [ok, setOk] = useState(hasWebGL);
  const [lost, setLost] = useState(false);
  const [n, setN] = useState(0);
  const fail = useCallback(() => { setLost(true); setOk(false); }, []);
  if (!ok) return <NoTable lost={lost} onRetry={() => { setOk(hasWebGL()); setN((x) => x + 1); }} />;
  return <SceneBoundary key={n} onError={fail}><Scene {...p} onLost={fail} /></SceneBoundary>;
}

function Scene({ onLost, ...p }: SceneProps & { onLost: () => void }) {
  const [phone] = useState(() => window.matchMedia('(pointer: coarse)').matches);
  // The renderer loses its context on purpose when it unmounts; only report losses while the table is shown.
  const off = useRef<(() => void) | null>(null);
  useEffect(() => () => off.current?.(), []);
  return (
    <Canvas
      shadows={!phone}
      dpr={phone ? [1, 1.5] : [1, 2]}
      camera={{ fov: 38, near: 0.05, far: 50 }}
      gl={{ antialias: !phone, powerPreference: phone ? 'default' : 'high-performance' }}
      style={{ touchAction: 'none' }}
      onCreated={({ gl }) => {
        const el = gl.domElement;
        off.current?.();
        el.addEventListener('webglcontextlost', onLost);
        off.current = () => el.removeEventListener('webglcontextlost', onLost);
      }}
    >
      <color attach="background" args={['#0b0d0c']} />
      <hemisphereLight args={['#fff7e6', '#0b0d0c', 0.35]} />
      {[-0.8, 0, 0.8].map((x) => (
        <spotLight
          key={x}
          position={[x, 1.7, 0]}
          angle={0.85}
          penumbra={0.65}
          intensity={9}
          distance={4}
          decay={1.6}
          color="#fff2d6"
          castShadow={x === 0}
          shadow-mapSize={[1024, 1024]}
          shadow-bias={-0.0004}
        />
      ))}
      <Table />
      <Balls balls={p.balls} playback={p.playback} />
      {!p.playback && !p.placing && <GuideLines guide={p.guide} />}
      <Cue balls={p.balls} aim={p.aim} power={p.power} hidden={!!p.playback || p.placing} />
      <Pointer onPointer={p.onPointer} />
      <CameraRig view={p.view} />
    </Canvas>
  );
}
