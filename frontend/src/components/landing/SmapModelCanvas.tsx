import { useEffect, useRef } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";

interface SmapModelCanvasProps {
  onError: () => void;
}

export default function SmapModelCanvas({ onError }: SmapModelCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) {
      return;
    }

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: "high-performance",
      });
    } catch {
      onError();
      return;
    }

    const reducedMotionQuery =
      typeof window.matchMedia === "function"
        ? window.matchMedia("(prefers-reduced-motion: reduce)")
        : null;

    let isReducedMotion = reducedMotionQuery?.matches ?? false;
    let isVisible = true;
    let isTabVisible =
      typeof document === "undefined"
        ? true
        : document.visibilityState !== "hidden";
    let disposed = false;
    let frameId = 0;

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    renderer.setClearColor(0x000000, 0);

    const getDimensions = () => ({
      width: Math.max(container.clientWidth || 0, 260),
      height: Math.max(container.clientHeight || 0, 260),
    });

    const initial = getDimensions();
    const camera = new THREE.PerspectiveCamera(
      34,
      initial.width / initial.height,
      0.1,
      100
    );
    camera.position.set(0, 0.75, 5.75);

    renderer.setSize(initial.width, initial.height, false);
    renderer.domElement.style.width = "100%";
    renderer.domElement.style.height = "100%";
    renderer.domElement.style.display = "block";
    renderer.domElement.setAttribute(
      "aria-label",
      "Interactive 3D model of NASA SMAP spacecraft"
    );
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();

    // Restrained neutral + subtle warm key lighting on near-black void
    const hemiLight = new THREE.HemisphereLight(0xf4f4f6, 0x050506, 0.9);
    scene.add(hemiLight);

    const ambientLight = new THREE.AmbientLight(0xe4e4e7, 0.45);
    scene.add(ambientLight);

    const keyLight = new THREE.DirectionalLight(0xffd2b8, 1.85);
    keyLight.position.set(4.5, 4.5, 4.0);
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xf4f4f6, 1.3);
    rimLight.position.set(-4.5, -1.5, -3.5);
    scene.add(rimLight);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableZoom = false;
    controls.enablePan = false;
    controls.enableDamping = true;
    controls.dampingFactor = 0.06;
    controls.autoRotate = !isReducedMotion;
    controls.autoRotateSpeed = 0.35;
    controls.minPolarAngle = Math.PI * 0.22;
    controls.maxPolarAngle = Math.PI * 0.78;

    const modelGroup = new THREE.Group();
    scene.add(modelGroup);

    const syncViewport = () => {
      if (!container || disposed) return;
      const { width, height } = getDimensions();
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      renderer.setSize(width, height, false);
      renderer.render(scene, camera);
    };

    const loader = new GLTFLoader();
    loader.load(
      "/models/smap.glb",
      (gltf) => {
        if (disposed) return;

        const root = gltf.scene;
        const box = new THREE.Box3().setFromObject(root);
        const size = new THREE.Vector3();
        const center = new THREE.Vector3();
        box.getSize(size);
        box.getCenter(center);

        const maxDim = Math.max(size.x, size.y, size.z) || 1;
        const scale = 3.0 / maxDim;
        root.scale.setScalar(scale);
        root.position.sub(center.multiplyScalar(scale));

        modelGroup.rotation.set(0.24, -0.58, 0.08);
        modelGroup.add(root);

        syncViewport();
      },
      undefined,
      () => {
        if (!disposed) {
          onError();
        }
      }
    );

    const renderLoop = () => {
      if (disposed || !isVisible || !isTabVisible) {
        frameId = 0;
        return;
      }
      controls.update();
      renderer.render(scene, camera);
      if (!isReducedMotion || controls.enableDamping) {
        frameId = window.requestAnimationFrame(renderLoop);
      } else {
        frameId = 0;
      }
    };

    const startLoop = () => {
      if (disposed) return;
      renderer.render(scene, camera);
      if (isVisible && isTabVisible && frameId === 0) {
        frameId = window.requestAnimationFrame(renderLoop);
      }
    };

    const stopLoop = () => {
      if (frameId !== 0) {
        window.cancelAnimationFrame(frameId);
        frameId = 0;
      }
    };

    startLoop();

    const handleVisibility = () => {
      isTabVisible = document.visibilityState !== "hidden";
      if (isTabVisible) {
        startLoop();
      } else {
        stopLoop();
      }
    };

    const handleMotionChange = (event: MediaQueryListEvent) => {
      isReducedMotion = event.matches;
      controls.autoRotate = !isReducedMotion;
      if (isReducedMotion) {
        renderer.render(scene, camera);
      }
    };

    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== "undefined") {
      resizeObserver = new ResizeObserver(() => {
        syncViewport();
      });
      resizeObserver.observe(container);
    }

    let intersectionObserver: IntersectionObserver | null = null;
    if (typeof IntersectionObserver !== "undefined") {
      intersectionObserver = new IntersectionObserver(
        (entries) => {
          isVisible = entries[0]?.isIntersecting ?? true;
          if (isVisible) {
            startLoop();
          } else {
            stopLoop();
          }
        },
        { threshold: 0.01 }
      );
      intersectionObserver.observe(container);
    }

    window.addEventListener("resize", syncViewport);
    document.addEventListener("visibilitychange", handleVisibility);
    reducedMotionQuery?.addEventListener("change", handleMotionChange);

    return () => {
      disposed = true;
      stopLoop();
      resizeObserver?.disconnect();
      intersectionObserver?.disconnect();
      window.removeEventListener("resize", syncViewport);
      document.removeEventListener("visibilitychange", handleVisibility);
      reducedMotionQuery?.removeEventListener("change", handleMotionChange);
      controls.dispose();

      scene.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.geometry?.dispose();
          if (Array.isArray(obj.material)) {
            obj.material.forEach((m) => m.dispose());
          } else if (obj.material) {
            obj.material.dispose();
          }
        }
      });

      renderer.dispose();
      if (renderer.domElement.parentElement === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [onError]);

  return <div ref={containerRef} className="smap-canvas-host" />;
}
