/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { Flame, RotateCcw, Trash2, ZoomOut } from "lucide-react";
import { useColors } from "./ThemeContext";
import {
  BurnDegree,
  InjuryMark,
  InjuryMarkSize,
  InjuryMarkType,
} from "../types/epcr";
import { Segmented } from "./Primitives";
import texturedModelUrl from "../assets/models/textured.glb?url";
import highresModelUrl from "../assets/models/highres.glb?url";

type ModelMode = "both" | "textured" | "highres";

const TARGET_HEIGHT = 1.8;
const MODEL_CENTER_Y = TARGET_HEIGHT * 0.5;
const DUAL_OFFSET_X = 0.52;
const DIST_BOTH = 3.58;
const DIST_SINGLE = 2.95;
const ZOOM_DISTANCE = 0.88;

const Z_AXIS = new THREE.Vector3(0, 0, 1);
const _vec3 = new THREE.Vector3();
const _localPt = new THREE.Vector3();
const _normalVec = new THREE.Vector3();

const INJURY_META: Record<
  InjuryMarkType,
  { label: string; short: string; color: string; hex: number }
> = {
  burn: { label: "Burn", short: "Burn", color: "#ea580c", hex: 0xf97316 },
  laceration: { label: "Laceration", short: "Lac", color: "#dc2626", hex: 0xdc2626 },
  bruise: { label: "Bruise", short: "Bruise", color: "#7c3aed", hex: 0x8b5cf6 },
  abrasion: { label: "Abrasion", short: "Abr", color: "#e11d48", hex: 0xf43f5e },
  fracture: { label: "Fracture", short: "Fx", color: "#d97706", hex: 0xf59e0b },
  general: { label: "Pin", short: "Pin", color: "#dc2626", hex: 0xdc2626 },
};

const BURN_DEGREE_LABELS: Record<BurnDegree, { short: string; full: string }> = {
  1: { short: "1st°", full: "1st° Superficial" },
  2: { short: "2nd°", full: "2nd° Partial" },
  3: { short: "3rd°", full: "3rd° Full" },
};

const SIZE_RADIUS: Record<InjuryMarkSize, number> = {
  sm: 0.036,
  md: 0.056,
  lg: 0.084,
};

function getMarkKey(m: InjuryMark): string {
  const t = m.type ?? "general";
  if (t === "burn") {
    const d = m.burnDegree ?? 2;
    return `burn-${d}`;
  }
  return t;
}

function getMarkTitle(m: InjuryMark): string {
  const t = m.type ?? "general";
  if (t === "burn") {
    const d = m.burnDegree ?? 2;
    return `${BURN_DEGREE_LABELS[d].full} Burn`;
  }
  return INJURY_META[t].label;
}

function inferBodyRegion(px: number, py: number, pz: number): string {
  const lr = px >= 0 ? "Left" : "Right";
  const fb = pz >= 0 ? "Anterior" : "Posterior";
  if (py >= 1.52) return pz >= 0 ? "Face / Head" : "Occipital / Neck";
  if (py >= 1.38) {
    if (Math.abs(px) > 0.155) return `${lr} Shoulder`;
    return pz >= 0 ? "Upper Chest / Neck" : "Upper Back";
  }
  if (py >= 1.04) {
    if (Math.abs(px) > 0.165) return `${lr} Upper Arm`;
    return pz >= 0 ? "Chest / Anterior Torso" : "Mid / Upper Back";
  }
  if (py >= 0.80) {
    if (Math.abs(px) > 0.175) return `${lr} Forearm / Hand`;
    return pz >= 0 ? "Abdomen / Pelvis" : "Lower Back";
  }
  if (py >= 0.44) {
    return `${lr} ${fb} Thigh`;
  }
  if (py >= 0.12) {
    return `${lr} ${fb} Lower Leg`;
  }
  return `${lr} Foot / Ankle`;
}

function detectSoftwareWebGL(): boolean {
  try {
    const canvas = document.createElement("canvas");
    const gl = canvas.getContext("webgl2") || canvas.getContext("webgl");
    if (!gl) return true;
    const ext = gl.getExtension("WEBGL_debug_renderer_info");
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || "");
    gl.getExtension("WEBGL_lose_context")?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext("2d")!;
  const grad = ctx.createRadialGradient(128, 128, 10, 128, 128, 124);
  grad.addColorStop(0, "rgba(11, 15, 12, 0.42)");
  grad.addColorStop(0.55, "rgba(11, 15, 12, 0.16)");
  grad.addColorStop(1, "rgba(11, 15, 12, 0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createInjuryPatchTextures(): Record<string, THREE.CanvasTexture> {
  const make = (draw: (ctx: CanvasRenderingContext2D) => void) => {
    const c = document.createElement("canvas");
    c.width = 256;
    c.height = 256;
    const ctx = c.getContext("2d")!;
    draw(ctx);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  };

  const drawRadial = (
    ctx: CanvasRenderingContext2D,
    stops: [number, string][]
  ) => {
    const g = ctx.createRadialGradient(128, 128, 8, 128, 128, 118);
    for (const [offset, color] of stops) g.addColorStop(offset, color);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 256);
  };

  return {
    "burn-1": make((ctx) => {
      drawRadial(ctx, [
        [0, "rgba(239, 68, 68, 0.78)"],
        [0.45, "rgba(248, 113, 113, 0.62)"],
        [0.78, "rgba(252, 165, 165, 0.28)"],
        [1, "rgba(252, 165, 165, 0)"],
      ]);
    }),
    "burn-2": make((ctx) => {
      drawRadial(ctx, [
        [0, "rgba(185, 28, 28, 0.88)"],
        [0.42, "rgba(234, 88, 12, 0.78)"],
        [0.74, "rgba(251, 146, 60, 0.48)"],
        [1, "rgba(253, 186, 116, 0)"],
      ]);
      // Subtle translucent blister highlights
      const blisters = [
        [106, 112, 22],
        [148, 102, 16],
        [136, 148, 24],
        [98, 146, 13],
        [162, 134, 12],
      ];
      for (const [bx, by, br] of blisters) {
        const bg = ctx.createRadialGradient(bx - br * 0.25, by - br * 0.25, 1, bx, by, br);
        bg.addColorStop(0, "rgba(254, 243, 199, 0.88)");
        bg.addColorStop(0.55, "rgba(251, 191, 36, 0.45)");
        bg.addColorStop(1, "rgba(234, 88, 12, 0)");
        ctx.fillStyle = bg;
        ctx.beginPath();
        ctx.arc(bx, by, br, 0, Math.PI * 2);
        ctx.fill();
      }
    }),
    "burn-3": make((ctx) => {
      drawRadial(ctx, [
        [0, "rgba(24, 20, 18, 0.94)"],
        [0.36, "rgba(69, 26, 3, 0.88)"],
        [0.62, "rgba(185, 28, 28, 0.78)"],
        [0.82, "rgba(245, 158, 11, 0.42)"],
        [1, "rgba(245, 158, 11, 0)"],
      ]);
    }),
    laceration: make((ctx) => {
      drawRadial(ctx, [
        [0, "rgba(220, 38, 38, 0.45)"],
        [0.65, "rgba(239, 68, 68, 0.24)"],
        [1, "rgba(239, 68, 68, 0)"],
      ]);
      ctx.save();
      ctx.translate(128, 128);
      ctx.rotate(-0.45);
      ctx.strokeStyle = "rgba(127, 29, 29, 0.96)";
      ctx.lineWidth = 14;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(-64, -6);
      ctx.quadraticCurveTo(0, 10, 64, -4);
      ctx.stroke();
      ctx.strokeStyle = "rgba(239, 68, 68, 0.85)";
      ctx.lineWidth = 5;
      ctx.stroke();
      ctx.restore();
    }),
    bruise: make((ctx) => {
      drawRadial(ctx, [
        [0, "rgba(91, 33, 182, 0.82)"],
        [0.48, "rgba(67, 56, 202, 0.58)"],
        [0.82, "rgba(139, 92, 246, 0.25)"],
        [1, "rgba(139, 92, 246, 0)"],
      ]);
    }),
    abrasion: make((ctx) => {
      drawRadial(ctx, [
        [0, "rgba(225, 29, 72, 0.74)"],
        [0.58, "rgba(244, 63, 94, 0.45)"],
        [1, "rgba(251, 113, 133, 0)"],
      ]);
      ctx.fillStyle = "rgba(159, 18, 57, 0.55)";
      for (let i = 0; i < 28; i++) {
        const ang = (i * 2.399) % (Math.PI * 2);
        const rad = 14 + ((i * 19) % 70);
        ctx.beginPath();
        ctx.arc(128 + Math.cos(ang) * rad, 128 + Math.sin(ang) * rad, 2.5 + (i % 4), 0, Math.PI * 2);
        ctx.fill();
      }
    }),
    fracture: make((ctx) => {
      drawRadial(ctx, [
        [0, "rgba(245, 158, 11, 0.72)"],
        [0.52, "rgba(217, 119, 6, 0.42)"],
        [1, "rgba(245, 158, 11, 0)"],
      ]);
      ctx.strokeStyle = "rgba(254, 243, 199, 0.92)";
      ctx.lineWidth = 8;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(92, 92);
      ctx.lineTo(164, 164);
      ctx.moveTo(164, 92);
      ctx.lineTo(92, 164);
      ctx.stroke();
    }),
    general: make((ctx) => {
      drawRadial(ctx, [
        [0, "rgba(220, 38, 38, 0.82)"],
        [0.5, "rgba(239, 68, 68, 0.42)"],
        [1, "rgba(239, 68, 68, 0)"],
      ]);
    }),
  };
}

function normalizeModel(root: THREE.Object3D): THREE.Group {
  const wrapper = new THREE.Group();
  wrapper.add(root);
  wrapper.updateMatrixWorld(true);

  const box = new THREE.Box3().setFromObject(wrapper);
  const size = box.getSize(new THREE.Vector3());
  const maxDim = Math.max(size.x, size.y, size.z, 0.001);
  const scale = TARGET_HEIGHT / size.y || TARGET_HEIGHT / maxDim;
  root.scale.multiplyScalar(scale);

  wrapper.updateMatrixWorld(true);
  const scaledBox = new THREE.Box3().setFromObject(wrapper);
  const center = scaledBox.getCenter(new THREE.Vector3());

  root.position.x -= center.x;
  root.position.z -= center.z;
  root.position.y -= scaledBox.min.y;
  wrapper.updateMatrixWorld(true);
  return wrapper;
}

function disposeObject3D(obj: THREE.Object3D) {
  obj.traverse((child) => {
    if ((child as THREE.Mesh).isMesh) {
      const mesh = child as THREE.Mesh;
      mesh.geometry?.dispose();
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const m of mats) {
        if (!m) continue;
        const std = m as THREE.MeshStandardMaterial;
        std.map?.dispose();
        std.normalMap?.dispose();
        std.roughnessMap?.dispose();
        std.metalnessMap?.dispose();
        std.aoMap?.dispose();
        m.dispose();
      }
    }
  });
}

function markToNormalizedLocal(m: InjuryMark): THREE.Vector3 {
  if (
    typeof m.px === "number" &&
    typeof m.py === "number" &&
    typeof m.pz === "number"
  ) {
    return new THREE.Vector3(m.px, m.py, m.pz);
  }
  const lx = ((m.x - 50) / 50) * 0.36;
  const ly = (1 - m.y / 100) * TARGET_HEIGHT;
  const lz = m.side === "front" ? 0.14 : -0.14;
  return new THREE.Vector3(lx, ly, lz);
}

function getMarkNormal(m: InjuryMark, local: THREE.Vector3): THREE.Vector3 {
  if (
    typeof m.nx === "number" &&
    typeof m.ny === "number" &&
    typeof m.nz === "number"
  ) {
    const v = new THREE.Vector3(m.nx, m.ny, m.nz);
    if (v.lengthSq() > 0.0001) return v.normalize();
  }
  const fallback = new THREE.Vector3(
    local.x * 0.45,
    0.1,
    m.side === "front" ? 1 : -1
  );
  return fallback.normalize();
}

export function BodyDiagram3D({
  marks,
  setMarks,
  fixedSide,
  activeType: controlledType,
  onSelectType,
}: {
  marks: InjuryMark[];
  setMarks?: (m: InjuryMark[]) => void;
  fixedSide?: "front" | "back";
  activeType?: InjuryMarkType;
  onSelectType?: (type: InjuryMarkType) => void;
}) {
  const { C, isDark } = useColors();
  const [side, setSide] = useState<"front" | "back">(fixedSide ?? "front");
  const [modelMode, setModelMode] = useState<ModelMode>(fixedSide ? "textured" : "both");
  const [internalType, setInternalType] = useState<InjuryMarkType>("burn");
  const activeType = controlledType ?? internalType;
  const setActiveType = (t: InjuryMarkType) => {
    if (controlledType === undefined) setInternalType(t);
    onSelectType?.(t);
  };
  const [burnDegree, setBurnDegree] = useState<BurnDegree>(2);
  const [markSize, setMarkSize] = useState<InjuryMarkSize>("md");
  const [selectedMarkId, setSelectedMarkId] = useState<number | null>(null);
  const [isZoomed, setIsZoomed] = useState(false);

  const [loadState, setLoadState] = useState<{
    textured: boolean;
    highres: boolean;
    texturedError: string;
    highresError: string;
  }>({ textured: false, highres: false, texturedError: "", highresError: "" });

  const editable = !!setMarks && !fixedSide;
  const mountRef = useRef<HTMLDivElement | null>(null);

  const marksRef = useRef(marks);
  marksRef.current = marks;

  const setMarksRef = useRef(setMarks);
  setMarksRef.current = setMarks;

  const onSelectTypeRef = useRef(onSelectType);
  onSelectTypeRef.current = onSelectType;

  const editableRef = useRef(editable);
  editableRef.current = editable;

  const modelModeRef = useRef<ModelMode>(modelMode);
  modelModeRef.current = modelMode;

  const activeTypeRef = useRef<InjuryMarkType>(activeType);
  activeTypeRef.current = activeType;

  const burnDegreeRef = useRef<BurnDegree>(burnDegree);
  burnDegreeRef.current = burnDegree;

  const markSizeRef = useRef<InjuryMarkSize>(markSize);
  markSizeRef.current = markSize;

  const selectedMarkIdRef = useRef<number | null>(selectedMarkId);
  selectedMarkIdRef.current = selectedMarkId;

  const isDarkRef = useRef(isDark);
  isDarkRef.current = isDark;

  const syncSceneRef = useRef<(() => void) | null>(null);
  const snapCameraRef = useRef<((targetSide: "front" | "back", mode: ModelMode) => void) | null>(null);
  const zoomToMarkRef = useRef<((mark: InjuryMark, kind?: "textured" | "highres") => void) | null>(null);
  const leftLabelRef = useRef<HTMLSpanElement | null>(null);
  const rightLabelRef = useRef<HTMLSpanElement | null>(null);

  const width = fixedSide ? 185 : 360;
  const height = fixedSide ? 300 : 410;

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    let disposed = false;
    const isSoftwareGl = detectSoftwareWebGL();

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      alpha: true,
      preserveDrawingBuffer: isSoftwareGl,
      powerPreference: "high-performance",
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.setSize(container.clientWidth || width, container.clientHeight || height);
    renderer.domElement.style.display = "block";
    renderer.domElement.style.width = "100%";
    renderer.domElement.style.height = "100%";
    renderer.domElement.style.touchAction = "none";
    container.innerHTML = "";
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    pmrem.dispose();

    const camera = new THREE.PerspectiveCamera(
      38,
      (container.clientWidth || width) / (container.clientHeight || height),
      0.1,
      50
    );
    const initialDist = modelModeRef.current === "both" ? DIST_BOTH : DIST_SINGLE;
    const initialZ = (fixedSide ?? "front") === "front" ? initialDist : -initialDist;
    camera.position.set(0, MODEL_CENTER_Y + 0.03, initialZ);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(0, MODEL_CENTER_Y, 0);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.08;
    controls.enablePan = false;
    controls.minDistance = 0.45;
    controls.maxDistance = 6.0;
    controls.minPolarAngle = 0.15;
    controls.maxPolarAngle = Math.PI - 0.12;
    controls.update();

    const hemi = new THREE.HemisphereLight(0xe0f2fe, 0x334155, 0.78);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfff7ed, 1.85);
    keyLight.position.set(2.4, 3.6, 3.2);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 0.5;
    keyLight.shadow.camera.far = 12;
    keyLight.shadow.camera.left = -2;
    keyLight.shadow.camera.right = 2;
    keyLight.shadow.camera.top = 2.5;
    keyLight.shadow.camera.bottom = -0.5;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight(0xdbeafe, 0.7);
    fillLight.position.set(-2.6, 1.8, 2.0);
    scene.add(fillLight);

    const rimLight = new THREE.DirectionalLight(0xc7d2fe, 0.85);
    rimLight.position.set(0, 2.6, -3.2);
    scene.add(rimLight);

    const shadowTex = createContactShadowTexture();
    const shadowMat = new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.55,
    });
    const shadowGeo = new THREE.PlaneGeometry(1.15, 1.15);
    const texturedShadow = new THREE.Mesh(shadowGeo, shadowMat);
    texturedShadow.rotation.x = -Math.PI / 2;
    texturedShadow.position.y = 0.002;
    const highresShadow = new THREE.Mesh(shadowGeo, shadowMat);
    highresShadow.rotation.x = -Math.PI / 2;
    highresShadow.position.y = 0.002;
    scene.add(texturedShadow, highresShadow);

    const modelsGroup = new THREE.Group();
    scene.add(modelsGroup);

    const markersGroup = new THREE.Group();
    scene.add(markersGroup);

    // Shared injury patch & highlight ring assets
    const injuryTextures = createInjuryPatchTextures();
    const patchGeo = new THREE.PlaneGeometry(2, 2);
    const ringGeo = new THREE.RingGeometry(0.95, 1.14, 36);
    const focusHaloGeo = new THREE.RingGeometry(1.18, 1.38, 40);
    const centerDotGeo = new THREE.SphereGeometry(0.011, 12, 12);

    const patchMats: Record<string, THREE.MeshBasicMaterial> = {};
    for (const [key, tex] of Object.entries(injuryTextures)) {
      patchMats[key] = new THREE.MeshBasicMaterial({
        map: tex,
        transparent: true,
        opacity: 0.92,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        side: THREE.DoubleSide,
      });
    }

    const ringMats: Record<InjuryMarkType, THREE.MeshBasicMaterial> = {
      burn: new THREE.MeshBasicMaterial({
        color: 0xf97316,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.92,
        depthWrite: false,
      }),
      laceration: new THREE.MeshBasicMaterial({
        color: 0xef4444,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.92,
        depthWrite: false,
      }),
      bruise: new THREE.MeshBasicMaterial({
        color: 0xa78bfa,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.92,
        depthWrite: false,
      }),
      abrasion: new THREE.MeshBasicMaterial({
        color: 0xf43f5e,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.92,
        depthWrite: false,
      }),
      fracture: new THREE.MeshBasicMaterial({
        color: 0xfbbf24,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.92,
        depthWrite: false,
      }),
      general: new THREE.MeshBasicMaterial({
        color: 0xffffff,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.92,
        depthWrite: false,
      }),
    };

    // Dimmer counterparts so overlapping marks stay readable when many are placed
    const mutedRingMats = Object.fromEntries(
      Object.entries(ringMats).map(([key, mat]) => [
        key,
        new THREE.MeshBasicMaterial({
          color: mat.color,
          side: THREE.DoubleSide,
          transparent: true,
          opacity: 0.25,
          depthWrite: false,
        }),
      ])
    ) as Record<InjuryMarkType, THREE.MeshBasicMaterial>;

    const focusHaloMat = new THREE.MeshBasicMaterial({
      color: 0xfef08a,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
    });

    const dotMats: Record<InjuryMarkType, THREE.MeshStandardMaterial> = {
      burn: new THREE.MeshStandardMaterial({
        color: 0xf97316,
        emissive: 0xc2410c,
        emissiveIntensity: 0.65,
        roughness: 0.25,
      }),
      laceration: new THREE.MeshStandardMaterial({
        color: 0xdc2626,
        emissive: 0x991b1b,
        emissiveIntensity: 0.6,
        roughness: 0.25,
      }),
      bruise: new THREE.MeshStandardMaterial({
        color: 0x8b5cf6,
        emissive: 0x5b21b6,
        emissiveIntensity: 0.55,
        roughness: 0.25,
      }),
      abrasion: new THREE.MeshStandardMaterial({
        color: 0xf43f5e,
        emissive: 0xbe123c,
        emissiveIntensity: 0.55,
        roughness: 0.25,
      }),
      fracture: new THREE.MeshStandardMaterial({
        color: 0xf59e0b,
        emissive: 0xb45309,
        emissiveIntensity: 0.6,
        roughness: 0.25,
      }),
      general: new THREE.MeshStandardMaterial({
        color: 0xdc2626,
        emissive: 0x991b1b,
        emissiveIntensity: 0.55,
        roughness: 0.25,
      }),
    };

    let texturedWrapper: THREE.Group | null = null;
    let highresWrapper: THREE.Group | null = null;
    let highresMaterial: THREE.MeshStandardMaterial | null = null;

    let frameId = 0;
    let renderBusy = false;
    let renderDirty = false;
    let transitionActive = false;
    let lastTime = performance.now();
    const targetCamPos = new THREE.Vector3().copy(camera.position);
    const targetLookAt = new THREE.Vector3(0, MODEL_CENTER_Y, 0);

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (typeof gl.fenceSync !== "function") {
        frameId = window.setTimeout(cb, 80);
        return;
      }
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) return;
        const state = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    function requestRender() {
      if (disposed) return;
      if (renderBusy) {
        renderDirty = true;
        return;
      }
      renderBusy = true;
      frameId = requestAnimationFrame((now) => {
        if (disposed) return;
        renderDirty = false;
        const dt = Math.min((now - lastTime) / 1000, 0.1);
        lastTime = now;

        if (transitionActive) {
          if (isSoftwareGl) {
            camera.position.copy(targetCamPos);
            controls.target.copy(targetLookAt);
            transitionActive = false;
          } else {
            const lambda = 9.5;
            camera.position.x = THREE.MathUtils.damp(camera.position.x, targetCamPos.x, lambda, dt);
            camera.position.y = THREE.MathUtils.damp(camera.position.y, targetCamPos.y, lambda, dt);
            camera.position.z = THREE.MathUtils.damp(camera.position.z, targetCamPos.z, lambda, dt);

            controls.target.x = THREE.MathUtils.damp(controls.target.x, targetLookAt.x, lambda, dt);
            controls.target.y = THREE.MathUtils.damp(controls.target.y, targetLookAt.y, lambda, dt);
            controls.target.z = THREE.MathUtils.damp(controls.target.z, targetLookAt.z, lambda, dt);

            if (
              camera.position.distanceTo(targetCamPos) < 0.012 &&
              controls.target.distanceTo(targetLookAt) < 0.012
            ) {
              camera.position.copy(targetCamPos);
              controls.target.copy(targetLookAt);
              transitionActive = false;
            }
          }
        }

        controls.update();
        if (leftLabelRef.current && rightLabelRef.current) {
          const facingFront = camera.position.z >= 0;
          leftLabelRef.current.textContent = facingFront ? "Textured" : "Plain";
          rightLabelRef.current.textContent = facingFront ? "Plain" : "Textured";
        }
        renderer.render(scene, camera);

        const done = () => {
          renderBusy = false;
          if (renderDirty || transitionActive) requestRender();
        };
        if (isSoftwareGl) afterDraw(done);
        else done();
      });
    }

    function rebuildMarkers() {
      while (markersGroup.children.length > 0) {
        markersGroup.remove(markersGroup.children[0]);
      }

      const mode = modelModeRef.current;
      const offsets: number[] =
        mode === "both" ? [-DUAL_OFFSET_X, DUAL_OFFSET_X] : [0];
      const focusId = selectedMarkIdRef.current;

      for (const m of marksRef.current) {
        const local = markToNormalizedLocal(m);
        const normal = getMarkNormal(m, local);
        const typeKey: InjuryMarkType = m.type ?? "general";
        const texKey = getMarkKey(m);
        const baseRadius =
          typeKey === "general" && !m.size
            ? 0.042
            : SIZE_RADIUS[m.size ?? "md"];
        const isFocused = focusId === m.id;
        const quat = new THREE.Quaternion().setFromUnitVectors(Z_AXIS, normal);

        for (const ox of offsets) {
          const modelKind =
            mode === "both"
              ? ox < 0
                ? "textured"
                : "highres"
              : mode === "textured"
              ? "textured"
              : "highres";

          const baseX = local.x + ox;

          // Surface-hugging highlighted burn/injury decal
          const patch = new THREE.Mesh(
            patchGeo,
            patchMats[texKey] ?? patchMats.general
          );
          patch.position
            .set(baseX, local.y, local.z)
            .addScaledVector(normal, 0.011);
          patch.quaternion.copy(quat);
          patch.scale.setScalar(baseRadius);
          patch.userData.markId = m.id;
          patch.userData.modelKind = modelKind;

          // Perimeter border ring (dimmed when unfocused to reduce clutter)
          const ringMaterial = isFocused
            ? ringMats[typeKey] ?? ringMats.general
            : mutedRingMats[typeKey] ?? mutedRingMats.general;
          const ring = new THREE.Mesh(ringGeo, ringMaterial);
          ring.position
            .set(baseX, local.y, local.z)
            .addScaledVector(normal, 0.014);
          ring.quaternion.copy(quat);
          ring.scale.setScalar(baseRadius);
          ring.userData.markId = m.id;
          ring.userData.modelKind = modelKind;

          // Precision center dot
          const dot = new THREE.Mesh(
            centerDotGeo,
            dotMats[typeKey] ?? dotMats.general
          );
          dot.position
            .set(baseX, local.y, local.z)
            .addScaledVector(normal, 0.015);
          dot.userData.markId = m.id;
          dot.userData.modelKind = modelKind;

          markersGroup.add(patch, ring, dot);

          if (isFocused) {
            const halo = new THREE.Mesh(focusHaloGeo, focusHaloMat);
            halo.position
              .set(baseX, local.y, local.z)
              .addScaledVector(normal, 0.016);
            halo.quaternion.copy(quat);
            halo.scale.setScalar(baseRadius * 1.06);
            halo.userData.markId = m.id;
            halo.userData.modelKind = modelKind;
            markersGroup.add(halo);
          }
        }
      }
    }

    function syncSceneState() {
      const mode = modelModeRef.current;
      const dark = isDarkRef.current;

      if (highresMaterial) {
        highresMaterial.color.setHex(dark ? 0x9eb0c6 : 0xaab6a2);
      }

      if (texturedWrapper) {
        texturedWrapper.visible = mode === "both" || mode === "textured";
        texturedWrapper.position.x = mode === "both" ? -DUAL_OFFSET_X : 0;
        texturedWrapper.updateMatrixWorld(true);
        texturedShadow.visible = texturedWrapper.visible;
        texturedShadow.position.x = texturedWrapper.position.x;
      } else {
        texturedShadow.visible = false;
      }

      if (highresWrapper) {
        highresWrapper.visible = mode === "both" || mode === "highres";
        highresWrapper.position.x = mode === "both" ? DUAL_OFFSET_X : 0;
        highresWrapper.updateMatrixWorld(true);
        highresShadow.visible = highresWrapper.visible;
        highresShadow.position.x = highresWrapper.position.x;
      } else {
        highresShadow.visible = false;
      }

      rebuildMarkers();
      requestRender();
    }

    function snapCamera(targetSide: "front" | "back", mode: ModelMode) {
      const dist = mode === "both" ? DIST_BOTH : DIST_SINGLE;
      targetLookAt.set(0, MODEL_CENTER_Y, 0);
      targetCamPos.set(0, MODEL_CENTER_Y + 0.03, targetSide === "front" ? dist : -dist);
      transitionActive = true;
      lastTime = performance.now();
      requestRender();
    }

    function zoomToMark(mark: InjuryMark, preferredKind?: "textured" | "highres") {
      const local = markToNormalizedLocal(mark);
      const normal = getMarkNormal(mark, local);
      const mode = modelModeRef.current;
      const offsetX =
        mode === "both"
          ? preferredKind === "highres"
            ? DUAL_OFFSET_X
            : -DUAL_OFFSET_X
          : 0;

      const worldPt = new THREE.Vector3(local.x + offsetX, local.y, local.z);
      const viewDir = normal
        .clone()
        .multiplyScalar(0.84)
        .add(new THREE.Vector3(0, 0.14, normal.z >= 0 ? 0.32 : -0.32))
        .normalize();

      targetLookAt.copy(worldPt);
      targetCamPos.copy(worldPt).addScaledVector(viewDir, ZOOM_DISTANCE);
      targetCamPos.y = Math.max(0.18, targetCamPos.y);
      transitionActive = true;
      lastTime = performance.now();
      requestRender();
    }

    syncSceneRef.current = syncSceneState;
    snapCameraRef.current = snapCamera;
    zoomToMarkRef.current = zoomToMark;

    controls.addEventListener("start", () => {
      transitionActive = false;
    });
    controls.addEventListener("change", requestRender);

    const loader = new GLTFLoader();
    const maxAniso = renderer.capabilities.getMaxAnisotropy();

    loader.load(
      texturedModelUrl,
      (gltf) => {
        if (disposed) {
          disposeObject3D(gltf.scene);
          return;
        }
        gltf.scene.traverse((child) => {
          if ((child as THREE.Mesh).isMesh) {
            const mesh = child as THREE.Mesh;
            mesh.castShadow = true;
            mesh.receiveShadow = true;
            mesh.userData.modelKind = "textured";
            const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
            for (const mat of mats) {
              const std = mat as THREE.MeshStandardMaterial;
              if (std?.map) {
                std.map.colorSpace = THREE.SRGBColorSpace;
                std.map.anisotropy = maxAniso;
                std.map.needsUpdate = true;
              }
              if (std) {
                std.roughness = Math.max(std.roughness ?? 0.65, 0.55);
                std.envMapIntensity = 0.7;
              }
            }
          }
        });
        texturedWrapper = normalizeModel(gltf.scene);
        modelsGroup.add(texturedWrapper);
        setLoadState((s) => ({ ...s, textured: true }));
        syncSceneState();
      },
      undefined,
      (err) => {
        console.error("Failed to load textured model:", err);
        if (!disposed) {
          setLoadState((s) => ({ ...s, texturedError: "Textured model unavailable." }));
          setModelMode((m) => (m === "highres" ? m : "highres"));
        }
      }
    );

    loader.load(
      highresModelUrl,
      (gltf) => {
        if (disposed) {
          disposeObject3D(gltf.scene);
          return;
        }
        highresMaterial = new THREE.MeshStandardMaterial({
          color: isDarkRef.current ? 0x9eb0c6 : 0xaab6a2,
          roughness: 0.46,
          metalness: 0.07,
          envMapIntensity: 0.8,
        });
        gltf.scene.traverse((child) => {
          if ((child as THREE.Mesh).isMesh) {
            const mesh = child as THREE.Mesh;
            if (!mesh.geometry.attributes.normal) {
              mesh.geometry.computeVertexNormals();
            }
            mesh.material = highresMaterial!;
            mesh.castShadow = true;
            mesh.receiveShadow = true;
            mesh.userData.modelKind = "highres";
          }
        });
        highresWrapper = normalizeModel(gltf.scene);
        modelsGroup.add(highresWrapper);
        setLoadState((s) => ({ ...s, highres: true }));
        syncSceneState();
      },
      undefined,
      (err) => {
        console.error("Failed to load high-resolution model:", err);
        if (!disposed) {
          setLoadState((s) => ({ ...s, highresError: "Plain model unavailable." }));
          setModelMode("textured");
        }
      }
    );

    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let downX = 0;
    let downY = 0;

    const onPointerDown = (e: PointerEvent) => {
      downX = e.clientX;
      downY = e.clientY;
    };

    const onPointerUp = (e: PointerEvent) => {
      if (!editableRef.current || !setMarksRef.current) return;
      const distMoved = Math.hypot(e.clientX - downX, e.clientY - downY);
      if (distMoved > 5) return;

      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      camera.updateMatrixWorld(true);
      modelsGroup.updateMatrixWorld(true);
      markersGroup.updateMatrixWorld(true);
      raycaster.setFromCamera(pointer, camera);

      // 1. Click an existing mark -> highlight & zoom onto it
      const markerHits = raycaster.intersectObjects(markersGroup.children, false);
      if (markerHits.length > 0) {
        const hitObj = markerHits[0].object;
        const hitId = hitObj.userData.markId as number | undefined;
        const hitKind = hitObj.userData.modelKind as "textured" | "highres" | undefined;
        if (hitId !== undefined) {
          const existing = marksRef.current.find((x) => x.id === hitId);
          if (existing) {
            setSelectedMarkId(existing.id);
            setIsZoomed(true);
            setSide(existing.side);
            zoomToMark(existing, hitKind);
          }
          return;
        }
      }

      // 2. Click body surface -> place highlighted mark & zoom in
      const targets: THREE.Object3D[] = [];
      if (texturedWrapper?.visible) targets.push(texturedWrapper);
      if (highresWrapper?.visible) targets.push(highresWrapper);
      const bodyHits = raycaster.intersectObjects(targets, true);
      if (bodyHits.length === 0) return;

      const hit = bodyHits[0];
      const modelKind = hit.object.userData.modelKind as "textured" | "highres" | undefined;
      const offsetX =
        modelModeRef.current === "both"
          ? modelKind === "textured"
            ? -DUAL_OFFSET_X
            : DUAL_OFFSET_X
          : 0;

      _localPt.copy(hit.point);
      _localPt.x -= offsetX;

      if (hit.face) {
        _normalVec
          .copy(hit.face.normal)
          .transformDirection(hit.object.matrixWorld)
          .normalize();
      } else {
        _normalVec.set(_localPt.x * 0.4, 0.1, _localPt.z >= 0 ? 1 : -1).normalize();
      }
      _localPt.addScaledVector(_normalVec, 0.005);

      const hitSide: "front" | "back" = _normalVec.z >= 0 ? "front" : "back";
      const pctX = THREE.MathUtils.clamp((_localPt.x / 0.5 + 1) * 50, 5, 95);
      const pctY = THREE.MathUtils.clamp((1 - _localPt.y / TARGET_HEIGHT) * 100, 3, 97);

      const newMark: InjuryMark = {
        id: Date.now(),
        side: hitSide,
        x: pctX,
        y: pctY,
        px: Number(_localPt.x.toFixed(4)),
        py: Number(_localPt.y.toFixed(4)),
        pz: Number(_localPt.z.toFixed(4)),
        nx: Number(_normalVec.x.toFixed(4)),
        ny: Number(_normalVec.y.toFixed(4)),
        nz: Number(_normalVec.z.toFixed(4)),
        type: activeTypeRef.current,
        burnDegree: activeTypeRef.current === "burn" ? burnDegreeRef.current : undefined,
        size: markSizeRef.current,
        region: inferBodyRegion(_localPt.x, _localPt.y, _localPt.z),
      };

      setMarksRef.current([...marksRef.current, newMark]);
      onSelectTypeRef.current?.(activeTypeRef.current);
      setSelectedMarkId(newMark.id);
      setIsZoomed(true);
      setSide(hitSide);
      zoomToMark(newMark, modelKind);
    };

    renderer.domElement.addEventListener("pointerdown", onPointerDown);
    renderer.domElement.addEventListener("pointerup", onPointerUp);

    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.max(120, Math.round(entry.contentRect.width));
        const h = Math.max(180, Math.round(entry.contentRect.height));
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
        requestRender();
      }
    });
    ro.observe(container);

    requestRender();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      ro.disconnect();
      renderer.domElement.removeEventListener("pointerdown", onPointerDown);
      renderer.domElement.removeEventListener("pointerup", onPointerUp);
      controls.dispose();
      if (texturedWrapper) disposeObject3D(texturedWrapper);
      if (highresWrapper) disposeObject3D(highresWrapper);
      patchGeo.dispose();
      ringGeo.dispose();
      focusHaloGeo.dispose();
      centerDotGeo.dispose();
      Object.values(injuryTextures).forEach((t) => t.dispose());
      Object.values(patchMats).forEach((m) => m.dispose());
      Object.values(ringMats).forEach((m) => m.dispose());
      Object.values(mutedRingMats).forEach((m) => m.dispose());
      Object.values(dotMats).forEach((m) => m.dispose());
      focusHaloMat.dispose();
      shadowGeo.dispose();
      shadowMat.dispose();
      shadowTex.dispose();
      envTex.dispose();
      renderer.dispose();
    };
  }, []);

  useEffect(() => {
    syncSceneRef.current?.();
  }, [marks, modelMode, isDark, selectedMarkId]);

  useEffect(() => {
    if (fixedSide) setSide(fixedSide);
  }, [fixedSide]);

  const selectedMark = marks.find((m) => m.id === selectedMarkId) ?? null;

  const handleResetView = (nextSide: "front" | "back" = side, nextMode: ModelMode = modelMode) => {
    setIsZoomed(false);
    setSelectedMarkId(null);
    snapCameraRef.current?.(nextSide, nextMode);
  };

  const handleSideChange = (nextSide: "front" | "back") => {
    setSide(nextSide);
    handleResetView(nextSide, modelMode);
  };

  const handleModelChange = (label: string) => {
    const next: ModelMode =
      label === "Textured" ? "textured" : label === "Plain" ? "highres" : "both";
    setModelMode(next);
    handleResetView(side, next);
  };

  const handleSelectMarkChip = (m: InjuryMark) => {
    setSelectedMarkId(m.id);
    setIsZoomed(true);
    setSide(m.side);
    zoomToMarkRef.current?.(m, modelMode === "highres" ? "highres" : "textured");
  };

  const handleRemoveMark = (id: number) => {
    if (!setMarks) return;
    setMarks(marks.filter((x) => x.id !== id));
    if (selectedMarkId === id) {
      handleResetView(side, modelMode);
    }
  };

  const handleUpdateSelectedBurnDegree = (deg: BurnDegree) => {
    if (!setMarks || !selectedMark) return;
    setBurnDegree(deg);
    setMarks(
      marks.map((x) =>
        x.id === selectedMark.id ? { ...x, type: "burn", burnDegree: deg } : x
      )
    );
  };

  const handleUpdateSelectedSize = (sz: InjuryMarkSize) => {
    if (!setMarks || !selectedMark) return;
    setMarkSize(sz);
    setMarks(marks.map((x) => (x.id === selectedMark.id ? { ...x, size: sz } : x)));
  };

  const modelsLoaded = loadState.textured && loadState.highres;
  const modelsFailed = !!loadState.texturedError && !!loadState.highresError;
  const availableModelOptions = ["Both", "Textured", "Plain"].filter((o) => {
    if (o === "Both") return !loadState.texturedError && !loadState.highresError;
    if (o === "Textured") return !loadState.texturedError;
    return !loadState.highresError;
  });
  const modelOptions = availableModelOptions.length > 0 ? availableModelOptions : ["Textured"];

  return (
    <div
      className="flex flex-col items-center w-full min-w-0 max-w-full"
      style={{ width: fixedSide ? 185 : 360, maxWidth: "100%" }}
      data-testid="body-diagram-3d"
      data-models-loaded={modelsLoaded ? "true" : "false"}
      data-model-mode={modelMode}
    >
      {!fixedSide && (
        <div className="w-full space-y-2.5 mb-3">
          <div className="flex flex-wrap items-center justify-center gap-2">
            <Segmented
              options={["Front", "Back"]}
              value={side === "front" ? "Front" : "Back"}
              onChange={(v) => handleSideChange(v === "Front" ? "front" : "back")}
            />
            <Segmented
              options={modelOptions}
              value={
                modelMode === "both"
                  ? "Both"
                  : modelMode === "textured"
                  ? "Textured"
                  : "Plain"
              }
              onChange={handleModelChange}
            />
          </div>

          {editable && (
            <div
              className="rounded-xl border p-2.5 space-y-2"
              style={{ borderColor: C.line, background: C.fieldBg }}
            >
              <div className="flex flex-wrap items-center gap-1.5">
                {(Object.keys(INJURY_META) as InjuryMarkType[]).map((t) => {
                  const meta = INJURY_META[t];
                  const active = activeType === t;
                  const chipFg = isDark && t === "bruise" ? "#a78bfa" : meta.color;
                  return (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setActiveType(t)}
                      className="eq-display eq-focus inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold border transition-all cursor-pointer"
                      style={{
                        borderColor: active ? chipFg : C.line,
                        background: active ? `${chipFg}20` : "transparent",
                        color: active ? chipFg : C.textSoft,
                      }}
                    >
                      <span
                        className="h-2 w-2 rounded-full shrink-0"
                        style={{ background: meta.color }}
                      />
                      {meta.label}
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t" style={{ borderColor: C.line }}>
                {activeType === "burn" ? (
                  <div className="flex items-center gap-1">
                    <Flame size={12} color={INJURY_META.burn.color} />
                    {([1, 2, 3] as BurnDegree[]).map((deg) => {
                      const active = burnDegree === deg;
                      return (
                        <button
                          key={deg}
                          type="button"
                          onClick={() => setBurnDegree(deg)}
                          className="eq-data eq-focus rounded-md px-1.5 py-0.5 text-[10.5px] font-bold border cursor-pointer"
                          style={{
                            borderColor: active ? INJURY_META.burn.color : C.line,
                            background: active ? INJURY_META.burn.color : "transparent",
                            color: active ? "#fff" : C.textSoft,
                          }}
                        >
                          {BURN_DEGREE_LABELS[deg].short}
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <span className="eq-display text-[10.5px]" style={{ color: C.textFaint }}>
                    Tap body to zoom &amp; highlight
                  </span>
                )}

                <div className="flex items-center gap-1">
                  <span className="eq-data text-[10px] mr-0.5" style={{ color: C.textFaint }}>
                    Area
                  </span>
                  {(["sm", "md", "lg"] as InjuryMarkSize[]).map((sz) => {
                    const active = markSize === sz;
                    return (
                      <button
                        key={sz}
                        type="button"
                        onClick={() => setMarkSize(sz)}
                        className="eq-data eq-focus rounded-md px-1.5 py-0.5 text-[10.5px] font-bold uppercase border cursor-pointer"
                        style={{
                          borderColor: active ? C.brand : C.line,
                          background: active ? C.brand : "transparent",
                          color: active ? "#fff" : C.textSoft,
                        }}
                      >
                        {sz}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {fixedSide && (
        <p
          className="eq-data text-[10.5px] tracking-widest uppercase mb-2 font-semibold"
          style={{ color: C.textFaint }}
        >
          {fixedSide}
        </p>
      )}

      <div
        className="relative w-full rounded-xl border overflow-hidden select-none"
        style={{
          borderColor: C.lineStrong,
          background: isDark
            ? "radial-gradient(circle at 50% 35%, #19221c 0%, #0b0f0c 100%)"
            : "radial-gradient(circle at 50% 35%, #ffffff 0%, #eef2e8 100%)",
          maxWidth: width,
          aspectRatio: `${width} / ${height}`,
          cursor: editable ? "crosshair" : "grab",
        }}
        title={editable ? "Drag to orbit 360° · click figure to mark & zoom" : "Drag to orbit 360°"}
      >
        <div ref={mountRef} className="w-full h-full" />

        <span
          className="pointer-events-none absolute top-2 left-2.5 eq-data text-[10px] font-bold"
          style={{ color: C.textFaint }}
        >
          {side === "front" ? "R" : "L"}
        </span>
        <span
          className="pointer-events-none absolute top-2 right-2.5 eq-data text-[10px] font-bold"
          style={{ color: C.textFaint }}
        >
          {side === "front" ? "L" : "R"}
        </span>

        {!fixedSide && selectedMark && (
          <div
            className="absolute top-2 left-7 right-7 flex items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 shadow-sm backdrop-blur-sm"
            style={{
              borderColor: INJURY_META[selectedMark.type ?? "general"].color,
              background: isDark ? "rgba(19,26,21,0.88)" : "rgba(255,255,255,0.92)",
            }}
          >
            <div className="min-w-0">
              <div
                className="eq-display text-[11px] font-bold truncate"
                style={{ color: INJURY_META[selectedMark.type ?? "general"].color }}
              >
                {getMarkTitle(selectedMark)}
              </div>
              <div className="eq-display text-[10px] truncate" style={{ color: C.textSoft }}>
                {selectedMark.region ?? (selectedMark.side === "front" ? "Anterior" : "Posterior")}
              </div>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              {editable && (
                <button
                  type="button"
                  title="Remove mark"
                  aria-label="Remove focused mark"
                  onClick={() => handleRemoveMark(selectedMark.id)}
                  className="eq-focus flex h-6 w-6 items-center justify-center rounded-md border cursor-pointer"
                  style={{
                    borderColor: "rgba(220,38,38,0.35)",
                    color: C.critical,
                  }}
                >
                  <Trash2 size={11} />
                </button>
              )}
              <button
                type="button"
                title="Zoom back out to full body"
                onClick={() => handleResetView(side, modelMode)}
                className="eq-display eq-focus inline-flex items-center gap-1 rounded-md px-2 py-1 text-[10.5px] font-semibold border cursor-pointer"
                style={{
                  borderColor: C.lineStrong,
                  color: C.text,
                }}
              >
                <ZoomOut size={11} />
                Full
              </button>
            </div>
          </div>
        )}

        {!fixedSide && (
          <button
            type="button"
            aria-label="Reset 3D camera"
            title={isZoomed ? "Reset zoom to full body" : "Reset 3D camera view"}
            onClick={() => handleResetView(side, modelMode)}
            className="eq-focus absolute bottom-2 right-2 flex h-7 w-7 items-center justify-center rounded-lg border cursor-pointer"
            style={{
              borderColor: C.lineStrong,
              background: isDark ? "rgba(19,26,21,0.88)" : "rgba(255,255,255,0.9)",
              color: C.textSoft,
            }}
          >
            <RotateCcw size={12} />
          </button>
        )}

        {!fixedSide && !isZoomed && modelMode === "both" && (
          <div className="pointer-events-none absolute bottom-2 left-2.5 right-11 flex justify-between px-4">
            <span
              ref={leftLabelRef}
              className="eq-data text-[9.5px] uppercase tracking-wider font-semibold"
              style={{ color: C.textFaint }}
            >
              {side === "front" ? "Textured" : "Plain"}
            </span>
            <span
              ref={rightLabelRef}
              className="eq-data text-[9.5px] uppercase tracking-wider font-semibold"
              style={{ color: C.textFaint }}
            >
              {side === "front" ? "Plain" : "Textured"}
            </span>
          </div>
        )}

        {!loadState.textured && !loadState.highres && !modelsFailed && (
          <div
            className="pointer-events-none absolute inset-0 flex items-center justify-center eq-display text-[12px] font-medium"
            style={{ color: C.textSoft }}
          >
            Loading 3D anatomical models…
          </div>
        )}

        {modelsFailed && (
          <div
            className="absolute inset-0 flex flex-col items-center justify-center gap-2 px-4 text-center eq-display text-[12px] font-medium"
            style={{ color: C.critical }}
          >
            <span>Could not load the 3D body models.</span>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="eq-focus rounded-lg border px-3 py-1.5 text-[11.5px] font-semibold cursor-pointer"
              style={{ borderColor: C.lineStrong, background: C.fieldBg, color: C.text }}
            >
              Retry
            </button>
          </div>
        )}
      </div>

      {editable && selectedMark && (
        <div
          className="w-full mt-2 rounded-xl border px-3 py-2 flex flex-wrap items-center justify-between gap-2"
          style={{ borderColor: C.line, background: C.fieldBg }}
        >
          {selectedMark.type === "burn" ? (
            <div className="flex items-center gap-1">
              <span className="eq-display text-[10.5px] font-semibold mr-1" style={{ color: C.textSoft }}>
                Degree:
              </span>
              {([1, 2, 3] as BurnDegree[]).map((deg) => {
                const active = (selectedMark.burnDegree ?? 2) === deg;
                return (
                  <button
                    key={deg}
                    type="button"
                    onClick={() => handleUpdateSelectedBurnDegree(deg)}
                    className="eq-data eq-focus rounded-md px-1.5 py-0.5 text-[10.5px] font-bold border cursor-pointer"
                    style={{
                      borderColor: active ? INJURY_META.burn.color : C.line,
                      background: active ? INJURY_META.burn.color : "transparent",
                      color: active ? "#fff" : C.textSoft,
                    }}
                  >
                    {BURN_DEGREE_LABELS[deg].short}
                  </button>
                );
              })}
            </div>
          ) : (
            <span className="eq-display text-[10.5px] font-medium" style={{ color: C.textSoft }}>
              Focused: {getMarkTitle(selectedMark)}
            </span>
          )}
          <div className="flex items-center gap-1">
            <span className="eq-display text-[10.5px]" style={{ color: C.textFaint }}>
              Size:
            </span>
            {(["sm", "md", "lg"] as InjuryMarkSize[]).map((sz) => {
              const active = (selectedMark.size ?? "md") === sz;
              return (
                <button
                  key={sz}
                  type="button"
                  onClick={() => handleUpdateSelectedSize(sz)}
                  className="eq-data eq-focus rounded-md px-1.5 py-0.5 text-[10.5px] font-bold uppercase border cursor-pointer"
                  style={{
                    borderColor: active ? C.brand : C.line,
                    background: active ? C.brand : "transparent",
                    color: active ? "#fff" : C.textSoft,
                  }}
                >
                  {sz}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {!fixedSide && marks.length > 0 && (
        <div className="w-full min-w-0 max-h-[88px] overflow-y-auto eq-scroll pr-1 flex flex-wrap content-start gap-1.5 mt-2">
          {marks.map((m, idx) => {
            const meta = INJURY_META[m.type ?? "general"];
            const active = selectedMarkId === m.id;
            return (
              <div
                key={m.id}
                className="inline-flex items-center rounded-lg border text-[10.5px] overflow-hidden"
                style={{
                  borderColor: active ? meta.color : C.lineStrong,
                  background: active ? `${meta.color}16` : C.fieldBg,
                }}
              >
                <button
                  type="button"
                  onClick={() => handleSelectMarkChip(m)}
                  className="eq-display eq-focus px-2 py-1 font-medium cursor-pointer flex items-center gap-1"
                  style={{ color: C.text }}
                  title="Click to zoom & highlight area"
                >
                  <span
                    className="h-2 w-2 rounded-full shrink-0"
                    style={{ background: meta.color }}
                  />
                  <span
                    className="max-w-[150px] truncate"
                    title={`${m.region ?? meta.short}${m.type === "burn" ? ` (${BURN_DEGREE_LABELS[m.burnDegree ?? 2].short})` : ""}`}
                  >
                    #{idx + 1} {m.region ?? meta.short}
                    {m.type === "burn" ? ` (${BURN_DEGREE_LABELS[m.burnDegree ?? 2].short})` : ""}
                  </span>
                </button>
                {editable && (
                  <button
                    type="button"
                    onClick={() => handleRemoveMark(m.id)}
                    aria-label={`Remove mark ${idx + 1}`}
                    className="eq-focus px-1.5 py-1 border-l cursor-pointer hover:opacity-80"
                    style={{ borderColor: C.line, color: C.textFaint }}
                  >
                    ×
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}

      <p className="eq-display text-[11px] text-center mt-2" style={{ color: C.textFaint }}>
        {editable
          ? `Click body to mark & zoom · click mark to inspect · ${marks.length} total`
          : `${marks.length} mark${marks.length === 1 ? "" : "s"}`}
      </p>
    </div>
  );
}
