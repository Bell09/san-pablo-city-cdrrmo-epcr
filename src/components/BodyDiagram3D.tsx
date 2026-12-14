/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { RotateCcw } from "lucide-react";
import { useColors } from "./ThemeContext";
import { InjuryMark } from "../types/epcr";
import { Segmented } from "./Primitives";

type ModelMode = "both" | "textured" | "highres";

const TARGET_HEIGHT = 1.8;
const MODEL_CENTER_Y = TARGET_HEIGHT * 0.5;
const DUAL_OFFSET_X = 0.52;
const DIST_BOTH = 3.58;
const DIST_SINGLE = 2.95;

const _vec3 = new THREE.Vector3();
const _localPt = new THREE.Vector3();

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
  grad.addColorStop(0, "rgba(15, 23, 42, 0.42)");
  grad.addColorStop(0.55, "rgba(15, 23, 42, 0.16)");
  grad.addColorStop(1, "rgba(15, 23, 42, 0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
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
  // Fallback for legacy 2D SVG marks (% coordinates)
  const lx = ((m.x - 50) / 50) * 0.36;
  const ly = (1 - m.y / 100) * TARGET_HEIGHT;
  const lz = m.side === "front" ? 0.14 : -0.14;
  return new THREE.Vector3(lx, ly, lz);
}

export function BodyDiagram3D({
  marks,
  setMarks,
  fixedSide,
}: {
  marks: InjuryMark[];
  setMarks?: (m: InjuryMark[]) => void;
  fixedSide?: "front" | "back";
}) {
  const { C, isDark } = useColors();
  const [side, setSide] = useState<"front" | "back">(fixedSide ?? "front");
  const [modelMode, setModelMode] = useState<ModelMode>(fixedSide ? "textured" : "both");
  const [loadState, setLoadState] = useState<{
    textured: boolean;
    highres: boolean;
    error: string;
  }>({ textured: false, highres: false, error: "" });

  const editable = !!setMarks && !fixedSide;
  const mountRef = useRef<HTMLDivElement | null>(null);

  const marksRef = useRef(marks);
  marksRef.current = marks;

  const setMarksRef = useRef(setMarks);
  setMarksRef.current = setMarks;

  const editableRef = useRef(editable);
  editableRef.current = editable;

  const modelModeRef = useRef<ModelMode>(modelMode);
  modelModeRef.current = modelMode;

  const isDarkRef = useRef(isDark);
  isDarkRef.current = isDark;

  const syncSceneRef = useRef<(() => void) | null>(null);
  const snapCameraRef = useRef<((targetSide: "front" | "back", mode: ModelMode) => void) | null>(null);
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
    controls.minDistance = 1.4;
    controls.maxDistance = 6.0;
    controls.minPolarAngle = 0.2;
    controls.maxPolarAngle = Math.PI - 0.15;
    controls.update();

    // 3-Point Studio Lighting (warm key, cool hemisphere, rim backlight)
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

    // Ground contact shadow planes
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

    const markerGeo = new THREE.SphereGeometry(0.024, 16, 16);
    const markerRingGeo = new THREE.RingGeometry(0.028, 0.04, 24);
    const markerMat = new THREE.MeshStandardMaterial({
      color: 0xdc2626,
      emissive: 0x991b1b,
      emissiveIntensity: 0.55,
      roughness: 0.25,
      metalness: 0.1,
    });
    const markerRingMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.9,
    });

    let texturedWrapper: THREE.Group | null = null;
    let highresWrapper: THREE.Group | null = null;
    let highresMaterial: THREE.MeshStandardMaterial | null = null;

    // Coalesced on-demand rendering + software-WebGL pacing
    let frameId = 0;
    let renderBusy = false;
    let renderDirty = false;
    let transitionActive = false;
    let lastTime = performance.now();
    const targetCamPos = new THREE.Vector3().copy(camera.position);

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
            transitionActive = false;
          } else {
            const lambda = 10;
            camera.position.x = THREE.MathUtils.damp(camera.position.x, targetCamPos.x, lambda, dt);
            camera.position.y = THREE.MathUtils.damp(camera.position.y, targetCamPos.y, lambda, dt);
            camera.position.z = THREE.MathUtils.damp(camera.position.z, targetCamPos.z, lambda, dt);
            if (camera.position.distanceTo(targetCamPos) < 0.015) {
              camera.position.copy(targetCamPos);
              transitionActive = false;
            }
          }
        }

        controls.target.set(0, MODEL_CENTER_Y, 0);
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

      for (const m of marksRef.current) {
        const local = markToNormalizedLocal(m);
        for (const ox of offsets) {
          const pin = new THREE.Mesh(markerGeo, markerMat);
          pin.position.set(local.x + ox, local.y, local.z);
          pin.userData.markId = m.id;

          const ring = new THREE.Mesh(markerRingGeo, markerRingMat);
          ring.position.copy(pin.position);
          ring.lookAt(pin.position.x, pin.position.y, pin.position.z + (local.z >= 0 ? 1 : -1));
          ring.userData.markId = m.id;

          markersGroup.add(pin, ring);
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
      targetCamPos.set(0, MODEL_CENTER_Y + 0.03, targetSide === "front" ? dist : -dist);
      transitionActive = true;
      lastTime = performance.now();
      requestRender();
    }

    syncSceneRef.current = syncSceneState;
    snapCameraRef.current = snapCamera;

    controls.addEventListener("start", () => {
      transitionActive = false;
    });
    controls.addEventListener("change", requestRender);

    // Load both GLB assets
    const loader = new GLTFLoader();
    const maxAniso = renderer.capabilities.getMaxAnisotropy();

    loader.load(
      "/textured.glb",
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
        console.error("Failed to load textured.glb:", err);
        if (!disposed) {
          setLoadState((s) => ({ ...s, error: "Could not load textured.glb" }));
        }
      }
    );

    loader.load(
      "/highres.glb",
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
        console.error("Failed to load highres.glb:", err);
        if (!disposed) {
          setLoadState((s) => ({ ...s, error: "Could not load highres.glb" }));
        }
      }
    );

    // Click-vs-drag raycasting for 3D injury marking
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
      if (distMoved > 5) return; // Orbit drag, not click

      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      camera.updateMatrixWorld(true);
      modelsGroup.updateMatrixWorld(true);
      markersGroup.updateMatrixWorld(true);
      raycaster.setFromCamera(pointer, camera);

      // 1. Check existing 3D markers first for removal
      const markerHits = raycaster.intersectObjects(markersGroup.children, false);
      if (markerHits.length > 0) {
        const hitId = markerHits[0].object.userData.markId;
        if (hitId !== undefined) {
          setMarksRef.current(marksRef.current.filter((x) => x.id !== hitId));
          return;
        }
      }

      // 2. Raycast visible body models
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
        _vec3.copy(hit.face.normal).transformDirection(hit.object.matrixWorld).normalize();
        _localPt.addScaledVector(_vec3, 0.012);
      }

      const hitSide: "front" | "back" = _localPt.z >= 0 ? "front" : "back";
      const pctX = THREE.MathUtils.clamp((_localPt.x / 0.5 + 1) * 50, 5, 95);
      const pctY = THREE.MathUtils.clamp((1 - _localPt.y / TARGET_HEIGHT) * 100, 3, 97);

      setMarksRef.current([
        ...marksRef.current,
        {
          id: Date.now(),
          side: hitSide,
          x: pctX,
          y: pctY,
          px: Number(_localPt.x.toFixed(4)),
          py: Number(_localPt.y.toFixed(4)),
          pz: Number(_localPt.z.toFixed(4)),
        },
      ]);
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
      markerGeo.dispose();
      markerRingGeo.dispose();
      markerMat.dispose();
      markerRingMat.dispose();
      shadowGeo.dispose();
      shadowMat.dispose();
      shadowTex.dispose();
      envTex.dispose();
      renderer.dispose();
    };
  }, []);

  // Sync reactive props to WebGL scene
  useEffect(() => {
    syncSceneRef.current?.();
  }, [marks, modelMode, isDark]);

  useEffect(() => {
    if (fixedSide) setSide(fixedSide);
  }, [fixedSide]);

  const handleSideChange = (nextSide: "front" | "back") => {
    setSide(nextSide);
    snapCameraRef.current?.(nextSide, modelMode);
  };

  const handleModelChange = (label: string) => {
    const next: ModelMode =
      label === "Textured" ? "textured" : label === "Plain" ? "highres" : "both";
    setModelMode(next);
    snapCameraRef.current?.(side, next);
  };

  const modelsLoaded = loadState.textured && loadState.highres;

  return (
    <div
      className="flex flex-col items-center w-full"
      data-testid="body-diagram-3d"
      data-models-loaded={modelsLoaded ? "true" : "false"}
      data-model-mode={modelMode}
    >
      {!fixedSide && (
        <div className="flex flex-wrap items-center justify-center gap-2 mb-3">
          <Segmented
            options={["Front", "Back"]}
            value={side === "front" ? "Front" : "Back"}
            onChange={(v) => handleSideChange(v === "Front" ? "front" : "back")}
          />
          <Segmented
            options={["Both", "Textured", "Plain"]}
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
            ? "radial-gradient(circle at 50% 35%, #1e293b 0%, #0f172a 100%)"
            : "radial-gradient(circle at 50% 35%, #ffffff 0%, #eef2e8 100%)",
          maxWidth: width,
          aspectRatio: `${width} / ${height}`,
          cursor: editable ? "crosshair" : "grab",
        }}
        title={editable ? "Drag to orbit 360° · click figure to mark injury" : "Drag to orbit 360°"}
      >
        <div ref={mountRef} className="w-full h-full" />

        {/* Subtle non-occluding anatomical orientation & model labels */}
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

        {!fixedSide && (
          <button
            type="button"
            aria-label="Reset 3D camera"
            title="Reset 3D camera view"
            onClick={() => snapCameraRef.current?.(side, modelMode)}
            className="eq-focus absolute bottom-2 right-2 flex h-7 w-7 items-center justify-center rounded-lg border cursor-pointer"
            style={{
              borderColor: C.lineStrong,
              background: isDark ? "rgba(15,23,42,0.88)" : "rgba(255,255,255,0.9)",
              color: C.textSoft,
            }}
          >
            <RotateCcw size={12} />
          </button>
        )}

        {!fixedSide && modelMode === "both" && (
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

        {!modelsLoaded && !loadState.error && (
          <div
            className="pointer-events-none absolute inset-0 flex items-center justify-center eq-display text-[12px] font-medium"
            style={{ color: C.textSoft }}
          >
            Loading 3D anatomical models…
          </div>
        )}

        {loadState.error && (
          <div
            className="pointer-events-none absolute inset-0 flex items-center justify-center px-4 text-center eq-display text-[12px] font-medium"
            style={{ color: C.critical }}
          >
            {loadState.error}
          </div>
        )}
      </div>

      <p className="eq-display text-[11px] text-center mt-2" style={{ color: C.textFaint }}>
        {editable
          ? `Drag to rotate · click body to mark · click pin to remove · ${marks.length} total`
          : `${marks.length} mark${marks.length === 1 ? "" : "s"}`}
      </p>
    </div>
  );
}
