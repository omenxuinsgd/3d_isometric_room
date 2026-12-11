'use client';

import React, { useEffect, useRef, useState } from 'react';

export default function Home() {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [isNight, setIsNight] = useState(false);
  const [isLoaded, setIsLoaded] = useState(false);
  const [drumStatus, setDrumStatus] = useState<string>('Model Bawaan (Siap Upload .glb)');

  // Menyimpan referensi objek pencahayaan, material, dan grup kasur untuk memuat GLB
  const sceneRefs = useRef<{
    scene?: any;
    THREE?: any;
    ambientLight?: any;
    dirLight?: any;
    tableLampLight?: any;
    floorLampLight?: any;
    stripLight?: any;
    tableLampMat?: any;
    floorLampMat?: any;
    bedGroup?: any;
    drumHolder?: any;
  }>({});

  // Fungsi untuk menormalkan ukuran & meletakkan objek GLB/3D tepat di atas permukaan kasur
  const placeObjectOnBed = (object3D: any, THREE: any, drumHolder: any) => {
    if (!drumHolder || !THREE) return;

    // Hapus model drum sebelumnya
    while (drumHolder.children.length > 0) {
      drumHolder.remove(drumHolder.children[0]);
    }

    // Hitung bounding box asli model untuk skala & posisi otomatis
    const box = new THREE.Box3().setFromObject(object3D);
    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    box.getSize(size);
    box.getCenter(center);

    // Sesuaikan skala agar proporsional di atas kasur (tinggi/lebar maksimal ~0.65 unit)
    const maxDim = Math.max(size.x, size.y, size.z);
    if (maxDim > 0) {
      const targetScale = 0.65 / maxDim;
      object3D.scale.setScalar(targetScale);
    }

    // Hitung ulang bounding box setelah di-scale
    object3D.updateMatrixWorld(true);
    const scaledBox = new THREE.Box3().setFromObject(object3D);
    const scaledCenter = new THREE.Vector3();
    scaledBox.getCenter(scaledCenter);

    // Posisikan tepat di tengah kasur dan bagian bawah menyentuh permukaan selimut (y = 0)
    object3D.position.x -= scaledCenter.x;
    object3D.position.z -= scaledCenter.z;
    object3D.position.y -= scaledBox.min.y;

    // Aktifkan bayangan pada semua mesh di dalam model
    object3D.traverse((child: any) => {
      if (child.isMesh) {
        child.castShadow = true;
        child.receiveShadow = true;
      }
    });

    drumHolder.add(object3D);
  };

  // Fungsi membuat model Oil Drum prosedural (berdasarkan struktur 4 silinder di JSON GLB Anda)
  const createFallbackOilDrums = (THREE: any) => {
    const group = new THREE.Group();
    const drumMat = new THREE.MeshStandardMaterial({
      color: '#2b5b84',
      roughness: 0.53,
      metalness: 0.65,
    });
    const ribMat = new THREE.MeshStandardMaterial({
      color: '#1e4263',
      roughness: 0.45,
      metalness: 0.75,
    });

    const makeDrum = (x: number, y: number, z: number, rotZ = 0, rotX = 0) => {
      const d = new THREE.Group();
      const body = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.85, 24), drumMat);
      d.add(body);
      // Cincin penguat khas tong oli (rolling hoops)
      [-0.22, 0.22].forEach((ry) => {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.285, 0.018, 10, 24), ribMat);
        ring.rotation.x = Math.PI / 2;
        ring.position.y = ry;
        d.add(ring);
      });
      d.position.set(x, y, z);
      d.rotation.set(rotX, 0, rotZ);
      return d;
    };

    // Susunan 4 tong oli sesuai node pada JSON oil_drum.glb Anda (2 berdiri, 2 rebah)
    group.add(makeDrum(-0.35, 0.425, -0.35));
    group.add(makeDrum(0.32, 0.425, -0.35));
    group.add(makeDrum(-0.28, 0.28, 0.35, Math.PI / 2, 0.2));
    group.add(makeDrum(0.32, 0.28, 0.32, Math.PI / 2, -0.35));

    return group;
  };

  useEffect(() => {
    let animationFrameId: number;
    let renderer: any;
    let controls: any;

    // Memuat script Three.js, OrbitControls, dan GLTFLoader secara dinamis
    const loadScript = (src: string) =>
      new Promise<void>((resolve, reject) => {
        const existingScript = document.querySelector(`script[src="${src}"]`) as HTMLScriptElement | null;
        if (existingScript) {
          if (existingScript.dataset.loaded === 'true') {
            resolve();
          } else {
            existingScript.addEventListener('load', () => resolve());
            existingScript.addEventListener('error', () => reject(new Error(`Gagal memuat ${src}`)));
          }
          return;
        }
        const script = document.createElement('script');
        script.src = src;
        script.async = false;
        script.onload = () => {
          script.dataset.loaded = 'true';
          resolve();
        };
        script.onerror = () => reject(new Error(`Gagal memuat ${src}`));
        document.body.appendChild(script);
      });

    async function initThree() {
      try {
        await loadScript('https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js');
        await loadScript('https://cdn.jsdelivr.net/npm/three@0.128.0/examples/js/controls/OrbitControls.js');
        await loadScript('https://cdn.jsdelivr.net/npm/three@0.128.0/examples/js/loaders/GLTFLoader.js');

        const THREE = (window as any).THREE;
        const container = containerRef.current;
        if (!THREE || !container) return;

        let retries = 0;
        while ((!THREE.OrbitControls || !THREE.GLTFLoader) && retries < 20) {
          await new Promise((r) => setTimeout(r, 50));
          retries++;
        }

        const OrbitControlsClass = THREE.OrbitControls || (window as any).OrbitControls;
        if (!OrbitControlsClass) {
          throw new Error('OrbitControls gagal dimuat ke dalam objek THREE.');
        }

        container.innerHTML = '';

        // 1. Inisialisasi Scene
        const scene = new THREE.Scene();
        scene.background = new THREE.Color('#9e9e9e');

        // 2. Kamera Isometrik
        const width = container.clientWidth || window.innerWidth;
        const height = container.clientHeight || window.innerHeight;
        const camera = new THREE.PerspectiveCamera(35, width / height, 0.1, 100);
        camera.position.set(6.8, 5.5, 6.8);

        // 3. Renderer
        renderer = new THREE.WebGLRenderer({ antialias: true });
        renderer.setSize(width, height);
        renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
        renderer.shadowMap.enabled = true;
        renderer.shadowMap.type = THREE.PCFSoftShadowMap;
        renderer.toneMapping = THREE.ACESFilmicToneMapping;
        renderer.toneMappingExposure = 1.05;
        container.appendChild(renderer.domElement);

        // 4. OrbitControls
        controls = new OrbitControlsClass(camera, renderer.domElement);
        controls.enableDamping = true;
        controls.dampingFactor = 0.05;
        controls.minPolarAngle = Math.PI / 6;
        controls.maxPolarAngle = Math.PI / 2.25;
        controls.minAzimuthAngle = 0.05;
        controls.maxAzimuthAngle = Math.PI / 2 - 0.05;
        controls.minDistance = 5;
        controls.maxDistance = 16;
        controls.target.set(0, 0.3, 0);

        // 5. Pencahayaan Utama
        const ambientLight = new THREE.AmbientLight(0xffffff, 0.65);
        scene.add(ambientLight);

        const dirLight = new THREE.DirectionalLight(0xfff8ee, 1.3);
        dirLight.position.set(5, 9, 6);
        dirLight.castShadow = true;
        dirLight.shadow.mapSize.width = 2048;
        dirLight.shadow.mapSize.height = 2048;
        dirLight.shadow.camera.near = 1;
        dirLight.shadow.camera.far = 25;
        const d = 4.5;
        dirLight.shadow.camera.left = -d;
        dirLight.shadow.camera.right = d;
        dirLight.shadow.camera.top = d;
        dirLight.shadow.camera.bottom = -d;
        dirLight.shadow.bias = -0.0005;
        scene.add(dirLight);

        // 6. Membangun Grup Ruangan Isometrik
        const room = new THREE.Group();
        room.position.set(0, -1, 0);
        scene.add(room);

        const woodFloorMat = new THREE.MeshStandardMaterial({ color: '#d8bc98', roughness: 0.55 });
        const woodAccentMat = new THREE.MeshStandardMaterial({ color: '#c49a6c', roughness: 0.6 });
        const whiteWallMat = new THREE.MeshStandardMaterial({ color: '#f4f4f2', roughness: 0.85 });
        const cabinetMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.4 });
        const blanketMat = new THREE.MeshStandardMaterial({ color: '#9c9488', roughness: 0.85 });
        const pillowMat = new THREE.MeshStandardMaterial({ color: '#f8f8f8', roughness: 0.7 });
        const leafMat = new THREE.MeshStandardMaterial({ color: '#3b5932', roughness: 0.7 });
        const potMat = new THREE.MeshStandardMaterial({ color: '#8e918f', roughness: 0.6 });

        // --- A. LANTAI KAYU ---
        const floor = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.2, 4.2), woodFloorMat);
        floor.receiveShadow = true;
        room.add(floor);

        // --- B. DINDING KANAN ---
        const backWall = new THREE.Mesh(new THREE.BoxGeometry(4.2, 3.1, 0.16), whiteWallMat);
        backWall.position.set(0, 1.55, -2.02);
        backWall.receiveShadow = true;
        backWall.castShadow = true;
        room.add(backWall);

        const woodPanel = new THREE.Mesh(new THREE.BoxGeometry(0.85, 2.95, 0.04), woodAccentMat);
        woodPanel.position.set(-0.45, 1.55, -1.92);
        woodPanel.receiveShadow = true;
        room.add(woodPanel);

        const stripMat = new THREE.MeshStandardMaterial({
          color: '#fff8e7',
          emissive: '#ffdf9e',
          emissiveIntensity: 1.5,
        });
        const ledStrip = new THREE.Mesh(new THREE.BoxGeometry(0.03, 2.9, 0.05), stripMat);
        ledStrip.position.set(-0.01, 1.55, -1.92);
        room.add(ledStrip);

        const stripLight = new THREE.PointLight(0xffdf9e, 0.8, 3.5);
        stripLight.position.set(0.1, 1.8, -1.7);
        room.add(stripLight);

        const cabinetLeft = new THREE.Mesh(new THREE.BoxGeometry(0.55, 2.95, 0.55), cabinetMat);
        cabinetLeft.position.set(-1.65, 1.55, -1.68);
        cabinetLeft.castShadow = true;
        cabinetLeft.receiveShadow = true;
        room.add(cabinetLeft);

        const cabinetRight = new THREE.Mesh(new THREE.BoxGeometry(0.5, 1.85, 0.55), cabinetMat);
        cabinetRight.position.set(-1.12, 2.1, -1.68);
        cabinetRight.castShadow = true;
        cabinetRight.receiveShadow = true;
        room.add(cabinetRight);

        // --- B2. POSTER LOGO MAJORE DI TEMBOK ATAS KASUR ---
        const createMajorePosterTexture = () => {
          const canvas = document.createElement('canvas');
          canvas.width = 512;
          canvas.height = 512;
          const ctx = canvas.getContext('2d');
          if (ctx) {
            // Latar belakang putih bersih poster
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, 512, 512);

            const cx = 256;
            const cy = 205;
            const outerR = 122;
            const innerR = 72;

            // Lengkungan hijau toska kiri & kanan (membentuk kunci pas / siluet)
            ctx.fillStyle = '#08b89d';
            ctx.beginPath();
            ctx.arc(cx, cy, outerR, Math.PI * 0.65, Math.PI * 1.42);
            ctx.arc(cx, cy, innerR, Math.PI * 1.42, Math.PI * 0.65, true);
            ctx.closePath();
            ctx.fill();

            ctx.beginPath();
            ctx.arc(cx, cy, outerR, -Math.PI * 0.42, Math.PI * 0.35);
            ctx.arc(cx, cy, innerR, Math.PI * 0.35, -Math.PI * 0.42, true);
            ctx.closePath();
            ctx.fill();

            // Elemen kuning di bagian atas tengah
            ctx.fillStyle = '#f8e700';
            ctx.beginPath();
            ctx.moveTo(cx - 24, 82);
            ctx.quadraticCurveTo(cx, 75, cx + 24, 82);
            ctx.lineTo(cx + 24, 212);
            ctx.lineTo(cx, 228);
            ctx.lineTo(cx - 24, 212);
            ctx.closePath();
            ctx.fill();

            // Teks "MAJORE"
            ctx.fillStyle = '#08b89d';
            ctx.font = 'bold 64px sans-serif';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText('MAJORE', cx, 395);
          }
          const tex = new THREE.CanvasTexture(canvas);
          tex.anisotropy = 4;
          return tex;
        };

        const posterGroup = new THREE.Group();
        // Posisi di tembok belakang tepat di atas area kasur (sebelah kiri dari dua poster bawah)
        posterGroup.position.set(0.45, 1.48, -1.93);
        room.add(posterGroup);

        // Bingkai luar kayu tipis
        const frameBorder = new THREE.Mesh(
          new THREE.BoxGeometry(0.76, 0.76, 0.03),
          woodAccentMat
        );
        frameBorder.castShadow = true;
        frameBorder.receiveShadow = true;
        posterGroup.add(frameBorder);

        // Kanvas poster dengan logo MAJORE
        const posterMat = new THREE.MeshStandardMaterial({
          map: createMajorePosterTexture(),
          roughness: 0.45,
        });
        const posterCanvas = new THREE.Mesh(
          new THREE.PlaneGeometry(0.68, 0.68),
          posterMat
        );
        posterCanvas.position.z = 0.017;
        posterGroup.add(posterCanvas);

        // Opsional: Jika file public/images/logo_mit.png tersedia di proyek Next.js Anda, muat otomatis
        const texLoader = new THREE.TextureLoader();
        texLoader.load(
          '/images/logo_mit.png',
          (loadedTex: any) => {
            loadedTex.anisotropy = 4;
            posterMat.map = loadedTex;
            posterMat.needsUpdate = true;
          },
          undefined,
          () => {
            // Tetap gunakan tekstur vektor MAJORE bawaan jika file lokal belum ditambahkan
          }
        );

        // --- B3. POSTER KEDUA (LOGO HIK) BERSAMPINGAN DI TEMBOK ATAS KASUR ---
        const createHikPosterTexture = () => {
          const canvas = document.createElement('canvas');
          canvas.width = 512;
          canvas.height = 512;
          const ctx = canvas.getContext('2d');
          if (ctx) {
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, 512, 512);

            const cols = 7;
            const rows = 7;
            const step = 512 / cols;
            const sqSize = 36;

            // Grid kotak biru tua dengan bayangan abu-abu di sekeliling tengah
            for (let r = 0; r < rows; r++) {
              for (let c = 0; c < cols; c++) {
                // Kosongkan area tengah (3x3) untuk logo HIK
                if (r >= 2 && r <= 4 && c >= 2 && c <= 4) continue;

                const x = c * step + (step - sqSize) / 2;
                const y = r * step + (step - sqSize) / 2;

                ctx.fillStyle = '#b5b8be';
                ctx.fillRect(x + 5, y + 4, sqSize, sqSize);

                ctx.fillStyle = '#333b8f';
                ctx.fillRect(x, y, sqSize, sqSize);
              }
            }

            // Bayangan abu-abu untuk logo HIK di tengah
            const drawHikLogo = (offsetX: number, offsetY: number, mainColor: string, dotColor: string) => {
              ctx.fillStyle = mainColor;
              // Batang vertikal kiri huruf H
              ctx.fillRect(172 + offsetX, 184 + offsetY, 32, 144);
              // Palang tengah huruf H
              ctx.fillRect(204 + offsetX, 240 + offsetY, 26, 26);
              // Batang vertikal huruf I (menyatu dengan H & K)
              ctx.fillRect(230 + offsetX, 184 + offsetY, 32, 144);

              // Lengan diagonal atas huruf K
              ctx.beginPath();
              ctx.moveTo(262 + offsetX, 244 + offsetY);
              ctx.lineTo(304 + offsetX, 184 + offsetY);
              ctx.lineTo(338 + offsetX, 184 + offsetY);
              ctx.lineTo(286 + offsetX, 256 + offsetY);
              ctx.closePath();
              ctx.fill();

              // Lengan diagonal bawah huruf K
              ctx.beginPath();
              ctx.moveTo(262 + offsetX, 252 + offsetY);
              ctx.lineTo(286 + offsetX, 246 + offsetY);
              ctx.lineTo(340 + offsetX, 328 + offsetY);
              ctx.lineTo(304 + offsetX, 328 + offsetY);
              ctx.closePath();
              ctx.fill();

              // Kotak merah bulat di atas huruf I
              ctx.fillStyle = dotColor;
              ctx.beginPath();
              ctx.roundRect(228 + offsetX, 152 + offsetY, 36, 24, 5);
              ctx.fill();
            };

            drawHikLogo(7, 2, '#b5b8be', '#b5b8be');
            drawHikLogo(0, 0, '#333b8f', '#e62e2d');
          }
          const tex = new THREE.CanvasTexture(canvas);
          tex.anisotropy = 4;
          return tex;
        };

        const posterHikGroup = new THREE.Group();
        // Posisi tepat di sebelah kanan poster MAJORE
        posterHikGroup.position.set(1.33, 1.48, -1.93);
        room.add(posterHikGroup);

        const frameHikBorder = new THREE.Mesh(
          new THREE.BoxGeometry(0.76, 0.76, 0.03),
          woodAccentMat
        );
        frameHikBorder.castShadow = true;
        frameHikBorder.receiveShadow = true;
        posterHikGroup.add(frameHikBorder);

        const posterHikMat = new THREE.MeshStandardMaterial({
          map: createHikPosterTexture(),
          roughness: 0.45,
        });
        const posterHikCanvas = new THREE.Mesh(
          new THREE.PlaneGeometry(0.68, 0.68),
          posterHikMat
        );
        posterHikCanvas.position.z = 0.017;
        posterHikGroup.add(posterHikCanvas);

        // Opsional: Jika file public/images/logo_hik.png tersedia di proyek Next.js Anda, muat otomatis
        texLoader.load(
          '/images/logo_hik.png',
          (loadedTex: any) => {
            loadedTex.anisotropy = 4;
            posterHikMat.map = loadedTex;
            posterHikMat.needsUpdate = true;
          },
          undefined,
          () => {
            // Tetap gunakan tekstur vektor HIK bawaan jika file lokal belum ditambahkan
          }
        );

        // --- B4. POSTER BESAR (FOTBAR IMMIGRATION TECH SUMMIT 2026) DI ATAS KEDUA POSTER ---
        const createItsBannerTexture = () => {
          const canvas = document.createElement('canvas');
          canvas.width = 1024;
          canvas.height = 576;
          const ctx = canvas.getContext('2d');
          if (ctx) {
            // Latar belakang backdrop biru gradasi
            const bgGrad = ctx.createLinearGradient(0, 0, 1024, 576);
            bgGrad.addColorStop(0, '#102e6b');
            bgGrad.addColorStop(0.5, '#1b64b8');
            bgGrad.addColorStop(1, '#102e6b');
            ctx.fillStyle = bgGrad;
            ctx.fillRect(0, 0, 1024, 576);

            // Sorotan lampu panggung bagian atas
            [180, 420, 660, 860].forEach((lx) => {
              const spot = ctx.createRadialGradient(lx, 30, 5, lx, 30, 140);
              spot.addColorStop(0, 'rgba(255, 250, 220, 0.95)');
              spot.addColorStop(1, 'rgba(255, 250, 220, 0)');
              ctx.fillStyle = spot;
              ctx.fillRect(lx - 140, 0, 280, 200);
            });

            // Aksen garis tangga emas di kiri & kanan judul
            ctx.fillStyle = '#f5c52b';
            for (let i = 0; i < 6; i++) {
              const barW = 18 + i * 5;
              ctx.fillRect(285 - barW, 130 + i * 16, barW, 10);
              ctx.fillRect(739, 130 + i * 16, barW, 10);
            }

            // Judul Utama "IMMIGRATION TECH SUMMIT 2026"
            ctx.fillStyle = '#ffffff';
            ctx.font = 'bold 38px sans-serif';
            ctx.textAlign = 'center';
            ctx.fillText('IMMIGRATION 20', 512, 165);
            ctx.fillText('TECH SUMMIT 26', 512, 212);

            // Siluet peserta foto bersama (14 orang berjejer)
            const peopleColors = ['#183a7a', '#35444d', '#2b3d52', '#1d2733', '#5c4328', '#6e352c', '#7a523c', '#23201e', '#2c3540', '#f0f2f5', '#34495e', '#4a2c2a', '#1b2838', '#252d3a'];
            for (let p = 0; p < 14; p++) {
              const px = 110 + p * 61;
              const py = 285 + (p % 2) * 6;
              // Badan
              ctx.fillStyle = peopleColors[p % peopleColors.length];
              ctx.beginPath();
              ctx.roundRect(px - 22, py + 22, 44, 145, 10);
              ctx.fill();
              // Kepala
              ctx.fillStyle = '#e0ac8b';
              ctx.beginPath();
              ctx.arc(px, py, 16, 0, Math.PI * 2);
              ctx.fill();
            }

            // Lantai karpet bawah & kotak logo neon biru/putih di depan
            ctx.fillStyle = '#5c7260';
            ctx.fillRect(0, 465, 1024, 111);

            const boxPositions = [150, 290, 440, 740, 880];
            boxPositions.forEach((bx, idx) => {
              ctx.fillStyle = '#153b8a';
              ctx.fillRect(bx - 42, 430, 84, 75);
              ctx.fillStyle = '#ffffff';
              ctx.beginPath();
              ctx.arc(bx, 395, 34, 0, Math.PI * 2);
              ctx.fill();
              ctx.fillStyle = '#1b64b8';
              ctx.font = 'bold 14px sans-serif';
              ctx.fillText(idx < 3 ? 'IMIGRASI' : 'ALL-IN', bx, 400);
            });
          }
          const tex = new THREE.CanvasTexture(canvas);
          tex.anisotropy = 4;
          return tex;
        };

        // Total lebar gabungan 2 poster bawah: dari (0.45 - 0.38 = 0.07) hingga (1.33 + 0.38 = 1.71) => lebar = 1.64, tengah x = 0.89
        const posterTopGroup = new THREE.Group();
        posterTopGroup.position.set(0.89, 2.42, -1.93);
        room.add(posterTopGroup);

        const frameTopBorder = new THREE.Mesh(
          new THREE.BoxGeometry(1.64, 0.94, 0.03),
          woodAccentMat
        );
        frameTopBorder.castShadow = true;
        frameTopBorder.receiveShadow = true;
        posterTopGroup.add(frameTopBorder);

        const posterTopMat = new THREE.MeshStandardMaterial({
          map: createItsBannerTexture(),
          roughness: 0.45,
        });
        const posterTopCanvas = new THREE.Mesh(
          new THREE.PlaneGeometry(1.56, 0.86),
          posterTopMat
        );
        posterTopCanvas.position.z = 0.017;
        posterTopGroup.add(posterTopCanvas);

        // Opsional: Jika file public/images/fotbar_its.jpeg tersedia di proyek Next.js Anda, muat otomatis
        texLoader.load(
          '/images/fotbar_its.jpeg',
          (loadedTex: any) => {
            loadedTex.anisotropy = 4;
            posterTopMat.map = loadedTex;
            posterTopMat.needsUpdate = true;
          },
          undefined,
          () => {
            // Tetap gunakan tekstur ilustrasi ITS 2026 bawaan jika file lokal belum ditambahkan
          }
        );

        // --- C. DINDING KIRI ---
        const windowGroup = new THREE.Group();
        windowGroup.position.set(-2.02, 1.55, 0);
        room.add(windowGroup);

        const windowGlassMat = new THREE.MeshStandardMaterial({
          color: '#dcebf7',
          transparent: true,
          opacity: 0.35,
          roughness: 0.1,
        });
        const glassPane = new THREE.Mesh(new THREE.BoxGeometry(0.04, 2.9, 3.9), windowGlassMat);
        windowGroup.add(glassPane);

        for (let i = -1.45; i <= 1.45; i += 0.58) {
          const hBar = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.05, 4.0), woodAccentMat);
          hBar.position.set(0, i, 0);
          hBar.castShadow = true;
          windowGroup.add(hBar);
        }
        for (let j = -1.95; j <= 1.95; j += 0.65) {
          const vBar = new THREE.Mesh(new THREE.BoxGeometry(0.08, 2.95, 0.05), woodAccentMat);
          vBar.position.set(0, 0, j);
          vBar.castShadow = true;
          windowGroup.add(vBar);
        }

        const curtainMat = new THREE.MeshStandardMaterial({ color: '#eceae4', roughness: 0.9 });
        for (let k = 0; k < 8; k++) {
          const fold = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 2.85, 12), curtainMat);
          fold.position.set(-1.88, 1.52, -1.35 + k * 0.08);
          fold.castShadow = true;
          fold.receiveShadow = true;
          room.add(fold);
        }

        // --- D. TEMPAT TIDUR (BED) ---
        const bedGroup = new THREE.Group();
        bedGroup.position.set(0.15, 0.18, -0.55);
        room.add(bedGroup);

        const bedFrame = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.16, 2.45), woodAccentMat);
        bedFrame.castShadow = true;
        bedFrame.receiveShadow = true;
        bedGroup.add(bedFrame);

        const mattress = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.24, 2.25), blanketMat);
        mattress.position.set(0, 0.18, 0.04);
        mattress.castShadow = true;
        mattress.receiveShadow = true;
        bedGroup.add(mattress);

        const sheetFold = new THREE.Mesh(new THREE.BoxGeometry(1.57, 0.25, 0.45), pillowMat);
        sheetFold.position.set(0, 0.185, -0.78);
        sheetFold.castShadow = true;
        bedGroup.add(sheetFold);

        const pillow1 = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.12, 0.36), pillowMat);
        pillow1.position.set(-0.38, 0.35, -0.88);
        pillow1.rotation.x = 0.15;
        pillow1.castShadow = true;
        bedGroup.add(pillow1);

        const pillow2 = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.12, 0.36), pillowMat);
        pillow2.position.set(0.38, 0.35, -0.88);
        pillow2.rotation.x = 0.15;
        pillow2.castShadow = true;
        bedGroup.add(pillow2);

        // --- HOLDER KHUSUS UNTUK OIL_DRUM.GLB DI ATAS KASUR ---
        // Permukaan atas matras berada pada y = 0.18 + (0.24 / 2) = 0.30
        const drumHolder = new THREE.Group();
        drumHolder.position.set(0, 0.30, 0.18);
        bedGroup.add(drumHolder);

        // Tampilkan model fallback terlebih dahulu, lalu coba muat /models/oil_drum.glb
        const fallbackDrums = createFallbackOilDrums(THREE);
        placeObjectOnBed(fallbackDrums, THREE, drumHolder);

        if (THREE.GLTFLoader) {
          const loader = new THREE.GLTFLoader();
          loader.load(
            '/models/oil_drum.glb',
            (gltf: any) => {
              placeObjectOnBed(gltf.scene, THREE, drumHolder);
              setDrumStatus('oil_drum.glb dimuat dari /models/');
            },
            undefined,
            () => {
              // Jika file belum ditaruh di public/models/oil_drum.glb, tetap gunakan model bawaan
              setDrumStatus('Silakan pilih file oil_drum.glb Anda');
            }
          );
        }

        // --- E. MEJA NAKAS & LAMPU TIDUR ---
        const nightstand = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.65, 0.5), cabinetMat);
        nightstand.position.set(-1.12, 0.42, -1.68);
        nightstand.castShadow = true;
        nightstand.receiveShadow = true;
        room.add(nightstand);

        const tableLampMat = new THREE.MeshStandardMaterial({
          color: '#fff6d6',
          emissive: '#ffcf6e',
          emissiveIntensity: 2.2,
        });
        const tableLamp = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.28, 0.18), tableLampMat);
        tableLamp.position.set(-1.12, 0.9, -1.65);
        room.add(tableLamp);

        const tableLampLight = new THREE.PointLight(0xffcf6e, 1.2, 3);
        tableLampLight.position.set(-1.12, 0.95, -1.45);
        room.add(tableLampLight);

        // --- F. LAMPU LANTAI ---
        const lampGroup = new THREE.Group();
        lampGroup.position.set(1.38, 0.1, -1.55);
        room.add(lampGroup);

        const blackMetalMat = new THREE.MeshStandardMaterial({ color: '#222222', roughness: 0.4 });
        const base = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.2, 0.04, 24), blackMetalMat);
        base.position.y = 0.02;
        lampGroup.add(base);

        for (let p = 0; p < 3; p++) {
          const angle = (p * Math.PI * 2) / 3;
          const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 1.35, 12), blackMetalMat);
          pole.position.set(Math.cos(angle) * 0.08, 0.68, Math.sin(angle) * 0.08);
          pole.castShadow = true;
          lampGroup.add(pole);
        }

        const floorLampMat = new THREE.MeshStandardMaterial({
          color: '#ffffff',
          emissive: '#ffe6b3',
          emissiveIntensity: 1.4,
        });
        const lampShade = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.36, 24), floorLampMat);
        lampShade.position.y = 1.45;
        lampGroup.add(lampShade);

        const floorLampLight = new THREE.PointLight(0xffe6b3, 1.3, 3.8);
        floorLampLight.position.set(0, 1.4, 0.15);
        lampGroup.add(floorLampLight);

        // --- G. TANAMAN HIAS DALAM POT ---
        const createPlant = (x: number, y: number, z: number, radius: number, height: number, pMat: any, isTall: boolean) => {
          const plant = new THREE.Group();
          plant.position.set(x, y, z);

          const pot = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius * 0.85, height, 20), pMat);
          pot.position.y = height / 2;
          pot.castShadow = true;
          pot.receiveShadow = true;
          plant.add(pot);

          const leafCount = isTall ? 7 : 5;
          for (let i = 0; i < leafCount; i++) {
            const angle = (i * Math.PI * 2) / leafCount;
            const leafSize = isTall ? 0.22 : 0.13;
            const leaf = new THREE.Mesh(new THREE.DodecahedronGeometry(leafSize, 1), leafMat);
            leaf.scale.set(1, 1.5, 0.4);
            leaf.position.set(
              Math.cos(angle) * (radius * 0.6),
              height + (isTall ? 0.28 : 0.14) + (i % 2) * 0.08,
              Math.sin(angle) * (radius * 0.6)
            );
            leaf.rotation.set(0.4, -angle, 0.3);
            leaf.castShadow = true;
            plant.add(leaf);
          }
          room.add(plant);
        };

        createPlant(-1.45, 0.1, -0.8, 0.24, 0.38, potMat, true);
        createPlant(-1.55, 0.1, 1.55, 0.16, 0.24, cabinetMat, false);
        createPlant(1.72, 0.1, -1.45, 0.16, 0.24, cabinetMat, false);

        // Simpan referensi untuk toggle Mode Siang/Malam & Upload GLB
        sceneRefs.current = {
          scene,
          THREE,
          ambientLight,
          dirLight,
          tableLampLight,
          floorLampLight,
          stripLight,
          tableLampMat,
          floorLampMat,
          bedGroup,
          drumHolder,
        };

        setIsLoaded(true);

        const handleResize = () => {
          if (!container) return;
          const w = container.clientWidth || window.innerWidth;
          const h = container.clientHeight || window.innerHeight;
          camera.aspect = w / h;
          camera.updateProjectionMatrix();
          renderer.setSize(w, h);
        };
        window.addEventListener('resize', handleResize);

        const animate = () => {
          animationFrameId = requestAnimationFrame(animate);
          controls.update();
          renderer.render(scene, camera);
        };
        animate();

        return () => {
          window.removeEventListener('resize', handleResize);
        };
      } catch (err) {
        console.error('Error initializing Three.js:', err);
      }
    }

    initThree();

    return () => {
      if (animationFrameId) cancelAnimationFrame(animationFrameId);
      if (controls) controls.dispose();
      if (renderer) renderer.dispose();
    };
  }, []);

  // Handler untuk memuat file oil_drum.glb langsung dari input file user
  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const { THREE, drumHolder } = sceneRefs.current;
    if (!THREE || !THREE.GLTFLoader || !drumHolder) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      const arrayBuffer = event.target?.result;
      if (!arrayBuffer) return;

      const loader = new THREE.GLTFLoader();
      loader.parse(
        arrayBuffer,
        '',
        (gltf: any) => {
          placeObjectOnBed(gltf.scene, THREE, drumHolder);
          setDrumStatus(`Dimuat: ${file.name}`);
        },
        (err: any) => {
          console.error('Gagal mem-parsing file GLB:', err);
          setDrumStatus('Gagal memuat file .glb');
        }
      );
    };
    reader.readAsArrayBuffer(file);
  };

  // Fungsi mengubah pencahayaan Mode Siang / Malam via React State
  const handleToggleMode = (nightMode: boolean) => {
    setIsNight(nightMode);
    const {
      scene,
      THREE,
      ambientLight,
      dirLight,
      tableLampLight,
      floorLampLight,
      stripLight,
      tableLampMat,
      floorLampMat,
    } = sceneRefs.current;

    if (!scene || !THREE) return;

    if (nightMode) {
      scene.background = new THREE.Color('#1e222d');
      ambientLight.intensity = 0.18;
      dirLight.intensity = 0.15;
      tableLampLight.intensity = 2.6;
      floorLampLight.intensity = 2.8;
      stripLight.intensity = 1.8;
      tableLampMat.emissiveIntensity = 3.5;
      floorLampMat.emissiveIntensity = 2.5;
    } else {
      scene.background = new THREE.Color('#9e9e9e');
      ambientLight.intensity = 0.65;
      dirLight.intensity = 1.3;
      tableLampLight.intensity = 1.2;
      floorLampLight.intensity = 1.3;
      stripLight.intensity = 0.8;
      tableLampMat.emissiveIntensity = 2.0;
      floorLampMat.emissiveIntensity = 1.4;
    }
  };

  return (
    <main className="relative w-full h-screen overflow-hidden bg-[#9e9e9e] select-none">
      {/* Header Overlay */}
      <div className="fixed top-5 left-5 z-10 pointer-events-none">
        <span className="inline-block px-2.5 py-0.5 mb-1.5 text-[10px] font-semibold tracking-wider uppercase bg-white/20 text-white rounded-full backdrop-blur-sm border border-white/20">
          Immigration Tech Summit 2026 • Grand Hotel Sahid Jaya • 28-29 November 2026
        </span>
        <h1 className="text-xl sm:text-2xl font-bold text-white drop-shadow-md tracking-tight">
          Himalaya Majore Isometric Room
        </h1>
        <p className="text-xs sm:text-sm text-gray-100 drop-shadow mt-1">
          Klik & geser untuk memutar • Scroll / cubit untuk zoom
        </p>
      </div>

      {/* Tombol Upload File oil_drum.glb di Kanan Atas */}
      <div className="fixed top-5 right-5 z-10 flex flex-col items-end gap-1.5">
        <label className="cursor-pointer bg-black/50 hover:bg-black/70 text-white text-xs sm:text-sm font-medium px-4 py-2 rounded-full backdrop-blur-md border border-white/25 shadow-lg transition flex items-center gap-2">
          <span>🛢️ Pilih File oil_drum.glb</span>
          <input
            type="file"
            accept=".glb,.gltf"
            onChange={handleFileUpload}
            className="hidden"
          />
        </label>
        <span className="text-[11px] text-white/90 bg-black/30 px-2.5 py-0.5 rounded-full backdrop-blur-sm">
          {drumStatus}
        </span>
      </div>

      {/* Loading Indicator */}
      {!isLoaded && (
        <div className="absolute inset-0 flex items-center justify-center z-20 bg-[#9e9e9e] text-white text-sm font-medium">
          Memuat Scene 3D...
        </div>
      )}

      {/* Tombol Interaktif Mode Pencahayaan */}
      <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-10 flex gap-2 bg-black/40 backdrop-blur-md px-3 py-2 rounded-full border border-white/20 shadow-lg">
        <button
          onClick={() => handleToggleMode(false)}
          className={`px-4 py-1.5 rounded-full text-xs sm:text-sm font-medium transition cursor-pointer ${
            !isNight
              ? 'bg-white text-gray-900 shadow'
              : 'text-white hover:bg-white/20'
          }`}
        >
          ☀️ Mode Siang
        </button>
        <button
          onClick={() => handleToggleMode(true)}
          className={`px-4 py-1.5 rounded-full text-xs sm:text-sm font-medium transition cursor-pointer ${
            isNight
              ? 'bg-indigo-500 text-white shadow'
              : 'text-white hover:bg-white/20'
          }`}
        >
          🌙 Mode Malam
        </button>
      </div>

      {/* Container Canvas Three.js */}
      <div ref={containerRef} className="w-full h-full block" />
    </main>
  );
}