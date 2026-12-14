// Hyper-Realistic 3D Viewport Engine for Arduino Uno R3 & Breadboard Workbench
// Color Palette & CAD Art Style exactly matching reference (media_1794627289844_4db23aac.jpg)

class Arduino3DWorkbench {
  constructor(containerId) {
    this.container = document.getElementById(containerId);
    this.scene = null;
    this.camera = null;
    this.renderer = null;
    this.controls = null;
    this.raycaster = new THREE.Raycaster();
    this.mouse = new THREE.Vector2();

    // 3D Groups
    this.boardGroup = null;
    this.breadboardGroup = null;
    this.componentsGroup = null;
    this.wiresGroup = null;

    this.activeLesson = null;
    this.animationFrameId = null;

    // Component meshes for dynamic animation
    this.ledMesh = null;
    this.ledLight = null;
    this.onLed = null;
    this.lLed = null;
    this.txLed = null;
    this.rxLed = null;
    this.potKnobMesh = null;
    this.potIsDragging = false;
    this.potCurrentAngle = 0; // 0 to 1023
    this.servoArmMesh = null;
    this.motorFanMesh = null;
    this.trafficLeds = { red: null, yellow: null, green: null };
    this.buttonMesh = null;

    // Pin 3D locations dictionary for wire routing & dynamic HUD callouts
    this.pinPositions = {};
    this.calloutTargets = {};

    this.init();
  }

  init() {
    if (!this.container) return;

    const width = this.container.clientWidth || 900;
    const height = this.container.clientHeight || 600;

    // 1. Scene & Warm Parchment Canvas Background (Transparent to show paper canvas & circuit traces)
    this.scene = new THREE.Scene();
    this.scene.background = null;

    // 2. Camera setup - Bold Hero Macro Perspective (aspect-aware for mobile & desktop)
    const aspect = width / (height || 1);
    const mobileScale = aspect < 1.25 ? Math.min(1.55, 1.25 / Math.max(0.65, aspect)) : 1.0;
    this.camera = new THREE.PerspectiveCamera(30, width / height, 0.1, 1000);
    this.camera.position.set(-1.0 * mobileScale, 24.5 * mobileScale, 26.8 * mobileScale);
    this.camera.lookAt(0.2, 0.8, -0.2);

    // 3. WebGL Renderer with High-Precision Soft Shadows & Filmic Tone Mapping
    try {
      this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
      this.renderer.setSize(width, height);
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2.5));
      this.renderer.shadowMap.enabled = true;
      this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      this.renderer.outputEncoding = THREE.sRGBEncoding;
      this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
      this.renderer.toneMappingExposure = 0.96;
      this.renderer.setClearColor(0x000000, 0);
      this.container.appendChild(this.renderer.domElement);
    } catch (e) {
      console.error("WebGL init failed:", e);
      return;
    }

    // 4. OrbitControls with smooth damping and gentle zoom speed
    if (typeof THREE.OrbitControls !== 'undefined') {
      this.controls = new THREE.OrbitControls(this.camera, this.renderer.domElement);
      this.controls.enableDamping = true;
      this.controls.dampingFactor = 0.08;
      this.controls.zoomSpeed = 0.4; // Gentle, slower, fine-grained zooming
      this.controls.maxPolarAngle = Math.PI / 2 - 0.06;
      this.controls.minDistance = 11;
      this.controls.maxDistance = 65;
      this.controls.target.set(0.2, 0.8, -0.2);
    }

    // 5. Studio Three-Point Lighting with Diffuse Penumbra Shadows
    this.setupLighting();

    // 6. Radiant Studio Environment Map (IBL for realistic specular metallic highlights)
    this.createStudioEnvironment();

    // 7. Workbench Surface Grid & Soft Contact Shadows
    this.setupWorkbenchTable();

    // 8. Groups
    this.boardGroup = new THREE.Group();
    this.breadboardGroup = new THREE.Group();
    this.componentsGroup = new THREE.Group();
    this.wiresGroup = new THREE.Group();

    this.scene.add(this.boardGroup);
    this.scene.add(this.breadboardGroup);
    this.scene.add(this.componentsGroup);
    this.scene.add(this.wiresGroup);

    // Build models matching reference
    this.buildArduinoUnoR3();
    this.buildBreadboard();

    // Setup Interactive Potentiometer Mouse Rotation
    this.setupPotentiometerInteraction();

    // Setup Keyboard Navigation
    this.setupKeyboardControls();

    // Resize listener
    window.addEventListener('resize', () => this.onWindowResize());

    // Start 60fps render loop
    this.animate();
  }

  // Convert sRGB hex color to Linear space for Three.js r128 PBR materials
  c(hex) {
    return new THREE.Color(hex).convertSRGBToLinear();
  }

  // Crisp CAD dark edge lines for angular / planar meshes
  addDarkEdges(mesh, thresholdAngle = 18, colorHex = 0x181d26, opacity = 0.52) {
    if (!mesh || !mesh.geometry) return null;
    const edges = new THREE.LineSegments(
      new THREE.EdgesGeometry(mesh.geometry, thresholdAngle),
      new THREE.LineBasicMaterial({
        color: this.c(colorHex),
        transparent: opacity < 1,
        opacity
      })
    );
    mesh.add(edges);
    return edges;
  }

  // Smooth inverted-hull CAD dark silhouette contour for closed smooth meshes
  addDarkSilhouette(mesh, thickness = 0.020, colorHex = 0x1c212c, opacity = 0.40) {
    if (!mesh || !mesh.geometry) return null;
    const outlineGeo = mesh.geometry.clone();
    const pos = outlineGeo.attributes.position;
    const norm = outlineGeo.attributes.normal;
    if (pos && norm) {
      for (let i = 0; i < pos.count; i++) {
        pos.setXYZ(
          i,
          pos.getX(i) + norm.getX(i) * thickness,
          pos.getY(i) + norm.getY(i) * thickness,
          pos.getZ(i) + norm.getZ(i) * thickness
        );
      }
      pos.needsUpdate = true;
    }
    const outlineMat = new THREE.MeshBasicMaterial({
      color: this.c(colorHex),
      side: THREE.BackSide,
      transparent: opacity < 1,
      opacity,
      depthWrite: false
    });
    const outlineMesh = new THREE.Mesh(outlineGeo, outlineMat);
    mesh.add(outlineMesh);
    return outlineMesh;
  }

  setupLighting() {
    // 1. Balanced warm hemisphere light for creamy editorial studio diffusion
    const hemiLight = new THREE.HemisphereLight(0xfff8ee, 0x9b8a74, 0.46);
    this.scene.add(hemiLight);

    // 2. Soft diffused Key Studio Light casting gentle penumbra shadows
    const keyLight = new THREE.DirectionalLight(0xfff7ec, 1.24);
    keyLight.position.set(-14, 42, -10);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.width = 2048;
    keyLight.shadow.mapSize.height = 2048;
    keyLight.shadow.radius = 4.2;
    keyLight.shadow.bias = -0.0003;
    keyLight.shadow.camera.near = 5;
    keyLight.shadow.camera.far = 95;
    keyLight.shadow.camera.left = -28;
    keyLight.shadow.camera.right = 28;
    keyLight.shadow.camera.top = 28;
    keyLight.shadow.camera.bottom = -28;
    this.scene.add(keyLight);

    // 3. Soft Cool Fill Light for gentle volumetric shading
    const fillLight = new THREE.DirectionalLight(0xaec6e4, 0.36);
    fillLight.position.set(24, 20, 24);
    this.scene.add(fillLight);

    // 4. Back Specular Rim Light to catch satin highlights on wires, LED glass & aluminum
    const rimLight = new THREE.DirectionalLight(0xfffaf2, 0.34);
    rimLight.position.set(-8, 22, -26);
    this.scene.add(rimLight);
  }

  // Procedural Rounded Rectangle Shape for Hyper-Realistic Extruded PCBs & Housings
  createRoundedRectShape(w, h, r) {
    const shape = new THREE.Shape();
    const x = -w * 0.5;
    const y = -h * 0.5;
    shape.moveTo(x + r, y);
    shape.lineTo(x + w - r, y);
    shape.quadraticCurveTo(x + w, y, x + w, y + r);
    shape.lineTo(x + w, y + h - r);
    shape.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    shape.lineTo(x + r, y + h);
    shape.quadraticCurveTo(x, y + h, x, y + h - r);
    shape.lineTo(x, y + r);
    shape.quadraticCurveTo(x, y, x + r, y);
    return shape;
  }

  // Brushed Stainless Steel / Anodized Aluminum Micro-Grain Map
  createBrushedMetalTexture() {
    if (this._brushedMetalTex) return this._brushedMetalTex;
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#808080';
    ctx.fillRect(0, 0, 256, 256);
    for (let y = 0; y < 256; y++) {
      const shade = 112 + Math.floor(Math.random() * 34);
      ctx.fillStyle = `rgb(${shade},${shade},${shade})`;
      ctx.fillRect(0, y, 256, 1);
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(2, 2);
    this._brushedMetalTex = tex;
    return tex;
  }

  // Matte Molded ABS / Epoxy Micro-Grain Texture for realistic polymer light scatter
  createPolymerGrainTexture() {
    if (this._polymerGrainTex) return this._polymerGrainTex;
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext('2d');
    const img = ctx.createImageData(256, 256);
    for (let i = 0; i < img.data.length; i += 4) {
      const v = 114 + Math.floor(Math.random() * 28);
      img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
      img.data[i + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(6, 6);
    this._polymerGrainTex = tex;
    return tex;
  }

  // Additive Optical LED Glow Sprite Texture
  createGlowSpriteTexture() {
    if (this._glowSpriteTex) return this._glowSpriteTex;
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 128;
    const ctx = canvas.getContext('2d');
    const g = ctx.createRadialGradient(64, 64, 4, 64, 64, 62);
    g.addColorStop(0, 'rgba(255, 255, 255, 1.0)');
    g.addColorStop(0.28, 'rgba(255, 160, 140, 0.55)');
    g.addColorStop(0.65, 'rgba(255, 60, 40, 0.14)');
    g.addColorStop(1, 'rgba(255, 0, 0, 0.0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
    this._glowSpriteTex = new THREE.CanvasTexture(canvas);
    return this._glowSpriteTex;
  }

  createStudioEnvironment() {
    if (!this.renderer || typeof THREE.PMREMGenerator === 'undefined') return;
    try {
      const pmrem = new THREE.PMREMGenerator(this.renderer);
      pmrem.compileEquirectangularShader();

      const envScene = new THREE.Scene();
      const skyGeo = new THREE.SphereGeometry(100, 32, 16);
      const skyMat = new THREE.MeshBasicMaterial({ color: this.c(0x4f5a70), side: THREE.BackSide });
      envScene.add(new THREE.Mesh(skyGeo, skyMat));

      // Opaque Gradient Studio Softbox Texture (Three.js r128 PMREMGenerator corrupts RGBE alpha if transparent:true!)
      const makeSoftboxTex = (innerHex, midHex) => {
        const c = document.createElement('canvas');
        c.width = 256;
        c.height = 256;
        const ctx = c.getContext('2d');
        ctx.fillStyle = '#4f5a70';
        ctx.fillRect(0, 0, 256, 256);
        const grad = ctx.createRadialGradient(128, 128, 12, 128, 128, 124);
        grad.addColorStop(0, innerHex);
        grad.addColorStop(0.55, midHex);
        grad.addColorStop(1, '#4f5a70');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, 256, 256);
        return new THREE.CanvasTexture(c);
      };

      const p1 = new THREE.Mesh(
        new THREE.PlaneGeometry(54, 54),
        new THREE.MeshBasicMaterial({ map: makeSoftboxTex('#fff7e8', '#b7aa9d'), side: THREE.DoubleSide })
      );
      p1.position.set(-48, 52, 42);
      p1.lookAt(0, 0, 0);
      envScene.add(p1);

      const p2 = new THREE.Mesh(
        new THREE.PlaneGeometry(46, 46),
        new THREE.MeshBasicMaterial({ map: makeSoftboxTex('#bfdbfe', '#6e8bb8'), side: THREE.DoubleSide })
      );
      p2.position.set(52, 34, -40);
      p2.lookAt(0, 0, 0);
      envScene.add(p2);

      const p3 = new THREE.Mesh(
        new THREE.PlaneGeometry(60, 18),
        new THREE.MeshBasicMaterial({ map: makeSoftboxTex('#ffffff', '#94a3b8'), side: THREE.DoubleSide })
      );
      p3.position.set(-12, 74, -18);
      p3.lookAt(0, 0, 0);
      envScene.add(p3);

      const envTex = pmrem.fromScene(envScene, 0.04).texture;
      this.scene.environment = envTex;
      pmrem.dispose();
    } catch (e) {
      console.warn("Studio environment setup skipped:", e);
    }
  }

  createContactShadowTexture() {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 512;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, 512, 512);

    const grad = ctx.createRadialGradient(256, 256, 36, 256, 256, 248);
    grad.addColorStop(0, 'rgba(62, 42, 24, 0.56)');
    grad.addColorStop(0.38, 'rgba(62, 42, 24, 0.28)');
    grad.addColorStop(0.74, 'rgba(62, 42, 24, 0.08)');
    grad.addColorStop(1, 'rgba(62, 42, 24, 0.0)');

    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 512);

    const tex = new THREE.CanvasTexture(canvas);
    return tex;
  }

  setupWorkbenchTable() {
    // 1. Soft Studio Shadow Receiver Ground Plane
    const shadowGeo = new THREE.PlaneGeometry(600, 600);
    const shadowMat = new THREE.ShadowMaterial({
      color: this.c(0x6b4c30),
      opacity: 0.28,
      depthWrite: false
    });
    const shadowMesh = new THREE.Mesh(shadowGeo, shadowMat);
    shadowMesh.rotation.x = -Math.PI / 2;
    shadowMesh.position.y = -0.01;
    shadowMesh.receiveShadow = true;
    shadowMesh.renderOrder = -1;
    this.scene.add(shadowMesh);

    // 2. Refined Anti-Aliased Paper Grid Plane with Smooth Radial Vignette
    const gridGeo = new THREE.PlaneGeometry(600, 600);
    const gridMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      extensions: { derivatives: true },
      uniforms: {
        color: { value: new THREE.Color('#d6c3a9') },
        cell: { value: 3.2 },
        center: { value: new THREE.Vector2(0, 0) },
        inner: { value: 20.0 },
        outer: { value: 58.0 },
        strength: { value: 0.68 }
      },
      vertexShader: `
        varying vec2 vPos;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vPos = wp.xz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform vec3 color;
        uniform float cell;
        uniform vec2 center;
        uniform float inner;
        uniform float outer;
        uniform float strength;
        varying vec2 vPos;
        void main() {
          vec2 g = abs(fract(vPos / cell - 0.5) - 0.5) / fwidth(vPos / cell);
          float line = 1.0 - min(min(g.x, g.y), 1.0);
          vec2 q = (vPos - center) / vec2(1.25, 1.0);
          float fade = 1.0 - smoothstep(inner, outer, length(q));
          float a = line * fade * strength;
          gl_FragColor = vec4(color, a);
        }
      `
    });
    const gridMesh = new THREE.Mesh(gridGeo, gridMat);
    gridMesh.rotation.x = -Math.PI / 2;
    gridMesh.position.y = 0.005;
    gridMesh.renderOrder = -2;
    this.scene.add(gridMesh);

    // 3. Subtle Soft Ground Contact Ambient Occlusion Under Boards
    const aoTex = this.createContactShadowTexture();
    const aoMat = new THREE.MeshBasicMaterial({
      map: aoTex,
      transparent: true,
      opacity: 0.75,
      depthWrite: false
    });

    const unoAo = new THREE.Mesh(new THREE.PlaneGeometry(17.5, 23.5), aoMat);
    unoAo.rotation.x = -Math.PI / 2;
    unoAo.position.set(-9.5, 0.008, 0.6);
    this.scene.add(unoAo);

    const bbAo = new THREE.Mesh(new THREE.PlaneGeometry(18.5, 25.5), aoMat);
    bbAo.rotation.x = -Math.PI / 2;
    bbAo.position.set(9.5, 0.008, 0.6);
    this.scene.add(bbAo);
  }

  // =========================================================================
  // HIGH-RESOLUTION PROCEDURAL SILKSCREEN CANVAS GENERATORS (2048 x 2048)
  // =========================================================================

    generateUnoTexture() {
    const canvas = document.createElement('canvas');
    canvas.width = 4096;
    canvas.height = 4096;
    const ctx = canvas.getContext('2d');

    // 1. Deep Luminous Italian Arduino Cobalt-Teal Blue Solder Mask (#244E91)
    ctx.fillStyle = '#244E91';
    ctx.fillRect(0, 0, 4096, 4096);

    // Subtle dark outer solder-mask border frame for crisp edge contrast
    ctx.strokeStyle = '#153060';
    ctx.lineWidth = 30;
    ctx.strokeRect(15, 15, 4066, 4066);

    // 2. Dark Copper Ground Pour Hatch Grid Pattern & Route Traces
    ctx.fillStyle = '#163366';
    for (let x = 0; x < 4096; x += 88) {
      ctx.fillRect(x, 0, 6, 4096);
    }
    for (let y = 0; y < 4096; y += 88) {
      ctx.fillRect(0, y, 4096, 6);
    }

    // Ground plane copper clearance zones
    ctx.fillStyle = '#1A3B73';
    ctx.fillRect(1560, 2040, 960, 1800); // IC socket zone
    ctx.fillRect(140, 360, 520, 3320);   // Digital headers zone
    ctx.fillRect(3380, 1120, 560, 2600); // Power & Analog zone

    // 3. Sub-surface Routed Copper Traces (Luminous sheen under solder mask)
    ctx.strokeStyle = '#4170C2';
    ctx.lineWidth = 11;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // Digital bus traces from IC to digital header
    for (let i = 0; i < 14; i++) {
      const startY = 2240 + i * 115;
      const endY = 880 + i * 166;
      ctx.beginPath();
      ctx.moveTo(1560, startY);
      ctx.lineTo(1100 - i * 20, startY);
      ctx.lineTo(820, endY);
      ctx.lineTo(580, endY);
      ctx.stroke();
    }

    // Analog bus traces from IC to analog header
    for (let i = 0; i < 6; i++) {
      const startY = 3200 + i * 90;
      const endY = 3010 + i * 166;
      ctx.beginPath();
      ctx.moveTo(2520, startY);
      ctx.lineTo(2950 + i * 24, startY);
      ctx.lineTo(3180, endY);
      ctx.lineTo(3480, endY);
      ctx.stroke();
    }

    // Dual 16 MHz Clock Traces to Crystal Pads
    ctx.strokeStyle = '#18477F';
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.moveTo(1560, 2380);
    ctx.lineTo(1520, 2260);
    ctx.lineTo(1520, 1260);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(1560, 2440);
    ctx.lineTo(1580, 2260);
    ctx.lineTo(1580, 1260);
    ctx.stroke();

    // Reset line trace from tactile switch to pin 1
    ctx.beginPath();
    ctx.moveTo(560, 1360);
    ctx.lineTo(880, 1360);
    ctx.lineTo(1560, 2160);
    ctx.stroke();

    // 4. Gold-Plated Mounting Holes with Precision Annular Rings & Clearance Relief
    const mountHoles = [
      { x: 380, y: 440 },    // Top-left near USB
      { x: 3560, y: 760 },   // Top-right near DC jack
      { x: 380, y: 3760 },   // Bottom-left
      { x: 3640, y: 3360 }   // Bottom-right
    ];
    mountHoles.forEach(h => {
      // Outer Gold Annular Ring with subtle gradient
      const goldGrad = ctx.createRadialGradient(h.x, h.y, 40, h.x, h.y, 144);
      goldGrad.addColorStop(0, '#F59E0B');
      goldGrad.addColorStop(0.7, '#D97706');
      goldGrad.addColorStop(1, '#B45309');

      ctx.beginPath();
      ctx.arc(h.x, h.y, 144, 0, Math.PI * 2);
      ctx.fillStyle = goldGrad;
      ctx.fill();

      // Solder Mask Clearance Ring
      ctx.beginPath();
      ctx.arc(h.x, h.y, 108, 0, Math.PI * 2);
      ctx.fillStyle = '#854D0E';
      ctx.fill();

      // Center Plated Through-Hole (Dark cavity void)
      ctx.beginPath();
      ctx.arc(h.x, h.y, 76, 0, Math.PI * 2);
      ctx.fillStyle = '#0F172A';
      ctx.fill();

      // Surrounding Via Stitching Pattern (6 gold vias)
      for (let v = 0; v < 6; v++) {
        const vAngle = (v * Math.PI * 2) / 6;
        const vx = h.x + Math.cos(vAngle) * 195;
        const vy = h.y + Math.sin(vAngle) * 195;
        ctx.beginPath();
        ctx.arc(vx, vy, 18, 0, Math.PI * 2);
        ctx.fillStyle = '#F59E0B';
        ctx.fill();
        ctx.beginPath();
        ctx.arc(vx, vy, 9, 0, Math.PI * 2);
        ctx.fillStyle = '#0F172A';
        ctx.fill();
      }
    });

    // 5. White Silkscreen Typography & Official Vector Graphics (#FFFFFF)
    const logoX = 2880;
    const logoY = 1950;
    const logoR = 92;

    // Official Arduino Teal Disc with Infinity Loop
    ctx.beginPath();
    ctx.arc(logoX, logoY, logoR, 0, Math.PI * 2);
    ctx.fillStyle = '#00878F';
    ctx.fill();
    ctx.lineWidth = 7;
    ctx.strokeStyle = '#FFFFFF';
    ctx.stroke();

    // White infinity loop (- +) inside the teal disc
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 11;
    ctx.beginPath();
    ctx.arc(logoX - 32, logoY, 28, 0, Math.PI * 2);
    ctx.arc(logoX + 32, logoY, 28, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold 36px monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('-', logoX - 32, logoY - 2);
    ctx.fillText('+', logoX + 32, logoY - 2);

    // Brand Name: ARDUINO
    ctx.font = 'bold 96px Inter, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText('ARDUINO', logoX, 2116);

    // Model Badge: UNO in rounded box
    ctx.font = '900 156px Inter, -apple-system, sans-serif';
    ctx.fillText('UNO', logoX, 2280);

    ctx.lineWidth = 12;
    ctx.strokeStyle = '#FFFFFF';
    if (ctx.roundRect) {
      ctx.beginPath();
      ctx.roundRect(logoX - 230, 2152, 460, 152, 20);
      ctx.stroke();
    } else {
      ctx.strokeRect(logoX - 230, 2152, 460, 152);
    }

    // Origin Stamp & Hardware Architecture
    ctx.font = 'bold 40px Inter, sans-serif';
    ctx.fillStyle = '#E2E8F0';
    ctx.fillText('MADE IN ITALY', logoX, 2368);
    ctx.font = 'bold 26px monospace';
    ctx.fillStyle = '#94A3B8';
    ctx.fillText('ATMEGA328P', logoX, 2410);

    // 6. Digital Header Silkscreen Labels (Left Edge)
    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold 88px monospace';
    ctx.textAlign = 'left';
    ctx.fillText('DIGITAL (PWM ~)', 560, 350);

    const digPins = [
      'SCL', 'SDA', 'AREF', 'GND',
      '13', '12', '~11', '~10', '~9', '8',
      '7', '~6', '~5', '4', '~3', '2', 'TX>1', 'RX<0'
    ];
    ctx.font = 'bold 76px monospace';
    digPins.forEach((pin, idx) => {
      const y = 540 + idx * 166;
      ctx.fillText(pin, 540, y);
      ctx.fillRect(450, y - 36, 44, 18);
    });

    // 7. Power Header Silkscreen Labels (Right Edge Top)
    ctx.textAlign = 'right';
    ctx.font = 'bold 88px monospace';
    ctx.fillText('POWER', 3360, 1300);

    const pwrPins = ['IOREF', 'RESET', '3.3V', '5V', 'GND', 'GND', 'VIN'];
    ctx.font = 'bold 76px monospace';
    pwrPins.forEach((pin, idx) => {
      const y = 1480 + idx * 166;
      ctx.fillText(pin, 3360, y);
      ctx.fillRect(3430, y - 36, 44, 18);
    });

    // 8. Analog Header Silkscreen Labels (Right Edge Bottom)
    ctx.font = 'bold 88px monospace';
    ctx.fillText('ANALOG IN', 3360, 2840);

    const anaPins = ['A0', 'A1', 'A2', 'A3', 'A4', 'A5'];
    ctx.font = 'bold 80px monospace';
    anaPins.forEach((pin, idx) => {
      const y = 3010 + idx * 166;
      ctx.fillText(pin, 3360, y);
      ctx.fillRect(3430, y - 36, 44, 18);
    });

    // 9. SMD Status LEDs Silkscreen Labels (L, TX, RX, ON)
    ctx.textAlign = 'left';
    ctx.font = 'bold 72px sans-serif';
    ctx.fillText('L', 1280, 1780);
    ctx.fillText('TX', 1280, 1940);
    ctx.fillText('RX', 1280, 2100);
    ctx.fillText('ON', 1280, 2260);

    // 10. ATmega328P IC Silkscreen Footprint Box & Pin 1 Semicircle
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 10;
    ctx.strokeRect(1680, 2160, 720, 1600);
    ctx.beginPath();
    ctx.arc(2040, 2160, 84, 0, Math.PI);
    ctx.stroke();

    // Pin 1 Indexing Dot
    ctx.beginPath();
    ctx.arc(1760, 2250, 28, 0, Math.PI * 2);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();

    // 11. Footprint Outlines for USB, DC, Reset, and Crystal
    ctx.lineWidth = 12;
    ctx.strokeRect(200, 120, 960, 760);  // USB Type-B jack
    ctx.strokeRect(2880, 120, 960, 920); // DC Power Jack
    ctx.lineWidth = 10;
    ctx.strokeRect(320, 1040, 440, 440); // Reset button
    ctx.fillText('RESET', 330, 1560);

    // Crystal oval outline (aligned directly under 3D HC-49/S crystal at X=1520, Y=1126)
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.ellipse(1520, 1126, 130, 280, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.font = 'bold 42px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('16.000', 1520, 1136);

    const texture = new THREE.CanvasTexture(canvas);
    texture.anisotropy = 16;
    texture.encoding = THREE.sRGBEncoding;
    if ('colorSpace' in texture) texture.colorSpace = THREE.SRGBColorSpace;
    texture.generateMipmaps = true;
    texture.minFilter = THREE.LinearMipmapLinearFilter;
    texture.magFilter = THREE.LinearFilter;
    texture.needsUpdate = true;
    return texture;
  }

  generateBreadboardTexture() {
    const canvas = document.createElement('canvas');
    canvas.width = 4096;
    canvas.height = 4096;
    const ctx = canvas.getContext('2d');

    // 1. Silky Warm Ivory ABS Plastic Base (#EDE7DA)
    ctx.fillStyle = '#EDE7DA';
    ctx.fillRect(0, 0, 4096, 4096);

    // Refined beveled outer border frame
    ctx.strokeStyle = '#565E6E';
    ctx.lineWidth = 20;
    ctx.strokeRect(16, 16, 4064, 4064);

    ctx.strokeStyle = '#BDB4A0';
    ctx.lineWidth = 10;
    ctx.strokeRect(46, 46, 4004, 4004);

    // 2. Smooth 3D Recessed Center DIP Divider Trench
    ctx.fillStyle = '#6D6557';
    ctx.fillRect(1972, 72, 152, 3952);
    ctx.fillStyle = '#232730';
    ctx.fillRect(2012, 72, 72, 3952);
    ctx.fillStyle = '#F7F4ED';
    ctx.fillRect(2108, 72, 10, 3952);

    // 3. Power Bus Rails (Crisp Vermilion Red #C83E31 and Royal Blue #2D63C8)
    // Left Power Bus
    ctx.fillStyle = '#C83E31';
    ctx.fillRect(144, 120, 26, 3856); // Outer Red Line (+)
    ctx.fillStyle = '#2D63C8';
    ctx.fillRect(490, 120, 26, 3856); // Inner Blue Line (-)

    // Right Power Bus
    ctx.fillStyle = '#2D63C8';
    ctx.fillRect(3580, 120, 26, 3856); // Inner Blue Line (-)
    ctx.fillStyle = '#C83E31';
    ctx.fillRect(3926, 120, 26, 3856); // Outer Red Line (+)

    // Clean Plus (+) and Minus (-) Polarity Symbols at Top, Middle & Bottom
    ctx.font = '900 132px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    [210, 1380, 2560, 3930].forEach(y => {
      ctx.fillStyle = '#C83E31';
      ctx.fillText('+', 158, y);
      ctx.fillText('+', 3940, y);

      ctx.fillStyle = '#2D63C8';
      ctx.fillText('−', 504, y);
      ctx.fillText('−', 3594, y);
    });

    // 4. Column Letter Headers (a b c d e | f g h i j) - Technical Slate #334155
    const colXLeft = [820, 1040, 1260, 1480, 1700];
    const colXRight = [2396, 2616, 2836, 3056, 3276];
    const colLetters = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j'];

    ctx.font = 'bold 84px "Inter", -apple-system, sans-serif';
    ctx.fillStyle = '#334155';

    colXLeft.forEach((x, i) => {
      ctx.fillText(colLetters[i], x, 192);
      ctx.fillText(colLetters[i], x, 3920);
    });
    colXRight.forEach((x, i) => {
      ctx.fillText(colLetters[i + 5], x, 192);
      ctx.fillText(colLetters[i + 5], x, 3920);
    });

    // 5. 30 Rows of Refined Precision Solderless Breadboard Sockets
    for (let r = 0; r < 30; r++) {
      const y = 320 + r * 118;

      // Row Numbers on Outer Margins (Beside Col 'a' and Col 'j')
      if ((r + 1) % 5 === 0 || r === 0) {
        ctx.fillStyle = '#475569';
        ctx.font = 'bold 68px "JetBrains Mono", monospace';
        ctx.textAlign = 'right';
        ctx.fillText(String(r + 1), 690, y + 24);
        ctx.textAlign = 'left';
        ctx.fillText(String(r + 1), 3410, y + 24);
      }

      // 10 Terminal Holes per Row + 4 Power Bus Holes
      const allHoles = [
        270, 430,          // Left power bus (+, -)
        ...colXLeft,       // Columns a..e
        ...colXRight,      // Columns f..j
        3666, 3826         // Right power bus (-, +)
      ];

      allHoles.forEach(hx => {
        // 1. Soft beveled outer recess
        ctx.fillStyle = '#D5CCB8';
        ctx.fillRect(hx - 24, y - 24, 48, 48);

        // 2. Refined dark socket cavity (neat precision size)
        ctx.fillStyle = '#1D222B';
        ctx.fillRect(hx - 17, y - 17, 34, 34);

        // 3. Recessed metallic leaf spring contact
        ctx.fillStyle = '#7A8699';
        ctx.fillRect(hx - 8, y - 5, 16, 10);
        ctx.fillStyle = '#B8C2D1';
        ctx.fillRect(hx - 6, y - 4, 12, 3);

        // 4. Crisp center pin void
        ctx.fillStyle = '#0D1016';
        ctx.fillRect(hx - 4, y - 7, 8, 14);
      });
    }

    const texture = new THREE.CanvasTexture(canvas);
    texture.anisotropy = 16;
    texture.encoding = THREE.sRGBEncoding;
    if ('colorSpace' in texture) texture.colorSpace = THREE.SRGBColorSpace;
    texture.generateMipmaps = true;
    texture.minFilter = THREE.LinearMipmapLinearFilter;
    texture.magFilter = THREE.LinearFilter;
    texture.needsUpdate = true;
    return texture;
  }

  // =========================================================================
  // ARDUINO UNO R3 MODEL (Exact Colors & PBR Realism)
  // =========================================================================

  buildArduinoUnoR3() {
    this.boardGroup.position.set(-9.5, 0.35, 0);
    const brushedMetal = this.createBrushedMetalTexture();
    const polymerGrain = this.createPolymerGrainTexture();

    // 0. Molded Rubber Standoff Feet Under Mounting Holes
    const footMat = new THREE.MeshStandardMaterial({ color: this.c(0x2d323e), roughness: 0.8, bumpMap: polymerGrain, bumpScale: 0.01 });
    const footGeo = new THREE.CylinderGeometry(0.55, 0.60, 0.35, 20);
    [
      { x: -5.7, z: -8.0 },
      { x: 5.4, z: -6.8 },
      { x: -5.7, z: 8.5 },
      { x: 5.7, z: 6.8 }
    ].forEach(pos => {
      const foot = new THREE.Mesh(footGeo, footMat);
      foot.position.set(pos.x, -0.175, pos.z);
      foot.castShadow = true;
      this.boardGroup.add(foot);
    });

    // 1. Rounded-Corner Beveled FR-4 PCB Core
    const pcbBodyMat = new THREE.MeshStandardMaterial({
      color: this.c(0x2e333e),
      roughness: 0.58,
      metalness: 0.05,
      bumpMap: polymerGrain,
      bumpScale: 0.015
    });

    const pcbShape = this.createRoundedRectShape(13.84, 19.84, 0.42);
    const pcbGeo = new THREE.ExtrudeGeometry(pcbShape, {
      depth: 0.46,
      bevelEnabled: true,
      bevelThickness: 0.07,
      bevelSize: 0.08,
      bevelSegments: 3
    });
    pcbGeo.rotateX(Math.PI / 2);
    const pcb = new THREE.Mesh(pcbGeo, pcbBodyMat);
    pcb.position.y = 0.53; // Top bevel reaches y = 0.60
    pcb.castShadow = true;
    pcb.receiveShadow = true;
    this.boardGroup.add(pcb);

    // 2. Satin Solder Mask Silkscreen Top Plate with Fiberglass Micro-Grain
    const unoTexture = this.generateUnoTexture();
    const pcbTopMat = new THREE.MeshStandardMaterial({
      map: unoTexture,
      roughness: 0.34,
      metalness: 0.07,
      bumpMap: polymerGrain,
      bumpScale: 0.008
    });

    const silkShape = this.createRoundedRectShape(13.94, 19.94, 0.40);
    const silkGeo = new THREE.ShapeGeometry(silkShape, 8);
    // Map planar UV coordinates (0..1 across [-7..7, -10..10])
    const posAttr = silkGeo.attributes.position;
    const uvAttr = silkGeo.attributes.uv;
    for (let i = 0; i < posAttr.count; i++) {
      uvAttr.setXY(i, (posAttr.getX(i) + 7.0) / 14.0, (posAttr.getY(i) + 10.0) / 20.0);
    }
    uvAttr.needsUpdate = true;

    const silkscreenPlate = new THREE.Mesh(silkGeo, pcbTopMat);
    silkscreenPlate.rotation.x = -Math.PI / 2;
    silkscreenPlate.position.y = 0.604;
    silkscreenPlate.receiveShadow = true;
    this.boardGroup.add(silkscreenPlate);

    // 3. USB Type-B Port - Beveled Brushed Stainless Steel with Crimped Collar, Detents & Solder Legs
    const usbGroup = new THREE.Group();
    usbGroup.position.set(-4.5, 1.7, -8.6);

    const usbMat = new THREE.MeshStandardMaterial({
      color: this.c(0xc6cbd4),
      roughness: 0.22,
      metalness: 0.86,
      bumpMap: brushedMetal,
      bumpScale: 0.014
    });

    const usbShape = this.createRoundedRectShape(3.44, 2.84, 0.28);
    const usbGeo = new THREE.ExtrudeGeometry(usbShape, {
      depth: 3.84,
      bevelEnabled: true,
      bevelThickness: 0.08,
      bevelSize: 0.08,
      bevelSegments: 3
    });
    usbGeo.translate(0, 0, -1.92);
    const usbShell = new THREE.Mesh(usbGeo, usbMat);
    usbShell.castShadow = true;
    usbShell.receiveShadow = true;
    usbGroup.add(usbShell);

    // Crimped Metal Stamping Seam & Front Port Rim
    const seamMat = new THREE.MeshStandardMaterial({ color: this.c(0x7d8491), roughness: 0.35, metalness: 0.8 });
    const topSeam = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.03, 3.8), seamMat);
    topSeam.position.set(0, 1.505, 0);
    usbGroup.add(topSeam);

    // Top Spring Latch Detents
    const latchDetentMat = new THREE.MeshStandardMaterial({ color: this.c(0x4b5260), roughness: 0.4, metalness: 0.6 });
    [-0.75, 0.75].forEach(lx => {
      const detent = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.10, 0.85), latchDetentMat);
      detent.position.set(lx, 1.50, -0.55);
      usbGroup.add(detent);
    });

    // PCB Mounting Solder Lugs on Left & Right Base of USB Port
    const solderMat = new THREE.MeshStandardMaterial({ color: this.c(0xd5dbe5), metalness: 0.9, roughness: 0.18 });
    [-1.82, 1.82].forEach(sx => {
      const lug = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.26, 0.36, 12), solderMat);
      lug.position.set(sx, -1.0, 0.2);
      usbGroup.add(lug);
    });

    // Flush Recessed Dark Interior Cavity (#191D26)
    const cavityMat = new THREE.MeshStandardMaterial({ color: this.c(0x191d26), roughness: 0.9 });
    const cavity = new THREE.Mesh(new THREE.BoxGeometry(2.65, 2.05, 0.42), cavityMat);
    cavity.position.set(0, 0, -1.80);
    usbGroup.add(cavity);

    const tongueMat = new THREE.MeshStandardMaterial({ color: this.c(0xe2e8f0), roughness: 0.4 });
    const tongue = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.35, 1.4), tongueMat);
    tongue.position.set(0, -0.25, -1.25);
    usbGroup.add(tongue);

    const goldContactMat = new THREE.MeshStandardMaterial({ color: this.c(0xd4af37), metalness: 0.92, roughness: 0.14 });
    [-0.6, -0.2, 0.2, 0.6].forEach(px => {
      const pin = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.06, 1.0), goldContactMat);
      pin.position.set(px, -0.06, -1.25);
      usbGroup.add(pin);
    });

    this.boardGroup.add(usbGroup);

    // 4. DC Power Barrel Jack - Beveled Molded Polymer (#323845) with Stepped Collar & Spring Contact
    const dcGroup = new THREE.Group();
    dcGroup.position.set(4.5, 1.6, -8.4);

    const dcMat = new THREE.MeshStandardMaterial({
      color: this.c(0x323845),
      roughness: 0.52,
      bumpMap: polymerGrain,
      bumpScale: 0.015
    });
    const dcShape = this.createRoundedRectShape(3.08, 2.68, 0.16);
    const dcGeo = new THREE.ExtrudeGeometry(dcShape, {
      depth: 4.24,
      bevelEnabled: true,
      bevelThickness: 0.07,
      bevelSize: 0.07,
      bevelSegments: 2
    });
    dcGeo.translate(0, 0, -2.12);
    const dcBody = new THREE.Mesh(dcGeo, dcMat);
    dcBody.castShadow = true;
    dcGroup.add(dcBody);

    const barrelCollar = new THREE.Mesh(
      new THREE.CylinderGeometry(1.26, 1.26, 0.46, 28),
      new THREE.MeshStandardMaterial({ color: this.c(0x282d38), roughness: 0.50, bumpMap: polymerGrain, bumpScale: 0.01 })
    );
    barrelCollar.rotation.x = Math.PI / 2;
    barrelCollar.position.set(0, 0, -2.18);
    dcGroup.add(barrelCollar);

    const barrelHole = new THREE.Mesh(
      new THREE.CylinderGeometry(0.95, 0.95, 0.50, 28),
      new THREE.MeshStandardMaterial({ color: this.c(0x0c0e14), roughness: 0.92 })
    );
    barrelHole.rotation.x = Math.PI / 2;
    barrelHole.position.set(0, 0, -2.20);
    dcGroup.add(barrelHole);

    const pinCenter = new THREE.Mesh(
      new THREE.CylinderGeometry(0.24, 0.24, 1.6, 16),
      new THREE.MeshStandardMaterial({ color: this.c(0xd4af37), metalness: 0.88, roughness: 0.18 })
    );
    pinCenter.rotation.x = Math.PI / 2;
    pinCenter.position.set(0, 0, -1.6);
    dcGroup.add(pinCenter);

    this.boardGroup.add(dcGroup);

    // 5. ATmega328P DIP-28 IC in Dual-Wipe Socket - Chamfered Molded Epoxy & Bent Shoulder Leads
    const icGroup = new THREE.Group();
    icGroup.position.set(0.5, 0.6, 3.0);

    const socketMat = new THREE.MeshStandardMaterial({
      color: this.c(0x242934),
      roughness: 0.68,
      bumpMap: polymerGrain,
      bumpScale: 0.012
    });
    const socket = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.44, 9.4), socketMat);
    socket.position.y = 0.22;
    this.addDarkEdges(socket, 18, 0x12151c, 0.45);
    icGroup.add(socket);

    const icMat = new THREE.MeshStandardMaterial({
      color: this.c(0x323946),
      roughness: 0.48,
      bumpMap: polymerGrain,
      bumpScale: 0.012
    });
    const icShape = this.createRoundedRectShape(2.26, 8.86, 0.08);
    const icGeo = new THREE.ExtrudeGeometry(icShape, {
      depth: 0.60,
      bevelEnabled: true,
      bevelThickness: 0.08,
      bevelSize: 0.08,
      bevelSegments: 2
    });
    icGeo.rotateX(Math.PI / 2);
    const ic = new THREE.Mesh(icGeo, icMat);
    ic.position.y = 0.96; // top face reaches y = 1.04
    ic.castShadow = true;
    icGroup.add(ic);

    const notch = new THREE.Mesh(
      new THREE.CylinderGeometry(0.35, 0.35, 0.06, 16, 1, false, 0, Math.PI),
      new THREE.MeshStandardMaterial({ color: this.c(0x161a22), roughness: 0.8 })
    );
    notch.position.set(0, 1.03, -4.25);
    icGroup.add(notch);

    // Mold Ejector Pin Indents at both ends + Pin 1 Dot
    [[-0.75, -3.95], [0, -3.55], [0, 3.55]].forEach(([dx, dz]) => {
      const dimple = new THREE.Mesh(
        new THREE.CylinderGeometry(dx ? 0.12 : 0.24, dx ? 0.12 : 0.24, 0.04, 14),
        new THREE.MeshStandardMaterial({ color: this.c(0x1c212b), roughness: 0.7 })
      );
      dimple.position.set(dx, 1.035, dz);
      icGroup.add(dimple);
    });

    // Laser-etched text label on top of IC
    const icLabelCanvas = document.createElement('canvas');
    icLabelCanvas.width = 256;
    icLabelCanvas.height = 1024;
    const ictx = icLabelCanvas.getContext('2d');
    ictx.clearRect(0, 0, 256, 1024);
    ictx.save();
    ictx.translate(128, 512);
    ictx.rotate(-Math.PI / 2);
    ictx.fillStyle = '#F1F5F9';
    ictx.font = 'bold 68px monospace';
    ictx.textAlign = 'center';
    ictx.fillText('ATMEGA328P-PU', 0, 4);
    ictx.font = 'bold 40px monospace';
    ictx.fillStyle = '#CBD5E1';
    ictx.fillText('ATMEL  2248', 0, 52);
    ictx.restore();

    const icLabelTex = new THREE.CanvasTexture(icLabelCanvas);
    const icLabelMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(1.8, 7.2),
      new THREE.MeshStandardMaterial({
        map: icLabelTex,
        transparent: true,
        depthWrite: false,
        roughness: 0.6,
        metalness: 0.05
      })
    );
    icLabelMesh.rotation.x = -Math.PI / 2;
    icLabelMesh.position.set(0, 1.048, 0);
    icGroup.add(icLabelMesh);

    // Realistic Stamped DIP-28 Dual-Wipe Pins (wide upper shoulder tapering into socket)
    const pinMat = new THREE.MeshStandardMaterial({ color: this.c(0xb4bcc8), metalness: 0.88, roughness: 0.18 });
    for (let i = -4.0; i <= 4.0; i += 0.62) {
      [-1, 1].forEach(side => {
        const shoulder = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.12, 0.28), pinMat);
        shoulder.position.set(side * 1.18, 0.65, i);
        icGroup.add(shoulder);

        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.56, 0.18), pinMat);
        leg.position.set(side * 1.32, 0.36, i);
        icGroup.add(leg);
      });
    }
    this.boardGroup.add(icGroup);

    // 6. 16 MHz Chrome Canister Crystal (HC-49/S) - Seamless Beveled Stadium Extrusion
    const oscGroup = new THREE.Group();
    oscGroup.position.set(-1.8, 0.95, -4.5);

    const spacer = new THREE.Mesh(
      new THREE.BoxGeometry(1.0, 0.14, 2.8),
      new THREE.MeshStandardMaterial({ color: this.c(0x282d38), roughness: 0.85 })
    );
    spacer.position.y = -0.3;
    oscGroup.add(spacer);

    const xtalShape = new THREE.Shape();
    xtalShape.absarc(0, -0.9, 0.44, Math.PI, 0, false);
    xtalShape.lineTo(0.44, 0.9);
    xtalShape.absarc(0, 0.9, 0.44, 0, Math.PI, false);
    xtalShape.closePath();

    const xtalGeo = new THREE.ExtrudeGeometry(xtalShape, {
      depth: 0.54,
      bevelEnabled: true,
      bevelThickness: 0.08,
      bevelSize: 0.06,
      bevelSegments: 3
    });
    xtalGeo.rotateX(Math.PI / 2);

    const oscMat = new THREE.MeshStandardMaterial({
      color: this.c(0xcdd3dc),
      metalness: 0.90,
      roughness: 0.16,
      bumpMap: brushedMetal,
      bumpScale: 0.01
    });
    const oscCan = new THREE.Mesh(xtalGeo, oscMat);
    oscCan.position.y = 0.28;
    oscCan.castShadow = true;
    oscGroup.add(oscCan);

    // Base crimp flange ring
    const flangeGeo = new THREE.ExtrudeGeometry(xtalShape, {
      depth: 0.08,
      bevelEnabled: true,
      bevelThickness: 0.02,
      bevelSize: 0.09,
      bevelSegments: 1
    });
    flangeGeo.rotateX(Math.PI / 2);
    const oscFlange = new THREE.Mesh(flangeGeo, oscMat);
    oscFlange.position.y = -0.22;
    oscGroup.add(oscFlange);

    const xtalCanvas = document.createElement('canvas');
    xtalCanvas.width = 128;
    xtalCanvas.height = 256;
    const xctx = xtalCanvas.getContext('2d');
    xctx.clearRect(0, 0, 128, 256);
    xctx.save();
    xctx.translate(64, 128);
    xctx.rotate(-Math.PI / 2);
    xctx.fillStyle = '#334155';
    xctx.font = 'bold 44px monospace';
    xctx.textAlign = 'center';
    xctx.textBaseline = 'middle';
    xctx.fillText('16.000', 0, 0);
    xctx.restore();
    const xtalLabel = new THREE.Mesh(
      new THREE.PlaneGeometry(0.75, 1.9),
      new THREE.MeshStandardMaterial({ map: new THREE.CanvasTexture(xtalCanvas), transparent: true, depthWrite: false })
    );
    xtalLabel.rotation.x = -Math.PI / 2;
    xtalLabel.position.set(0, 0.37, 0);
    oscGroup.add(xtalLabel);

    this.boardGroup.add(oscGroup);

    // 7. Authentic Uno R3 SMD Aluminum Electrolytic Capacitors (47µF 25V)
    const capTopCanvas = document.createElement('canvas');
    capTopCanvas.width = 256;
    capTopCanvas.height = 256;
    const cctx = capTopCanvas.getContext('2d');
    const cGrad = cctx.createRadialGradient(128, 128, 8, 128, 128, 128);
    cGrad.addColorStop(0, '#E2E6ED');
    cGrad.addColorStop(0.55, '#C4CBD6');
    cGrad.addColorStop(1, '#AEB6C2');
    cctx.fillStyle = cGrad;
    cctx.fillRect(0, 0, 256, 256);
    // Authentic Black Polarity Half-Moon Sector on SMD Cap Top
    cctx.fillStyle = '#1E232D';
    cctx.beginPath();
    cctx.arc(128, 128, 126, -Math.PI * 0.38, Math.PI * 0.38);
    cctx.closePath();
    cctx.fill();
    // Crisp Printed Rating Markings
    cctx.fillStyle = '#1E232D';
    cctx.font = 'bold 46px monospace';
    cctx.textAlign = 'center';
    cctx.fillText('47', 90, 118);
    cctx.font = 'bold 34px monospace';
    cctx.fillText('25V', 88, 158);
    const capTopTex = new THREE.CanvasTexture(capTopCanvas);
    capTopTex.encoding = THREE.sRGBEncoding;

    const buildCapacitor = (cx, cz) => {
      const capGrp = new THREE.Group();
      capGrp.position.set(cx, 0.62, cz);

      // Chamfered Black SMD Plastic Base Pedestal
      const baseShape = this.createRoundedRectShape(1.86, 1.86, 0.22);
      const baseGeo = new THREE.ExtrudeGeometry(baseShape, {
        depth: 0.22,
        bevelEnabled: true,
        bevelThickness: 0.05,
        bevelSize: 0.05,
        bevelSegments: 2
      });
      baseGeo.rotateX(Math.PI / 2);
      const basePedestal = new THREE.Mesh(
        baseGeo,
        new THREE.MeshStandardMaterial({ color: this.c(0x252a34), roughness: 0.6, bumpMap: polymerGrain, bumpScale: 0.01 })
      );
      basePedestal.position.y = 0.22;
      basePedestal.castShadow = true;
      capGrp.add(basePedestal);

      // Brushed Aluminum Cylinder Body with Upper Crimped Neck Groove
      const alumMat = new THREE.MeshStandardMaterial({
        color: this.c(0xcdd3dc),
        metalness: 0.88,
        roughness: 0.20,
        bumpMap: brushedMetal,
        bumpScale: 0.01
      });
      const canPts = [
        new THREE.Vector2(0, 0),
        new THREE.Vector2(0.84, 0),
        new THREE.Vector2(0.84, 1.12),
        new THREE.Vector2(0.76, 1.22),
        new THREE.Vector2(0.84, 1.32),
        new THREE.Vector2(0.84, 1.48),
        new THREE.Vector2(0.78, 1.54),
        new THREE.Vector2(0, 1.54)
      ];
      const canMesh = new THREE.Mesh(new THREE.LatheGeometry(canPts, 36), alumMat);
      canMesh.position.y = 0.22;
      canMesh.castShadow = true;
      capGrp.add(canMesh);

      // Spun Radial Cap Top with Black Polarity Marking
      const topCap = new THREE.Mesh(
        new THREE.CircleGeometry(0.78, 36),
        new THREE.MeshStandardMaterial({ map: capTopTex, metalness: 0.65, roughness: 0.26 })
      );
      topCap.rotation.x = -Math.PI / 2;
      topCap.position.y = 1.765;
      capGrp.add(topCap);

      return capGrp;
    };

    this.boardGroup.add(buildCapacitor(2.0, -4.8));
    this.boardGroup.add(buildCapacitor(2.0, -2.5));

    // 8. 5V Voltage Regulator (SOT-223 / DPAK) with Copper Tab & Curved Gull-Wing Leads
    const vreg = new THREE.Mesh(
      new THREE.BoxGeometry(1.6, 0.52, 1.55),
      new THREE.MeshStandardMaterial({ color: this.c(0x282d38), roughness: 0.55, bumpMap: polymerGrain, bumpScale: 0.01 })
    );
    vreg.position.set(4.5, 0.86, -4.5);
    vreg.castShadow = true;
    this.boardGroup.add(vreg);

    const vregTab = new THREE.Mesh(
      new THREE.BoxGeometry(1.4, 0.16, 0.65),
      new THREE.MeshStandardMaterial({ color: this.c(0xc2c8d2), metalness: 0.88, roughness: 0.18 })
    );
    vregTab.position.set(4.5, 0.96, -5.45);
    this.boardGroup.add(vregTab);

    const vregLeadMat = new THREE.MeshStandardMaterial({ color: this.c(0xc8d0dc), metalness: 0.90, roughness: 0.16 });
    [-0.48, 0, 0.48].forEach(ox => {
      const lCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(4.5 + ox, 0.84, -3.72),
        new THREE.Vector3(4.5 + ox, 0.78, -3.52),
        new THREE.Vector3(4.5 + ox, 0.64, -3.40),
        new THREE.Vector3(4.5 + ox, 0.63, -3.22)
      ]);
      const lead = new THREE.Mesh(new THREE.TubeGeometry(lCurve, 12, 0.08, 8, false), vregLeadMat);
      this.boardGroup.add(lead);
    });

    // 9. Reset Tactile Pushbutton - Beveled Chrome Housing, 4 Corner Solder Pads & Glossy Red Actuator
    const resetGrp = new THREE.Group();
    resetGrp.position.set(-5.2, 0.60, -4.5);

    const btnHousingShape = this.createRoundedRectShape(1.36, 1.36, 0.18);
    const btnHousingGeo = new THREE.ExtrudeGeometry(btnHousingShape, {
      depth: 0.48,
      bevelEnabled: true,
      bevelThickness: 0.06,
      bevelSize: 0.06,
      bevelSegments: 2
    });
    btnHousingGeo.rotateX(Math.PI / 2);
    const btnBase = new THREE.Mesh(
      btnHousingGeo,
      new THREE.MeshStandardMaterial({ color: this.c(0xc2c8d2), metalness: 0.82, roughness: 0.24, bumpMap: brushedMetal, bumpScale: 0.01 })
    );
    btnBase.position.y = 0.56;
    btnBase.castShadow = true;
    resetGrp.add(btnBase);

    [[-0.72, -0.58], [-0.72, 0.58], [0.72, -0.58], [0.72, 0.58]].forEach(([px, pz]) => {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.14, 0.22), vregLeadMat);
      leg.position.set(px, 0.08, pz);
      resetGrp.add(leg);
    });

    const btnCollar = new THREE.Mesh(
      new THREE.CylinderGeometry(0.54, 0.56, 0.10, 24),
      new THREE.MeshStandardMaterial({ color: this.c(0x282d38), roughness: 0.6 })
    );
    btnCollar.position.y = 0.64;
    resetGrp.add(btnCollar);

    const btnCap = new THREE.Mesh(
      new THREE.CylinderGeometry(0.40, 0.42, 0.44, 24),
      new THREE.MeshStandardMaterial({ color: this.c(0xd12626), roughness: 0.22 })
    );
    btnCap.position.set(-5.2, 1.35, -4.5);
    btnCap.name = "ArduinoResetButton";
    this.resetButtonMesh = btnCap;
    this.boardGroup.add(resetGrp);
    this.boardGroup.add(btnCap);

    // 10. ATmega16U2 USB SMD Chip with Perimeter Gull-Wing Leads
    const u2Mat = new THREE.MeshStandardMaterial({ color: this.c(0x282d38), roughness: 0.52, bumpMap: polymerGrain, bumpScale: 0.01 });
    const u2 = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.32, 1.45), u2Mat);
    u2.position.set(-1.8, 0.76, -7.5);
    u2.castShadow = true;
    this.boardGroup.add(u2);
    for (let k = -0.5; k <= 0.5; k += 0.25) {
      [-0.78, 0.78].forEach(side => {
        const l1 = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.08, 0.10), vregLeadMat);
        l1.position.set(-1.8 + side, 0.65, -7.5 + k);
        this.boardGroup.add(l1);
        const l2 = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.08, 0.18), vregLeadMat);
        l2.position.set(-1.8 + k, 0.65, -7.5 + side);
        this.boardGroup.add(l2);
      });
    }

    // 10b. Populated Authentic Uno R3 SMD Passives (500mA Polyfuse, LM358 Op-Amp, M7 Diode & 0805 Caps)
    // Gold/Olive 500mA USB Polyfuse beside USB port
    const polyfuse = new THREE.Mesh(
      new THREE.BoxGeometry(1.1, 0.24, 0.72),
      new THREE.MeshStandardMaterial({ color: this.c(0x2d6a4f), roughness: 0.35 })
    );
    polyfuse.position.set(-4.3, 0.72, -6.1);
    this.boardGroup.add(polyfuse);
    [-0.58, 0.58].forEach(ex => {
      const endSolder = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.26, 0.74), vregLeadMat);
      endSolder.position.set(-4.3 + ex, 0.72, -6.1);
      this.boardGroup.add(endSolder);
    });

    // LM358 SOIC-8 Comparator near headers
    const opamp = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.26, 0.8), u2Mat);
    opamp.position.set(0.2, 0.73, -6.2);
    this.boardGroup.add(opamp);
    [-0.36, -0.12, 0.12, 0.36].forEach(lx => {
      [-0.46, 0.46].forEach(lz => {
        const pin = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.08, 0.20), vregLeadMat);
        pin.position.set(0.2 + lx, 0.65, -6.2 + lz);
        this.boardGroup.add(pin);
      });
    });

    // M7 Rectifier Diode next to DC Jack
    const m7 = new THREE.Mesh(
      new THREE.BoxGeometry(0.95, 0.38, 0.62),
      new THREE.MeshStandardMaterial({ color: this.c(0x20242c), roughness: 0.48 })
    );
    m7.position.set(4.5, 0.79, -6.0);
    this.boardGroup.add(m7);
    const m7Band = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.39, 0.63), new THREE.MeshStandardMaterial({ color: this.c(0xcbd5e1), roughness: 0.4 }));
    m7Band.position.set(4.8, 0.79, -6.0);
    this.boardGroup.add(m7Band);

    // 11. ICSP Gold Pin Headers
    this.buildICSPHeader(6.0, 3.0);
    this.buildICSPHeader(-1.8, -9.2);

    // 12. 0805 SMD Status LEDs with Metallic End Solder Terminations (ON, L, TX, RX)
    const addSmdLed = (x, z, col, emitCol) => {
      const m = new THREE.Mesh(
        new THREE.BoxGeometry(0.36, 0.22, 0.26),
        new THREE.MeshStandardMaterial({ color: this.c(col), emissive: this.c(emitCol), emissiveIntensity: 0.85, roughness: 0.18 })
      );
      m.position.set(x, 0.71, z);
      this.boardGroup.add(m);
      [-0.21, 0.21].forEach(sx => {
        const cap = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.23, 0.28), vregLeadMat);
        cap.position.set(x + sx, 0.71, z);
        this.boardGroup.add(cap);
      });
      return m;
    };

    this.onLed = addSmdLed(-2.8, 1.2, 0x22c55e, 0x16a34a);
    this.lLed = addSmdLed(-2.8, -1.2, 0xfbbf24, 0xd97706);
    this.txLed = addSmdLed(-2.8, -0.4, 0x60a5fa, 0x2563eb);
    this.rxLed = addSmdLed(-2.8, 0.4, 0x60a5fa, 0x2563eb);

    // 13. Molded PBT Pin Headers
    this.buildHeaderStrip(-6.2, 8.5, 10, "Digital_High", ["D13", "D12", "D11", "D10", "D9", "D8", "GND_DIG", "AREF", "SDA", "SCL"]);
    this.buildHeaderStrip(-6.2, -1.2, 8, "Digital_Low", ["D7", "D6", "D5", "D4", "D3", "D2", "D1", "D0"]);
    this.buildHeaderStrip(6.2, -2.5, 8, "Power", ["VIN", "GND2", "GND1", "5V", "3.3V", "RESET_PIN", "IOREF", "NC"]);
    this.buildHeaderStrip(6.2, 4.5, 6, "Analog", ["A0", "A1", "A2", "A3", "A4", "A5"]);

    this.calloutTargets["PIN_PWM"] = this.pinPositions["Uno.D9"];
    this.calloutTargets["PIN_A0"] = this.pinPositions["Uno.A0"];
  }

buildICSPHeader(x, z) {
    const baseMat = new THREE.MeshStandardMaterial({ color: this.c(0x282d38), roughness: 0.62 });
    const base = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.22, 1.6), baseMat);
    base.position.set(x, 0.71, z);
    this.addDarkEdges(base, 18, 0x141821, 0.45);
    this.boardGroup.add(base);

    const goldMat = new THREE.MeshStandardMaterial({ color: this.c(0xd4af37), metalness: 0.88, roughness: 0.18 });
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 2; c++) {
        const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.92, 10), goldMat);
        pin.position.set(x + (c - 0.5) * 0.5, 0.92, z + (r - 1) * 0.5);
        this.boardGroup.add(pin);
      }
    }
  }

  buildHeaderStrip(x, zStart, count, label, pinNames) {
    const polymerGrain = this.createPolymerGrainTexture();
    const headerMat = new THREE.MeshStandardMaterial({
      color: this.c(0x2c323f),
      roughness: 0.48,
      bumpMap: polymerGrain,
      bumpScale: 0.012
    });
    const holeMat = new THREE.MeshStandardMaterial({ color: this.c(0x0b0e14), roughness: 0.95 });
    const springMat = new THREE.MeshStandardMaterial({ color: this.c(0xd4af37), metalness: 0.88, roughness: 0.18 });

    const step = 0.85;
    for (let i = 0; i < count; i++) {
      const z = zStart - i * step;

      const socket = new THREE.Mesh(new THREE.BoxGeometry(1.05, 1.4, 0.82), headerMat);
      socket.position.set(x, 1.3, z);
      socket.castShadow = true;
      socket.receiveShadow = true;
      this.addDarkEdges(socket, 18, 0x161a24, 0.42);
      this.boardGroup.add(socket);

      const hole = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.15, 0.48), holeMat);
      hole.position.set(x, 2.01, z);
      this.boardGroup.add(hole);

      const spring = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.1, 0.25), springMat);
      spring.position.set(x, 1.95, z);
      this.boardGroup.add(spring);

      const pName = pinNames[i] || `${label}_${i}`;
      const pos = new THREE.Vector3(
        this.boardGroup.position.x + x,
        this.boardGroup.position.y + 1.85,
        this.boardGroup.position.z + z
      );
      this.pinPositions[`Uno.${pName}`] = pos;

      // Register Uno header pin aliases
      if (pName === 'GND1' || pName === 'GND2' || pName === 'GND_DIG') {
        if (!this.pinPositions['Uno.GND']) this.pinPositions['Uno.GND'] = pos;
      }
      if (pName === 'D9') {
        this.pinPositions['Uno.~9'] = pos;
        this.pinPositions['Uno.~D9'] = pos;
      }
      if (pName === 'D10') this.pinPositions['Uno.~10'] = pos;
      if (pName === 'D11') this.pinPositions['Uno.~11'] = pos;
      if (pName === 'D6') this.pinPositions['Uno.~6'] = pos;
      if (pName === 'D5') this.pinPositions['Uno.~5'] = pos;
      if (pName === 'D3') this.pinPositions['Uno.~3'] = pos;
    }
  }

  // =========================================================================
  // SOLDERLESS BREADBOARD MODEL (#DDD7C8 side edge & #F7F5EE top)
  // =========================================================================

    getBreadboardHole(row, col = 'e') {
    const colXMap = {
      'plus_left': 270, 'minus_left': 430,
      'a': 820, 'b': 1040, 'c': 1260, 'd': 1480, 'e': 1700,
      'f': 2396, 'g': 2616, 'h': 2836, 'i': 3056, 'j': 3276,
      'minus_right': 3666, 'plus_right': 3826
    };
    const bbX = this.breadboardGroup ? this.breadboardGroup.position.x : 9.5;
    const bbY = (this.breadboardGroup ? this.breadboardGroup.position.y : 0.35) + 0.812;
    const bbZ = this.breadboardGroup ? this.breadboardGroup.position.z : 0;

    const texX = colXMap[col] || 1700;
    const clampedRow = Math.max(1, Math.min(30, row));
    const texY = 320 + (clampedRow - 1) * 118;

    const localX = ((texX / 4096) - 0.5) * 14.6;
    const localZ = ((texY / 4096) - 0.5) * 21.6;

    return new THREE.Vector3(bbX + localX, bbY, bbZ + localZ);
  }

buildBreadboard() {
    this.breadboardGroup.position.set(9.5, 0.35, 0);
    const polymerGrain = this.createPolymerGrainTexture();

    // 0. Tucked Adhesive Base Pad Underneath
    const foamMat = new THREE.MeshStandardMaterial({ color: this.c(0x3a3f4a), roughness: 0.85, bumpMap: polymerGrain, bumpScale: 0.01 });
    const foam = new THREE.Mesh(new THREE.BoxGeometry(14.5, 0.32, 21.5), foamMat);
    foam.position.y = -0.16;
    foam.castShadow = true;
    this.breadboardGroup.add(foam);

    // 1. Rounded-Corner Lower ABS Base with silky warm-stone edge (#B8B09E)
    const bbSideMat = new THREE.MeshStandardMaterial({
      color: this.c(0xb8b09e),
      roughness: 0.44,
      bumpMap: polymerGrain,
      bumpScale: 0.012
    });

    const bbShape = this.createRoundedRectShape(15.04, 22.04, 0.24);
    const bbGeo = new THREE.ExtrudeGeometry(bbShape, {
      depth: 0.54,
      bevelEnabled: true,
      bevelThickness: 0.06,
      bevelSize: 0.08,
      bevelSegments: 2
    });
    bbGeo.rotateX(Math.PI / 2);
    const bb = new THREE.Mesh(bbGeo, bbSideMat);
    bb.position.y = 0.59;
    bb.castShadow = true;
    bb.receiveShadow = true;
    this.breadboardGroup.add(bb);

    // 2. Upper Chamfer / Bevel Tier (#DED7C6) with soft shadow groove
    const seam = new THREE.Mesh(
      new THREE.BoxGeometry(14.95, 0.05, 21.95),
      new THREE.MeshStandardMaterial({ color: this.c(0x706757), roughness: 0.72 })
    );
    seam.position.y = 0.655;
    this.breadboardGroup.add(seam);

    const chamferMat = new THREE.MeshStandardMaterial({ color: this.c(0xded7c6), roughness: 0.38, bumpMap: polymerGrain, bumpScale: 0.01 });
    const chamferShape = this.createRoundedRectShape(14.68, 21.68, 0.20);
    const chamferGeo = new THREE.ExtrudeGeometry(chamferShape, {
      depth: 0.12,
      bevelEnabled: true,
      bevelThickness: 0.03,
      bevelSize: 0.05,
      bevelSegments: 2
    });
    chamferGeo.rotateX(Math.PI / 2);
    const chamferMesh = new THREE.Mesh(chamferGeo, chamferMat);
    chamferMesh.position.y = 0.78;
    chamferMesh.castShadow = true;
    this.breadboardGroup.add(chamferMesh);

    // 3. High-Contrast Vector Silkscreen Top Plate with Tactile Matte ABS Grain
    const bbTexture = this.generateBreadboardTexture();
    const bbTopMat = new THREE.MeshStandardMaterial({
      map: bbTexture,
      roughness: 0.48,
      metalness: 0.0,
      bumpMap: polymerGrain,
      bumpScale: 0.008
    });

    const silkscreenPlate = new THREE.Mesh(new THREE.PlaneGeometry(14.6, 21.6), bbTopMat);
    silkscreenPlate.rotation.x = -Math.PI / 2;
    silkscreenPlate.position.y = 0.812;
    silkscreenPlate.receiveShadow = true;
    this.breadboardGroup.add(silkscreenPlate);

    // Soft refined perimeter outline framing the top plate
    const plateOutline = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.BoxGeometry(14.6, 0.02, 21.6)),
      new THREE.LineBasicMaterial({ color: this.c(0x5c6472), transparent: true, opacity: 0.38 })
    );
    plateOutline.position.y = 0.815;
    this.breadboardGroup.add(plateOutline);

    // 4. Interlocking Dovetail Side Tabs with subtle chamfer edges
    const tabMat = new THREE.MeshStandardMaterial({ color: this.c(0xb8b09e), roughness: 0.45 });
    [-6, 0, 6].forEach(tz => {
      const tab = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.4, 1.6), tabMat);
      tab.position.set(7.9, 0.35, tz);
      tab.castShadow = true;
      this.addDarkEdges(tab, 18, 0x5c6472, 0.34);
      this.breadboardGroup.add(tab);
    });

    // Register Breadboard Terminal Anchor Coordinates with exact physical socket holes
    // Lesson 4: Potentiometer + 220Ω Resistor + Red LED + Bridge (spaced for 100% visibility)
    this.pinPositions["Breadboard.Pot_Leg1"] = this.getBreadboardHole(9, 'a');
    this.pinPositions["Breadboard.Pot_Leg2"] = this.getBreadboardHole(10, 'a');
    this.pinPositions["Breadboard.Pot_Leg3"] = this.getBreadboardHole(11, 'a');
    this.pinPositions["Breadboard.Resistor1"] = this.getBreadboardHole(15, 'a');
    this.pinPositions["Breadboard.Resistor2"] = this.getBreadboardHole(19, 'b');
    this.pinPositions["Breadboard.LED_Anode"] = this.getBreadboardHole(19, 'd');
    this.pinPositions["Breadboard.LED_Cathode"] = this.getBreadboardHole(21, 'd');
    this.pinPositions["Breadboard.Bridge_GND"] = this.getBreadboardHole(11, 'b');
    this.pinPositions["Breadboard.Bridge_Cathode"] = this.getBreadboardHole(21, 'e');

    // Lesson 2 & 3: Discrete LED & Button
    this.pinPositions["Breadboard.Btn_Leg1"] = this.getBreadboardHole(8, 'a');
    this.pinPositions["Breadboard.Btn_Leg2"] = this.getBreadboardHole(14, 'a');

    // Lesson 5: RGB LED (Row 16.5, col 'd') + 3x 220Ω Resistors
    this.pinPositions["Breadboard.RGB_ResRed"] = this.getBreadboardHole(11, 'a');
    this.pinPositions["Breadboard.RGB_Red"] = this.getBreadboardHole(11, 'a');
    this.pinPositions["Breadboard.RGB_GND"] = this.getBreadboardHole(16, 'a');
    this.pinPositions["Breadboard.RGB_ResGreen"] = this.getBreadboardHole(21, 'a');
    this.pinPositions["Breadboard.RGB_Green"] = this.getBreadboardHole(21, 'a');
    this.pinPositions["Breadboard.RGB_ResBlue"] = this.getBreadboardHole(22, 'a');
    this.pinPositions["Breadboard.RGB_Blue"] = this.getBreadboardHole(22, 'a');

    // Lesson 6 & 15: LDR / FSR Photo-Sensors
    this.pinPositions["Breadboard.LDR_Leg1"] = this.getBreadboardHole(9, 'a');
    this.pinPositions["Breadboard.LDR_Leg2"] = this.getBreadboardHole(10, 'a');
    this.pinPositions["Breadboard.Res10k_Leg1"] = this.getBreadboardHole(10, 'b');
    this.pinPositions["Breadboard.Res10k_Leg2"] = this.getBreadboardHole(15, 'a');
    this.pinPositions["Breadboard.FSR_Leg1"] = this.getBreadboardHole(9, 'a');
    this.pinPositions["Breadboard.FSR_Leg2"] = this.getBreadboardHole(10, 'a');

    // Lesson 7 & 16: HC-SR04 Ultrasonic Sonar
    this.pinPositions["Breadboard.Sonar_VCC"] = this.getBreadboardHole(8, 'b');
    this.pinPositions["Breadboard.Sonar_TRIG"] = this.getBreadboardHole(10, 'b');
    this.pinPositions["Breadboard.Sonar_ECHO"] = this.getBreadboardHole(12, 'b');
    this.pinPositions["Breadboard.Sonar_GND"] = this.getBreadboardHole(14, 'b');

    // Lesson 8 & 9: Buzzer & Piano
    this.pinPositions["Breadboard.Buzzer_Pos"] = this.getBreadboardHole(5, 'c');
    this.pinPositions["Breadboard.Buzzer_Neg"] = this.getBreadboardHole(8, 'c');
    this.pinPositions["Breadboard.Key1"] = this.getBreadboardHole(12, 'a');

    // Lesson 10: DC Motor Driver
    this.pinPositions["Breadboard.Res1k_Leg1"] = this.getBreadboardHole(10, 'a');
    this.pinPositions["Breadboard.Res1k_Leg2"] = this.getBreadboardHole(12, 'a');
    this.pinPositions["Breadboard.TIP120_Base"] = this.getBreadboardHole(12, 'b');
    this.pinPositions["Breadboard.TIP120_Collector"] = this.getBreadboardHole(13, 'b');
    this.pinPositions["Breadboard.TIP120_Emitter"] = this.getBreadboardHole(14, 'b');
    this.pinPositions["Breadboard.Motor_Neg"] = this.getBreadboardHole(18, 'c');

    // Lesson 11: TMP36 Analog Temperature Sensor
    this.pinPositions["Breadboard.TMP36_VCC"] = this.getBreadboardHole(10, 'a');
    this.pinPositions["Breadboard.TMP36_Vout"] = this.getBreadboardHole(11, 'a');
    this.pinPositions["Breadboard.TMP36_GND"] = this.getBreadboardHole(12, 'a');

    // Lesson 12: Micro Servo Motor
    this.pinPositions["Breadboard.Servo_VCC"] = this.getBreadboardHole(10, 'b');
    this.pinPositions["Breadboard.Servo_Signal"] = this.getBreadboardHole(12, 'b');
    this.pinPositions["Breadboard.Servo_GND"] = this.getBreadboardHole(14, 'b');

    // Lesson 13: ULN2003 Stepper
    this.pinPositions["Breadboard.ULN_IN1"] = this.getBreadboardHole(8, 'a');
    this.pinPositions["Breadboard.ULN_IN2"] = this.getBreadboardHole(10, 'a');
    this.pinPositions["Breadboard.ULN_VCC"] = this.getBreadboardHole(12, 'a');
    this.pinPositions["Breadboard.ULN_GND"] = this.getBreadboardHole(14, 'a');

    // Lesson 14: Smart Plant Moisture & I2C OLED
    this.pinPositions["Breadboard.Soil_VCC"] = this.getBreadboardHole(8, 'a');
    this.pinPositions["Breadboard.Soil_AOUT"] = this.getBreadboardHole(10, 'a');
    this.pinPositions["Breadboard.Soil_GND"] = this.getBreadboardHole(12, 'a');
    this.pinPositions["Breadboard.OLED_SDA"] = this.getBreadboardHole(16, 'a');
    this.pinPositions["Breadboard.OLED_SCL"] = this.getBreadboardHole(18, 'a');

    // Lesson 16: Traffic & Rails
    this.pinPositions["Breadboard.Traffic_Red"] = this.getBreadboardHole(12, 'b');
    this.pinPositions["Breadboard.Traffic_Yellow"] = this.getBreadboardHole(15, 'b');
    this.pinPositions["Breadboard.Traffic_Green"] = this.getBreadboardHole(18, 'b');
    this.pinPositions["Breadboard.VCC_Rail"] = this.getBreadboardHole(1, 'plus_left');
    this.pinPositions["Breadboard.GND_Rail"] = this.getBreadboardHole(1, 'minus_left');
  }

  // =========================================================================
  // LESSON SWITCHER & DYNAMIC HARDWARE BOM
  // =========================================================================

  loadLessonComponents(lesson) {
    this.activeLesson = lesson;

    while (this.componentsGroup.children.length > 0) {
      this.componentsGroup.remove(this.componentsGroup.children[0]);
    }
    this.clearWires();

    const lessonId = parseInt(lesson.id, 10);
    const isKnob = (lessonId === 4 || lesson.hash === '#knob' || lesson.slug === 'turn-a-knob' || (lesson.title && lesson.title.toLowerCase().includes('knob')));

    if (lessonId === 1) {
      // Lesson 1 (Meet the Board): Showcase Arduino Uno R3 clearly without stray disconnected parts
      this.calloutTargets["MCU"] = new THREE.Vector3(-9.0, 1.5, 3.0);
      this.calloutTargets["USB"] = new THREE.Vector3(-14.0, 2.8, -8.6);
      this.calloutTargets["L_LED"] = new THREE.Vector3(-12.3, 1.1, -1.2);
    } else if (isKnob) {
      // Spotlight #knob: Knurled Potentiometer + 220Ω Dumbbell Resistor + 5mm Optical Red LED (wide lateral separation)
      this.build3DPotentiometer(this.getBreadboardHole(10, 'e'));
      this.build3DResistor(this.getBreadboardHole(15, 'b'), this.getBreadboardHole(19, 'b'), "220");
      this.build3DLED(this.getBreadboardHole(19, 'd'), this.getBreadboardHole(21, 'd'), 0xd6201f);

      const potHole = this.getBreadboardHole(10, 'e');
      this.calloutTargets["POT"] = new THREE.Vector3(9.0, potHole.y + 3.2, potHole.z);
      const ledHole = this.getBreadboardHole(20, 'd');
      this.calloutTargets["LED"] = new THREE.Vector3(ledHole.x, ledHole.y + 3.2, ledHole.z);
    } else if (lessonId === 2) {
      // Lesson 2: 220Ω Dumbbell Resistor (rows 10-14, col b) + 5mm Optical Red LED (rows 14-16, col d)
      this.build3DResistor(this.getBreadboardHole(10, 'b'), this.getBreadboardHole(14, 'b'), "220");
      this.build3DLED(this.getBreadboardHole(14, 'd'), this.getBreadboardHole(16, 'd'), 0xd6201f);
      const resHole = this.getBreadboardHole(12, 'b');
      this.calloutTargets["RES"] = new THREE.Vector3(resHole.x, resHole.y + 1.8, resHole.z);
      const ledHole = this.getBreadboardHole(15, 'd');
      this.calloutTargets["LED"] = new THREE.Vector3(ledHole.x, ledHole.y + 3.2, ledHole.z);
    } else if (lessonId === 3) {
      // Lesson 3: Tactile Button + 220Ω Resistor + Discrete Green LED (staggered cols for full visibility)
      const btnHole = this.getBreadboardHole(9, 'c');
      this.build3DPushButton(btnHole);
      this.calloutTargets["BTN"] = new THREE.Vector3(btnHole.x, btnHole.y + 1.6, btnHole.z);
      this.build3DResistor(this.getBreadboardHole(14, 'b'), this.getBreadboardHole(18, 'b'), "220");
      this.build3DLED(this.getBreadboardHole(18, 'd'), this.getBreadboardHole(20, 'd'), 0x15803d);
      const btnLedHole = this.getBreadboardHole(19, 'd');
      this.calloutTargets["LED"] = new THREE.Vector3(btnLedHole.x, btnLedHole.y + 3.0, btnLedHole.z);
    } else if (lessonId === 5) {
      // Lesson 5: 5mm Milky RGB LED (col e) + 3x 220Ω Dumbbell Resistors (cols b/c)
      const rgbCenter = this.getBreadboardHole(16.5, 'e');
      this.build3DRGBLED(rgbCenter);
      this.build3DResistor(this.getBreadboardHole(11, 'b'), this.getBreadboardHole(15, 'b'), "220");
      this.build3DResistor(this.getBreadboardHole(17, 'b'), this.getBreadboardHole(21, 'b'), "220");
      this.build3DResistor(this.getBreadboardHole(18, 'c'), this.getBreadboardHole(22, 'c'), "220");

      this.calloutTargets["RGB"] = new THREE.Vector3(rgbCenter.x, rgbCenter.y + 3.2, rgbCenter.z);
      const resGreen = this.getBreadboardHole(19, 'b');
      this.calloutTargets["RGB_RESISTORS"] = new THREE.Vector3(resGreen.x, resGreen.y + 1.8, resGreen.z);
    } else if (lessonId === 6) {
      // Lesson 6: LDR Light Sensor + 10kΩ Resistor + Night Light LED + 220Ω Resistor (widely separated)
      this.build3DLDR(this.getBreadboardHole(10, 'd'));
      this.build3DResistor(this.getBreadboardHole(11, 'b'), this.getBreadboardHole(15, 'b'), "10k");
      this.build3DResistor(this.getBreadboardHole(16, 'b'), this.getBreadboardHole(20, 'b'), "220");
      this.build3DLED(this.getBreadboardHole(20, 'd'), this.getBreadboardHole(22, 'd'), 0xf59e0b);
      this.calloutTargets["LDR"] = new THREE.Vector3(this.getBreadboardHole(10, 'd').x, this.getBreadboardHole(10, 'd').y + 2.5, this.getBreadboardHole(10, 'd').z);
      this.calloutTargets["LED"] = new THREE.Vector3(this.getBreadboardHole(21, 'd').x, this.getBreadboardHole(21, 'd').y + 2.8, this.getBreadboardHole(21, 'd').z);
    } else if (lessonId === 7 || lessonId === 16) {
      this.build3DUltrasonic(this.getBreadboardHole(11, 'c'));
      const sonarHole = this.getBreadboardHole(11, 'c');
      this.calloutTargets["SONAR"] = new THREE.Vector3(sonarHole.x, sonarHole.y + 2.5, sonarHole.z);
      if (lessonId === 16) {
        this.build3DTrafficLight(this.getBreadboardHole(15, 'c'));
        this.build3DBuzzer(this.getBreadboardHole(6, 'c'));
      }
    } else if (lessonId === 8 || lessonId === 9) {
      this.build3DBuzzer(this.getBreadboardHole(7, 'c'));
    } else if (lessonId === 10) {
      this.build3DDCMotor(this.getBreadboardHole(15, 'c'));
    } else if (lessonId === 11) {
      this.build3DTMP36(this.getBreadboardHole(11, 'c'));
    } else if (lessonId === 12) {
      this.build3DSG90Servo(this.getBreadboardHole(12, 'c'));
    } else {
      this.build3DResistor(this.getBreadboardHole(15, 'c'), this.getBreadboardHole(18, 'c'), "220");
      this.build3DLED(this.getBreadboardHole(18, 'd'), this.getBreadboardHole(20, 'd'), 0xcc1111);
    }

    this.renderWires(lesson.requiredNetlist);
    this.updateCalloutBadges();
  }

  // =========================================================================
  // HARDWARE COMPONENTS (Exact Colors from Reference Image)
  // =========================================================================

  build3DPotentiometer(anchor) {
    const potGroup = new THREE.Group();
    const polymerGrain = this.createPolymerGrainTexture();
    const brushedMetal = this.createBrushedMetalTexture();
    const h10 = (anchor && anchor.isVector3) ? anchor : (anchor && anchor.x !== undefined ? anchor : this.getBreadboardHole(10, 'e'));
    const h9 = this.getBreadboardHole(9, 'e');
    const h11 = this.getBreadboardHole(11, 'e');

    const posX = 9.0;
    potGroup.position.set(posX, h10.y, h10.z);
    potGroup.scale.set(1.12, 1.12, 1.12);
    potGroup.name = "PotentiometerGroup";

    // 0. Molded Charcoal Mounting Base Skirt
    const plinth = new THREE.Mesh(
      new THREE.BoxGeometry(2.72, 0.22, 2.62),
      new THREE.MeshStandardMaterial({ color: this.c(0x2d3442), roughness: 0.65, bumpMap: polymerGrain, bumpScale: 0.012 })
    );
    plinth.position.y = 0.11;
    plinth.castShadow = true;
    potGroup.add(plinth);

    // 1. Molded Cobalt-Blue Bourns Housing with Micro-Grain Polymer Finish
    const baseMat = new THREE.MeshStandardMaterial({
      color: this.c(0x1d51a8),
      roughness: 0.40,
      metalness: 0.06,
      bumpMap: polymerGrain,
      bumpScale: 0.014
    });
    const baseShape = this.createRoundedRectShape(2.48, 2.38, 0.14);
    const baseGeo = new THREE.ExtrudeGeometry(baseShape, {
      depth: 1.36,
      bevelEnabled: true,
      bevelThickness: 0.06,
      bevelSize: 0.06,
      bevelSegments: 2
    });
    baseGeo.rotateX(Math.PI / 2);
    const base = new THREE.Mesh(baseGeo, baseMat);
    base.position.y = 1.60;
    base.castShadow = true;
    base.receiveShadow = true;
    potGroup.add(base);

    // 2. Brushed Steel Hexagonal Mounting Nut, Lock Washer & Threaded Collar
    const hexNut = new THREE.Mesh(
      new THREE.CylinderGeometry(1.24, 1.24, 0.18, 6),
      new THREE.MeshStandardMaterial({ color: this.c(0x8892a2), metalness: 0.86, roughness: 0.22, bumpMap: brushedMetal, bumpScale: 0.01 })
    );
    hexNut.position.y = 1.75;
    hexNut.castShadow = true;
    this.addDarkEdges(hexNut, 18, 0x1a1f2a, 0.35);
    potGroup.add(hexNut);

    const collarMat = new THREE.MeshStandardMaterial({
      color: this.c(0xbac2cf),
      roughness: 0.24,
      metalness: 0.85,
      bumpMap: brushedMetal,
      bumpScale: 0.012
    });
    const collar = new THREE.Mesh(new THREE.CylinderGeometry(1.06, 1.06, 0.26, 32), collarMat);
    collar.position.y = 1.92;
    collar.castShadow = true;
    potGroup.add(collar);

    // 3. Textured Charcoal Fluted Dial Knob (#303746) with Brushed Aluminum Bezel & Ivory Pointer
    this.potKnobMesh = new THREE.Group();
    this.potKnobMesh.position.y = 2.04;
    this.potKnobMesh.name = "PotKnobMesh";

    const knobMat = new THREE.MeshStandardMaterial({
      color: this.c(0x303746),
      roughness: 0.44,
      metalness: 0.08,
      flatShading: true,
      bumpMap: polymerGrain,
      bumpScale: 0.012
    });
    const knobCyl = new THREE.Mesh(new THREE.CylinderGeometry(1.42, 1.48, 1.65, 24), knobMat);
    knobCyl.position.y = 0.825;
    knobCyl.castShadow = true;
    knobCyl.receiveShadow = true;
    this.addDarkEdges(knobCyl, 8, 0x181d26, 0.38);
    this.potKnobMesh.add(knobCyl);

    // Machined Brushed Aluminum Rim Ring on Top Cap
    const topRim = new THREE.Mesh(
      new THREE.TorusGeometry(1.30, 0.055, 12, 36),
      new THREE.MeshStandardMaterial({ color: this.c(0xb4bcc8), metalness: 0.86, roughness: 0.20 })
    );
    topRim.rotation.x = Math.PI / 2;
    topRim.position.y = 1.66;
    this.potKnobMesh.add(topRim);

    const capMat = new THREE.MeshStandardMaterial({ color: this.c(0x3a4252), roughness: 0.38, bumpMap: polymerGrain, bumpScale: 0.01 });
    const knobCap = new THREE.Mesh(new THREE.CylinderGeometry(1.26, 1.38, 0.22, 32), capMat);
    knobCap.position.y = 1.72;
    knobCap.castShadow = true;
    this.potKnobMesh.add(knobCap);

    const slotMesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.32, 0.06, 1.12),
      new THREE.MeshStandardMaterial({ color: this.c(0x161a24), roughness: 0.65 })
    );
    slotMesh.position.set(0, 1.82, 0.52);
    this.potKnobMesh.add(slotMesh);

    const pointerMat = new THREE.MeshStandardMaterial({
      color: this.c(0xf8fafc),
      roughness: 0.2,
      emissive: this.c(0xffffff),
      emissiveIntensity: 0.14
    });
    const pointer = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.08, 1.04), pointerMat);
    pointer.position.set(0, 1.85, 0.52);
    this.potKnobMesh.add(pointer);

    potGroup.add(this.potKnobMesh);

    // 4. Three Brushed Solder Terminal Pins inserting cleanly into rows 9, 10, 11 (col 'e')
    const pinMat = new THREE.MeshStandardMaterial({ color: this.c(0xb4bcc8), metalness: 0.88, roughness: 0.18 });
    const grommetMat = new THREE.MeshStandardMaterial({ color: this.c(0x181c24), roughness: 0.78 });
    const lugZ = [h9.z - h10.z, 0, h11.z - h10.z];
    const lugX = h10.x - posX;

    lugZ.forEach(lz => {
      const leadH = new THREE.Mesh(new THREE.BoxGeometry(Math.abs(lugX) + 0.12, 0.14, 0.28), pinMat);
      leadH.position.set(lugX * 0.5, 0.35, lz);
      potGroup.add(leadH);

      const leadV = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.75, 0.28), pinMat);
      leadV.position.set(lugX, 0.0, lz);
      leadV.castShadow = true;
      potGroup.add(leadV);

      const grommet = new THREE.Mesh(new THREE.CylinderGeometry(0.20, 0.20, 0.06, 12), grommetMat);
      grommet.position.set(lugX, 0.03, lz);
      potGroup.add(grommet);
    });

    this.componentsGroup.add(potGroup);
  }

  build3DResistor(p1, p2, type = "220") {
    const resGroup = new THREE.Group();
    const pos1 = (p1 && p1.isVector3) ? p1 : (p1 && p1.x !== undefined ? p1 : this.getBreadboardHole(15, 'c'));
    const pos2 = (p2 && p2.isVector3) ? p2 : (p2 && p2.x !== undefined ? p2 : this.getBreadboardHole(18, 'c'));

    const midX = (pos1.x + pos2.x) * 0.5;
    const midZ = (pos1.z + pos2.z) * 0.5;
    const bodyY = Math.max(pos1.y, pos2.y) + 1.48;

    resGroup.position.set(midX, bodyY, midZ);

    const dx = pos2.x - pos1.x;
    const dz = pos2.z - pos1.z;
    const spanDist = Math.hypot(dx, dz) || 1.8;
    resGroup.rotation.y = Math.atan2(dx, dz);

    const is10k = String(type).toLowerCase() === '10k';
    const is1k = String(type).toLowerCase() === '1k';
    const bodyHex = is10k ? 0x3574b2 : 0xd6b482;

    const bodyMat = new THREE.MeshStandardMaterial({
      color: this.c(bodyHex),
      roughness: 0.18,
      metalness: 0.03
    });

    // Continuous Smooth Hyper-Realistic Peanut/Dumbbell Axial Resistor Profile (LatheGeometry, zero seams)
    const lathePts = [];
    const steps = 28;
    for (let i = 0; i <= steps; i++) {
      const t = (i / steps) * 2 - 1; // -1..+1
      const z = t * 1.48;
      let r;
      if (Math.abs(t) > 0.78) {
        // Rounded hemispherical shoulder taper at ends
        const u = (Math.abs(t) - 0.78) / 0.22;
        r = 0.68 * Math.sqrt(Math.max(0, 1 - u * u));
      } else {
        // Smooth organic peanut waist curve (0.68 bulb -> 0.57 waist)
        const waist = Math.cos(t * Math.PI * 1.15);
        r = 0.625 - 0.055 * waist;
      }
      lathePts.push(new THREE.Vector2(Math.max(0.06, r), z));
    }
    const bodyGeo = new THREE.LatheGeometry(lathePts, 40);
    bodyGeo.rotateX(Math.PI / 2);
    const body = new THREE.Mesh(bodyGeo, bodyMat);
    body.castShadow = true;
    body.receiveShadow = true;
    resGroup.add(body);

    // Authentic Painted Color Bands conforming cleanly over the contour
    const bandPalette = is10k
      ? [0x4a2408, 0x242833, 0xd96b14, 0xd49d1c]
      : is1k
        ? [0x4a2408, 0x242833, 0xc81e1e, 0xd49d1c]
        : [0xc81e1e, 0xc81e1e, 0x4a2408, 0xd49d1c];

    const bandSpecs = [
      { z: -0.96, r: 0.675, w: 0.26 },
      { z: -0.40, r: 0.618, w: 0.24 },
      { z: 0.14,  r: 0.592, w: 0.24 },
      { z: 0.92,  r: 0.675, w: 0.26 }
    ];
    bandPalette.forEach((bHex, idx) => {
      const isGold = idx === 3;
      const spec = bandSpecs[idx];
      const bMat = new THREE.MeshStandardMaterial({
        color: this.c(bHex),
        roughness: isGold ? 0.14 : 0.20,
        metalness: isGold ? 0.90 : 0.04
      });
      const band = new THREE.Mesh(new THREE.CylinderGeometry(spec.r, spec.r, spec.w, 36), bMat);
      band.rotation.x = Math.PI / 2;
      band.position.z = spec.z;
      band.castShadow = true;
      resGroup.add(band);
    });

    // Smooth Bent Chrome-Copper Wire Leads (CatmullRomCurve3 rounded 90-degree bends)
    const leadMat = new THREE.MeshStandardMaterial({ color: this.c(0xb4bcc8), metalness: 0.90, roughness: 0.16 });
    const collarMat = new THREE.MeshStandardMaterial({ color: this.c(0x232730), roughness: 0.75 });
    const halfSpan = spanDist * 0.5;

    [-1, 1].forEach(dir => {
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, 0, dir * 1.42),
        new THREE.Vector3(0, 0, dir * Math.max(1.45, halfSpan - 0.25)),
        new THREE.Vector3(0, -0.25, dir * halfSpan),
        new THREE.Vector3(0, -1.55, dir * halfSpan)
      ]);
      const leadMesh = new THREE.Mesh(new THREE.TubeGeometry(curve, 24, 0.105, 12, false), leadMat);
      leadMesh.castShadow = true;
      resGroup.add(leadMesh);

      // Brushed metal end-cap lead ferrule
      const ferrule = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.12, 16), leadMat);
      ferrule.rotation.x = Math.PI / 2;
      ferrule.position.z = dir * 1.45;
      resGroup.add(ferrule);

      const grommet = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.06, 12), collarMat);
      grommet.position.set(0, -1.46, dir * halfSpan);
      resGroup.add(grommet);
    });

    this.componentsGroup.add(resGroup);
  }

  build3DLED(p1, p2, colorHex = 0xd6201f) {
    const ledGroup = new THREE.Group();
    const pos1 = (p1 && p1.isVector3) ? p1 : (p1 && p1.x !== undefined ? p1 : this.getBreadboardHole(18, 'd'));
    const pos2 = (p2 && p2.isVector3) ? p2 : (p2 && p2.x !== undefined ? p2 : this.getBreadboardHole(20, 'd'));

    const midX = (pos1.x + pos2.x) * 0.5;
    const midZ = (pos1.z + pos2.z) * 0.5;
    const bodyY = Math.max(pos1.y, pos2.y);

    ledGroup.position.set(midX, bodyY, midZ);

    const resolvedHex = (colorHex === 0xe8392e) ? 0xd6201f : colorHex;

    // 1. Hero-Scale Seamless Optical Epoxy Lens Profile (LatheGeometry with crisp flanged skirt)
    const points = [
      new THREE.Vector2(0, 0),
      new THREE.Vector2(1.10, 0),
      new THREE.Vector2(1.10, 0.36),
      new THREE.Vector2(0.95, 0.38),
      new THREE.Vector2(0.95, 2.02)
    ];
    for (let i = 1; i <= 18; i++) {
      const theta = (i / 18) * (Math.PI / 2);
      points.push(new THREE.Vector2(Math.cos(theta) * 0.95, 2.02 + Math.sin(theta) * 0.95));
    }
    const domeGeo = new THREE.LatheGeometry(points, 48);

    // Crystal-gloss Optical Epoxy Dome (ultra-low roughness 0.06 for realistic studio glass speculars)
    const domeMat = new THREE.MeshStandardMaterial({
      color: this.c(resolvedHex),
      emissive: this.c(resolvedHex),
      emissiveIntensity: 0.12,
      roughness: 0.06,
      metalness: 0.04,
      transparent: true,
      opacity: 0.80
    });

    this.ledMesh = new THREE.Mesh(domeGeo, domeMat);
    this.ledMesh.position.y = 1.42;
    this.ledMesh.castShadow = true;
    this.ledMesh.receiveShadow = true;
    ledGroup.add(this.ledMesh);

    const flangeRing = new THREE.Mesh(
      new THREE.TorusGeometry(1.10, 0.028, 12, 48),
      new THREE.MeshBasicMaterial({ color: this.c(0x6e1414), transparent: true, opacity: 0.42 })
    );
    flangeRing.rotation.x = Math.PI / 2;
    flangeRing.position.y = 1.43;
    ledGroup.add(flangeRing);

    const neckRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.95, 0.024, 12, 48),
      new THREE.MeshBasicMaterial({ color: this.c(0x7c1919), transparent: true, opacity: 0.32 })
    );
    neckRing.rotation.x = Math.PI / 2;
    neckRing.position.y = 1.80;
    ledGroup.add(neckRing);

    // 2. Internal Precision Lead Frame: Cathode Cup Anvil, Anode Post, Gold Die & Bond Wire!
    const cupMat = new THREE.MeshStandardMaterial({ color: this.c(0xb4bcc8), metalness: 0.92, roughness: 0.14 });
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.10, 0.10, 1.15, 10), cupMat);
    post.position.set(-0.20, 2.38, 0);
    ledGroup.add(post);

    const anvil = new THREE.Mesh(new THREE.BoxGeometry(0.40, 0.56, 0.22), cupMat);
    anvil.position.set(0.20, 2.55, 0);
    ledGroup.add(anvil);

    const dieMat = new THREE.MeshStandardMaterial({ color: this.c(0xfbbf24), metalness: 0.95, roughness: 0.08 });
    const die = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, 0.10), dieMat);
    die.position.set(0.20, 2.68, 0.05);
    ledGroup.add(die);

    // Microscopic arched gold bond wire connecting die to anode post
    const bondCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.20, 2.74, 0.04),
      new THREE.Vector3(0.0, 3.05, 0.02),
      new THREE.Vector3(-0.20, 2.94, 0.0)
    ]);
    const bondWire = new THREE.Mesh(new THREE.TubeGeometry(bondCurve, 12, 0.022, 6, false), dieMat);
    ledGroup.add(bondWire);

    // 3. Dynamic Point Light + Additive Volumetric Halo Sprite
    this.ledLight = new THREE.PointLight(this.c(resolvedHex), 0, 20);
    this.ledLight.position.set(0, 3.4, 0);
    ledGroup.add(this.ledLight);

    const glowMat = new THREE.SpriteMaterial({
      map: this.createGlowSpriteTexture(),
      color: this.c(resolvedHex),
      transparent: true,
      opacity: 0.0,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    this.ledGlowSprite = new THREE.Sprite(glowMat);
    this.ledGlowSprite.position.set(0, 3.2, 0);
    this.ledGlowSprite.scale.set(4.5, 4.5, 1);
    ledGroup.add(this.ledGlowSprite);

    // 4. Polished Tinned Square Leads entering Breadboard Sockets
    const leadMat = new THREE.MeshStandardMaterial({ color: this.c(0x9ca5b4), metalness: 0.88, roughness: 0.20 });
    const grommetMat = new THREE.MeshStandardMaterial({ color: this.c(0x181c24), roughness: 0.78 });
    const relZ1 = pos1.z - midZ;
    const relZ2 = pos2.z - midZ;

    [relZ1, relZ2].forEach(rz => {
      const lead = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.50, 0.16), leadMat);
      lead.position.set(0, 0.75, rz);
      lead.castShadow = true;
      ledGroup.add(lead);

      const grommet = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.06, 12), grommetMat);
      grommet.position.set(0, 0.03, rz);
      ledGroup.add(grommet);
    });

    this.componentsGroup.add(ledGroup);
  }

  build3DPushButton(anchor) {
    const btnGroup = new THREE.Group();
    const pos = (anchor && anchor.isVector3) ? anchor : (anchor && anchor.x !== undefined ? anchor : this.getBreadboardHole(9, 'c'));
    btnGroup.position.set(pos.x, pos.y, pos.z);

    // Dark charcoal Omron tactile switch base with crisp edges
    const baseMat = new THREE.MeshStandardMaterial({ color: this.c(0x333946), roughness: 0.56 });
    const base = new THREE.Mesh(new THREE.BoxGeometry(3.2, 1.1, 3.2), baseMat);
    base.position.y = 0.55;
    base.castShadow = true;
    base.receiveShadow = true;
    this.addDarkEdges(base, 18, 0x161a24, 0.55);
    btnGroup.add(base);

    // Brushed steel top retaining plate with dark outline and corner rivets
    const plateMat = new THREE.MeshStandardMaterial({ color: this.c(0xa4acb8), metalness: 0.80, roughness: 0.25 });
    const plate = new THREE.Mesh(new THREE.BoxGeometry(3.1, 0.14, 3.1), plateMat);
    plate.position.y = 1.16;
    this.addDarkEdges(plate, 18, 0x1e2430, 0.55);
    btnGroup.add(plate);

    // Dark recessed bezel collar around plunger
    const bezel = new THREE.Mesh(
      new THREE.CylinderGeometry(1.12, 1.12, 0.14, 24),
      new THREE.MeshStandardMaterial({ color: this.c(0x282d38), roughness: 0.65 })
    );
    bezel.position.y = 1.24;
    btnGroup.add(bezel);

    // 4 dark corner mounting rivets
    const rivetMat = new THREE.MeshStandardMaterial({ color: this.c(0x2d3340), roughness: 0.5, metalness: 0.4 });
    [[-1.25, -1.25], [-1.25, 1.25], [1.25, -1.25], [1.25, 1.25]].forEach(([rx, rz]) => {
      const rivet = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.16, 12), rivetMat);
      rivet.position.set(rx, 1.20, rz);
      btnGroup.add(rivet);
    });

    // Vibrant crimson tactile button actuator
    const plungerMat = new THREE.MeshStandardMaterial({ color: this.c(0xc81e1e), roughness: 0.28 });
    this.buttonMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.95, 0.85, 24), plungerMat);
    this.buttonMesh.position.y = 1.5;
    this.buttonMesh.castShadow = true;
    this.addDarkSilhouette(this.buttonMesh, 0.020, 0x3b0c0c, 0.40);
    btnGroup.add(this.buttonMesh);

    // 4 tinned pins going into breadboard
    const pinMat = new THREE.MeshStandardMaterial({ color: this.c(0x8891a0), metalness: 0.85, roughness: 0.2 });
    [[-1.3, -1.3], [-1.3, 1.3], [1.3, -1.3], [1.3, 1.3]].forEach(([px, pz]) => {
      const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.7, 8), pinMat);
      pin.position.set(px, 0.1, pz);
      btnGroup.add(pin);
    });

    this.componentsGroup.add(btnGroup);
  }

  build3DRGBLED(anchor) {
    // 4-lead common-cathode 5mm RGB LED with smooth LatheGeometry
    const pos = (anchor && anchor.isVector3) ? anchor : (anchor && anchor.x !== undefined ? anchor : this.getBreadboardHole(16.5, 'd'));
    const rgbGroup = new THREE.Group();
    rgbGroup.position.set(pos.x, pos.y, pos.z);
    rgbGroup.name = "RGBLEDGroup";

    const points = [
      new THREE.Vector2(0, 0),
      new THREE.Vector2(0.98, 0),
      new THREE.Vector2(0.98, 0.35),
      new THREE.Vector2(0.85, 0.35),
      new THREE.Vector2(0.85, 1.85)
    ];
    for (let i = 1; i <= 16; i++) {
      const theta = (i / 16) * (Math.PI / 2);
      points.push(new THREE.Vector2(Math.cos(theta) * 0.85, 1.85 + Math.sin(theta) * 0.85));
    }
    const rgbGeo = new THREE.LatheGeometry(points, 36);

    // Frosted semi-translucent epoxy lens
    this.rgbLensMat = new THREE.MeshStandardMaterial({
      color: this.c(0xebe6dc),
      emissive: this.c(0xd946ef),
      emissiveIntensity: 0.55,
      roughness: 0.22,
      metalness: 0.02,
      transparent: true,
      opacity: 0.88
    });

    const rgbDome = new THREE.Mesh(rgbGeo, this.rgbLensMat);
    rgbDome.position.y = 1.38;
    rgbDome.castShadow = true;
    rgbDome.receiveShadow = true;
    rgbGroup.add(rgbDome);

    const flangeRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.98, 0.026, 10, 36),
      new THREE.MeshBasicMaterial({ color: this.c(0x4b5565), transparent: true, opacity: 0.38 })
    );
    flangeRing.rotation.x = Math.PI / 2;
    flangeRing.position.y = 1.39;
    rgbGroup.add(flangeRing);

    // Real Volumetric PointLight casting colored light onto breadboard surface
    this.rgbPointLight = new THREE.PointLight(this.c(0xd946ef), 1.8, 10, 1.5);
    this.rgbPointLight.position.set(0, 2.6, 0);
    rgbGroup.add(this.rgbPointLight);

    // 4 Gunmetal Solder Lead Pins with dark breadboard entry grommets
    const pinMat = new THREE.MeshStandardMaterial({ color: this.c(0x7c8492), metalness: 0.85, roughness: 0.22 });
    const grommetMat = new THREE.MeshStandardMaterial({ color: this.c(0x10131a), roughness: 0.8 });
    const leadZOffsets = [-0.933, -0.311, 0.311, 0.933];

    leadZOffsets.forEach((lz, idx) => {
      const pinLength = (idx === 1) ? 1.6 : 1.4;
      const lead = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, pinLength, 10), pinMat);
      lead.position.set(0, pinLength * 0.5, lz);
      lead.castShadow = true;
      rgbGroup.add(lead);

      const grommet = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.06, 10), grommetMat);
      grommet.position.set(0, 0.03, lz);
      rgbGroup.add(grommet);
    });

    this.componentsGroup.add(rgbGroup);
  }

  build3DLDR(anchor) {
    // GL5528 CdS Photoresistor with procedural serpentine semiconductor trace
    const pos = (anchor && anchor.isVector3) ? anchor : (anchor && anchor.x !== undefined ? anchor : this.getBreadboardHole(12, 'c'));
    const ldrGroup = new THREE.Group();
    ldrGroup.position.set(pos.x, pos.y, pos.z);
    ldrGroup.name = "LDRSensorGroup";

    // Generate high-contrast CdS serpentine face texture
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 256;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#E0C8A0';
    ctx.fillRect(0, 0, 256, 256);
    ctx.strokeStyle = '#9E2A1C';
    ctx.lineWidth = 14;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const y = 44 + i * 32;
      const x1 = 44, x2 = 212;
      if (i % 2 === 0) {
        if (i === 0) ctx.moveTo(x1, y);
        else ctx.lineTo(x1, y);
        ctx.lineTo(x2, y);
      } else {
        ctx.lineTo(x2, y);
        ctx.lineTo(x1, y);
      }
    }
    ctx.stroke();

    const faceTex = new THREE.CanvasTexture(c);
    faceTex.encoding = THREE.sRGBEncoding;

    // Ceramic disc wafer head tilted upward toward camera
    const head = new THREE.Mesh(
      new THREE.CylinderGeometry(1.15, 1.15, 0.34, 28),
      [
        new THREE.MeshStandardMaterial({ color: this.c(0xc29e68), roughness: 0.45 }),
        new THREE.MeshStandardMaterial({ map: faceTex, roughness: 0.25 }),
        new THREE.MeshStandardMaterial({ color: this.c(0xc29e68), roughness: 0.45 })
      ]
    );
    head.position.y = 1.65;
    head.rotation.x = Math.PI / 6;
    head.castShadow = true;
    this.addDarkSilhouette(head, 0.028, 0x1e130c, 0.72);
    ldrGroup.add(head);

    // Metallic lead legs
    const pinMat = new THREE.MeshStandardMaterial({ color: this.c(0x7c8492), metalness: 0.85, roughness: 0.2 });
    const grommetMat = new THREE.MeshStandardMaterial({ color: this.c(0x10131a), roughness: 0.8 });
    [-0.45, 0.45].forEach(rz => {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 1.55, 10), pinMat);
      leg.position.set(0, 0.78, rz);
      leg.castShadow = true;
      ldrGroup.add(leg);

      const grommet = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.06, 10), grommetMat);
      grommet.position.set(0, 0.03, rz);
      ldrGroup.add(grommet);
    });

    this.componentsGroup.add(ldrGroup);
  }

  updateRGBColor(r, g, b) {
    if (!this.rgbLensMat) return;
    const normR = Math.max(0, Math.min(255, r)) / 255;
    const normG = Math.max(0, Math.min(255, g)) / 255;
    const normB = Math.max(0, Math.min(255, b)) / 255;
    const lum = Math.max(normR, normG, normB);
    const col = new THREE.Color(normR, normG, normB).convertSRGBToLinear();

    this.rgbLensMat.emissive.copy(col);
    this.rgbLensMat.emissiveIntensity = lum > 0 ? 0.35 + lum * 0.65 : 0.04;
    if (this.rgbPointLight) {
      this.rgbPointLight.color.copy(col);
      this.rgbPointLight.intensity = lum * 2.2;
    }
  }

  build3DUltrasonic(anchor) {
    const pos = (anchor && anchor.isVector3) ? anchor : (anchor && anchor.x !== undefined ? anchor : this.getBreadboardHole(11, 'c'));
    const sonarGroup = new THREE.Group();
    sonarGroup.position.set(pos.x, pos.y, pos.z);

    // Authentic HC-SR04 Deep Cobalt Blue PCB with crisp dark CAD edges
    const pcbMat = new THREE.MeshStandardMaterial({ color: this.c(0x0b3a66), roughness: 0.36 });
    const pcb = new THREE.Mesh(new THREE.BoxGeometry(7.2, 3.8, 0.4), pcbMat);
    pcb.position.y = 2.2;
    pcb.castShadow = true;
    pcb.receiveShadow = true;
    this.addDarkEdges(pcb, 18, 0x061b33, 0.55);
    sonarGroup.add(pcb);

    // Brushed aluminum transducer barrels with dark contour & recessed acoustic mesh
    const cylMat = new THREE.MeshStandardMaterial({ color: this.c(0xc2c7d0), metalness: 0.80, roughness: 0.22 });
    const screenMat = new THREE.MeshStandardMaterial({ color: this.c(0x232834), roughness: 0.85 });
    const ringMat = new THREE.MeshStandardMaterial({ color: this.c(0x2d3340), roughness: 0.7 });

    [-2.0, 2.0].forEach(ox => {
      const t = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 1.05, 1.8, 28), cylMat);
      t.rotation.x = Math.PI / 2;
      t.position.set(ox, 2.2, 1.0);
      t.castShadow = true;
      t.receiveShadow = true;
      sonarGroup.add(t);

      const screen = new THREE.Mesh(new THREE.CylinderGeometry(0.90, 0.90, 0.08, 24), screenMat);
      screen.rotation.x = Math.PI / 2;
      screen.position.set(ox, 2.2, 1.92);
      sonarGroup.add(screen);

      const innerGrid = new THREE.Mesh(
        new THREE.TorusGeometry(0.48, 0.05, 8, 20),
        new THREE.MeshStandardMaterial({ color: this.c(0x4b5565), roughness: 0.5 })
      );
      innerGrid.position.set(ox, 2.2, 1.97);
      sonarGroup.add(innerGrid);

      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.92, 0.09, 12, 28), ringMat);
      rim.position.set(ox, 2.2, 1.93);
      sonarGroup.add(rim);
    });

    // 10MHz crystal oscillator can between barrels
    const xtalMat = new THREE.MeshStandardMaterial({ color: this.c(0xb4bcc8), metalness: 0.82, roughness: 0.22 });
    const xtal = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 1.0, 16), xtalMat);
    xtal.position.set(0, 2.6, 0.35);
    sonarGroup.add(xtal);

    // 4-pin charcoal header shroud & metallic pins into breadboard
    const hdrBlock = new THREE.Mesh(
      new THREE.BoxGeometry(0.55, 0.32, 2.6),
      new THREE.MeshStandardMaterial({ color: this.c(0x323845), roughness: 0.62 })
    );
    hdrBlock.position.set(0, 0.38, 0);
    this.addDarkEdges(hdrBlock, 18, 0x161a24, 0.55);
    sonarGroup.add(hdrBlock);

    const pinMat = new THREE.MeshStandardMaterial({ color: this.c(0x8891a0), metalness: 0.85, roughness: 0.2 });
    for (let i = 0; i < 4; i++) {
      const pz = (i - 1.5) * 0.7;
      const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 1.0, 8), pinMat);
      pin.position.set(0, 0.5, pz);
      sonarGroup.add(pin);
    }

    this.componentsGroup.add(sonarGroup);
  }

  build3DBuzzer(anchor) {
    const pos = (anchor && anchor.isVector3) ? anchor : (anchor && anchor.x !== undefined ? anchor : this.getBreadboardHole(7, 'c'));
    const bGroup = new THREE.Group();
    bGroup.position.set(pos.x, pos.y, pos.z);

    // Sleek charcoal matte piezo cylinder
    const cylMat = new THREE.MeshStandardMaterial({ color: this.c(0x323845), roughness: 0.54 });
    const cyl = new THREE.Mesh(new THREE.CylinderGeometry(1.7, 1.7, 1.6, 32), cylMat);
    cyl.position.y = 1.1;
    cyl.castShadow = true;
    cyl.receiveShadow = true;
    bGroup.add(cyl);

    // Top beveled rim + metallic acoustic port ring
    const rimRing = new THREE.Mesh(
      new THREE.TorusGeometry(1.66, 0.05, 8, 32),
      new THREE.MeshStandardMaterial({ color: this.c(0x434b5c), roughness: 0.45 })
    );
    rimRing.rotation.x = Math.PI / 2;
    rimRing.position.y = 1.90;
    bGroup.add(rimRing);

    const hole = new THREE.Mesh(
      new THREE.CylinderGeometry(0.42, 0.42, 0.1, 16),
      new THREE.MeshBasicMaterial({ color: this.c(0x0b0e14) })
    );
    hole.position.y = 1.92;
    bGroup.add(hole);

    // Brass piezoelectric disc glint visible inside acoustic port
    const brassDisc = new THREE.Mesh(
      new THREE.CylinderGeometry(0.32, 0.32, 0.04, 16),
      new THREE.MeshStandardMaterial({ color: this.c(0xc8a446), metalness: 0.85, roughness: 0.25 })
    );
    brassDisc.position.y = 1.88;
    bGroup.add(brassDisc);

    // Crisp "+" polarity indicator
    const plusMat = new THREE.MeshBasicMaterial({ color: this.c(0xe2e8f0) });
    const plusH = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.05, 0.12), plusMat);
    plusH.position.set(0.9, 1.92, 0.5);
    bGroup.add(plusH);
    const plusV = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.05, 0.5), plusMat);
    plusV.position.set(0.9, 1.92, 0.5);
    bGroup.add(plusV);

    // Tinned terminal pins
    const pinMat = new THREE.MeshStandardMaterial({ color: this.c(0x8891a0), metalness: 0.85, roughness: 0.2 });
    [-0.6, 0.6].forEach(pz => {
      const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.8, 8), pinMat);
      pin.position.set(0, 0.2, pz);
      bGroup.add(pin);
    });

    this.componentsGroup.add(bGroup);
  }

  build3DDCMotor(anchor) {
    const pos = (anchor && anchor.isVector3) ? anchor : (anchor && anchor.x !== undefined ? anchor : this.getBreadboardHole(15, 'c'));
    const mGroup = new THREE.Group();
    mGroup.position.set(pos.x, pos.y, pos.z);

    const body = new THREE.Mesh(
      new THREE.CylinderGeometry(1.3, 1.3, 3.2, 24),
      new THREE.MeshStandardMaterial({ color: this.c(0x9ca4b2), metalness: 0.72, roughness: 0.32 })
    );
    body.position.y = 1.6;
    body.castShadow = true;
    mGroup.add(body);

    // Dark charcoal endcap base
    const endcap = new THREE.Mesh(
      new THREE.CylinderGeometry(1.32, 1.32, 0.48, 24),
      new THREE.MeshStandardMaterial({ color: this.c(0x323845), roughness: 0.68 })
    );
    endcap.position.y = 0.24;
    mGroup.add(endcap);

    this.motorFanMesh = new THREE.Group();
    this.motorFanMesh.position.y = 3.4;

    const shaft = new THREE.Mesh(
      new THREE.CylinderGeometry(0.16, 0.16, 0.8, 12),
      new THREE.MeshStandardMaterial({ color: this.c(0x4b5565), metalness: 0.85 })
    );
    this.motorFanMesh.add(shaft);

    const hub = new THREE.Mesh(
      new THREE.CylinderGeometry(0.45, 0.45, 0.28, 16),
      new THREE.MeshStandardMaterial({ color: this.c(0x2c3240), roughness: 0.5 })
    );
    hub.position.y = 0.4;
    this.motorFanMesh.add(hub);

    const bladeMat = new THREE.MeshStandardMaterial({ color: this.c(0xc81e1e), roughness: 0.32 });
    for (let i = 0; i < 3; i++) {
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.12, 2.6), bladeMat);
      blade.rotation.y = (i * Math.PI * 2) / 3;
      blade.position.y = 0.4;
      blade.castShadow = true;
      this.addDarkEdges(blade, 18, 0x3b0c0c, 0.52);
      this.motorFanMesh.add(blade);
    }

    mGroup.add(this.motorFanMesh);
    this.componentsGroup.add(mGroup);
  }

  build3DTMP36(anchor) {
    const pos = (anchor && anchor.isVector3) ? anchor : (anchor && anchor.x !== undefined ? anchor : this.getBreadboardHole(11, 'c'));
    const tGroup = new THREE.Group();
    tGroup.position.set(pos.x, pos.y, pos.z);

    // Dark charcoal TO-92 flat-front / half-cylinder back package
    const pkgMat = new THREE.MeshStandardMaterial({ color: this.c(0x333946), roughness: 0.55 });
    const halfCyl = new THREE.Mesh(
      new THREE.CylinderGeometry(0.75, 0.75, 1.6, 20, 1, false, 0, Math.PI),
      pkgMat
    );
    halfCyl.position.y = 1.6;
    halfCyl.castShadow = true;
    tGroup.add(halfCyl);

    const flatFace = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.6, 0.08), pkgMat);
    flatFace.position.set(0, 1.6, 0);
    this.addDarkEdges(flatFace, 18, 0x161a24, 0.55);
    tGroup.add(flatFace);

    // 3 silver leads
    const pinMat = new THREE.MeshStandardMaterial({ color: this.c(0x8891a0), metalness: 0.85, roughness: 0.2 });
    [-0.45, 0, 0.45].forEach(ox => {
      const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 1.0, 8), pinMat);
      pin.position.set(ox, 0.5, 0);
      tGroup.add(pin);
    });

    this.componentsGroup.add(tGroup);
  }

  build3DSG90Servo(anchor) {
    const pos = (anchor && anchor.isVector3) ? anchor : (anchor && anchor.x !== undefined ? anchor : this.getBreadboardHole(12, 'c'));
    const sGroup = new THREE.Group();
    sGroup.position.set(pos.x, pos.y, pos.z);

    // Rich TowerPro cobalt blue translucent casing with dark CAD edges
    const caseMat = new THREE.MeshStandardMaterial({
      color: this.c(0x0369a1),
      roughness: 0.32,
      metalness: 0.08,
      transparent: true,
      opacity: 0.88
    });
    const body = new THREE.Mesh(new THREE.BoxGeometry(2.8, 3.2, 1.6), caseMat);
    body.position.y = 1.8;
    body.castShadow = true;
    this.addDarkEdges(body, 18, 0x061d30, 0.58);
    sGroup.add(body);

    // Internal dark DC motor silhouette visible inside translucent casing
    const innerMotor = new THREE.Mesh(
      new THREE.CylinderGeometry(0.55, 0.55, 2.0, 16),
      new THREE.MeshStandardMaterial({ color: this.c(0x282d38), roughness: 0.6 })
    );
    innerMotor.position.set(-0.4, 1.5, 0);
    sGroup.add(innerMotor);

    // Mounting tabs with brass eyelets
    const tabGeo = new THREE.BoxGeometry(0.6, 0.2, 1.6);
    [-1.7, 1.7].forEach(tx => {
      const tab = new THREE.Mesh(tabGeo, caseMat);
      tab.position.set(tx, 2.4, 0);
      this.addDarkEdges(tab, 18, 0x061d30, 0.55);
      sGroup.add(tab);
      const eyelet = new THREE.Mesh(
        new THREE.CylinderGeometry(0.14, 0.14, 0.25, 12),
        new THREE.MeshStandardMaterial({ color: this.c(0xd4af37), metalness: 0.85 })
      );
      eyelet.position.set(tx, 2.4, 0);
      sGroup.add(eyelet);
    });

    // Output spline and ivory nylon double horn with dark center screw
    this.servoArmMesh = new THREE.Group();
    this.servoArmMesh.position.set(0, 3.5, 0);

    const hornMat = new THREE.MeshStandardMaterial({ color: this.c(0xf1efe8), roughness: 0.32 });
    const hornCenter = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.48, 0.35, 16), hornMat);
    this.servoArmMesh.add(hornCenter);

    const horn = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.24, 3.2), hornMat);
    horn.position.y = 0.1;
    this.addDarkEdges(horn, 18, 0x2a313e, 0.52);
    this.servoArmMesh.add(horn);

    const screw = new THREE.Mesh(
      new THREE.CylinderGeometry(0.16, 0.16, 0.38, 12),
      new THREE.MeshStandardMaterial({ color: this.c(0x2c3240), metalness: 0.8, roughness: 0.3 })
    );
    this.servoArmMesh.add(screw);

    sGroup.add(this.servoArmMesh);
    this.componentsGroup.add(sGroup);
  }

  build3DTrafficLight(anchor) {
    const pos = (anchor && anchor.isVector3) ? anchor : (anchor && anchor.x !== undefined ? anchor : this.getBreadboardHole(15, 'c'));
    const tlGroup = new THREE.Group();
    tlGroup.position.set(pos.x, pos.y, pos.z);

    const poleMat = new THREE.MeshStandardMaterial({ color: this.c(0x323845), roughness: 0.58 });
    const pole = new THREE.Mesh(new THREE.BoxGeometry(1.8, 5.8, 1.4), poleMat);
    pole.position.y = 2.9;
    pole.castShadow = true;
    this.addDarkEdges(pole, 18, 0x161a24, 0.55);
    tlGroup.add(pole);

    // Visor hoods over each light
    const hoodMat = new THREE.MeshStandardMaterial({ color: this.c(0x252a35), roughness: 0.65 });
    [4.5, 2.9, 1.3].forEach(hy => {
      const hood = new THREE.Mesh(new THREE.CylinderGeometry(0.58, 0.58, 0.4, 16, 1, true, 0, Math.PI), hoodMat);
      hood.rotation.z = Math.PI / 2;
      hood.position.set(0, hy + 0.25, 0.85);
      tlGroup.add(hood);
    });

    const rMat = new THREE.MeshStandardMaterial({ color: this.c(0xc81e1e), emissive: this.c(0xd32f2f), emissiveIntensity: 0.25, roughness: 0.2 });
    const yMat = new THREE.MeshStandardMaterial({ color: this.c(0xd97706), emissive: this.c(0xf59e0b), emissiveIntensity: 0.25, roughness: 0.2 });
    const gMat = new THREE.MeshStandardMaterial({ color: this.c(0x059669), emissive: this.c(0x10b981), emissiveIntensity: 0.25, roughness: 0.2 });

    this.trafficLeds = this.trafficLeds || {};
    this.trafficLeds.red = new THREE.Mesh(new THREE.SphereGeometry(0.5, 16, 16), rMat);
    this.trafficLeds.red.position.set(0, 4.5, 0.72);
    tlGroup.add(this.trafficLeds.red);

    this.trafficLeds.yellow = new THREE.Mesh(new THREE.SphereGeometry(0.5, 16, 16), yMat);
    this.trafficLeds.yellow.position.set(0, 2.9, 0.72);
    tlGroup.add(this.trafficLeds.yellow);

    this.trafficLeds.green = new THREE.Mesh(new THREE.SphereGeometry(0.5, 16, 16), gMat);
    this.trafficLeds.green.position.set(0, 1.3, 0.72);
    tlGroup.add(this.trafficLeds.green);

    this.componentsGroup.add(tlGroup);
  }

  // =========================================================================
  // DUPONT JUMPER WIRES WITH MATCHING COLORED BOOTS & BLACK COLLARS
  // =========================================================================

  renderWires(netlist) {
    this.clearWires();
    if (!netlist || !Array.isArray(netlist)) return;
    this.wireCurves = [];

    // Curated Nordic Studio Silicone Wire Palette
    const wireColorMap = {
      yellow: 0xe8a532,
      amber: 0xe89b2d,
      green: 0x2a9d5c,
      red: 0xd94b3d,
      black: 0x323b4e,
      navy: 0x323b4e,
      blue: 0x2e64c4,
      white: 0xe8ecf2,
      orange: 0xe07b22,
      purple: 0x7942c9
    };

    netlist.forEach((conn, index) => {
      // In breadboard circuits, adjacent connected leads share the tie point row directly
      if ((conn.from.includes('Resistor2') && conn.to.includes('LED_Anode')) ||
          (conn.from.includes('LED_Anode') && conn.to.includes('Resistor2'))) {
        return;
      }

      const pFrom = this.resolvePinPosition(conn.from);
      const pTo = this.resolvePinPosition(conn.to);

      if (pFrom && pTo) {
        let colHex = wireColorMap[conn.color.toLowerCase()] || 0x2e64c4;
        if (this.activeLesson && (this.activeLesson.id === 5 || this.activeLesson.slug === 'mix-colours' || (this.activeLesson.hash && this.activeLesson.hash.includes('rgb')))) {
          if (conn.from.includes('D9') || conn.to.includes('D9')) colHex = 0xe26247;
          else if (conn.from.includes('D10') || conn.to.includes('D10')) colHex = 0x2a9d5c;
          else if (conn.from.includes('D11') || conn.to.includes('D11')) colHex = 0x2e64c4;
          else if (conn.from.includes('GND') || conn.to.includes('GND')) colHex = 0x323b4e;
        } else if (this.activeLesson && (this.activeLesson.id === 4 || this.activeLesson.slug === 'turn-a-knob' || (this.activeLesson.hash && this.activeLesson.hash.includes('knob')))) {
          if (conn.from.includes('D9') || conn.to.includes('D9')) colHex = 0xe8a532;
          if (conn.to.includes('A0') || conn.from.includes('A0')) colHex = 0x2a9d5c;
          if (conn.from.includes('5V') || conn.to.includes('5V')) colHex = 0xd94b3d;
          if (conn.from.includes('GND') || conn.to.includes('GND')) colHex = 0x323b4e;
          if (conn.isBridge || conn.from.includes('Bridge') || conn.to.includes('Bridge')) colHex = 0x323b4e;
        } else if (this.activeLesson && (this.activeLesson.id === 2 || this.activeLesson.slug === 'blink-an-led' || (this.activeLesson.hash && this.activeLesson.hash.includes('blink')))) {
          if (conn.from.includes('D13') || conn.to.includes('D13')) colHex = 0xe89b2d;
          if (conn.from.includes('GND') || conn.to.includes('GND')) colHex = 0x323b4e;
        }
        this.createCurved3DWire(pFrom, pTo, colHex, index, conn);
      }
    });

    if (this.flowActive) {
      this.rebuildFlowParticles();
    }
  }

  clearWires() {
    this.wireCurves = [];
    if (this.flowParticlesGroup) {
      while (this.flowParticlesGroup.children.length > 0) {
        this.flowParticlesGroup.remove(this.flowParticlesGroup.children[0]);
      }
    }
    while (this.wiresGroup.children.length > 0) {
      const child = this.wiresGroup.children[0];
      if (child.geometry && typeof child.geometry.dispose === 'function') child.geometry.dispose();
      if (child.children && child.children.length > 0) {
        child.children.forEach(c => {
          if (c.geometry && typeof c.geometry.dispose === 'function') c.geometry.dispose();
        });
      }
      this.wiresGroup.remove(child);
    }
  }

  resolvePinPosition(pinName) {
    if (!pinName) return this.getBreadboardHole(15, 'a');
    const clean = pinName.trim();

    // Lesson-specific pin overrides for realistic procedural layout
    if (this.activeLesson && (this.activeLesson.id === 2 || this.activeLesson.slug === 'blink-an-led' || (this.activeLesson.hash && this.activeLesson.hash.includes('blink')))) {
      if (clean.includes('Resistor1') || clean.includes('Res_In')) return this.getBreadboardHole(10, 'a');
      if (clean.includes('Resistor2') || clean.includes('Res_Out')) return this.getBreadboardHole(14, 'b');
      if (clean.includes('LED_Anode')) return this.getBreadboardHole(14, 'd');
      if (clean.includes('LED_Cathode')) return this.getBreadboardHole(16, 'a');
    }

    if (this.pinPositions[clean]) {
      return this.pinPositions[clean].clone();
    }
    if (clean === "Uno.GND" || clean === "GND" || clean === "Uno.GND1") {
      return (this.pinPositions["Uno.GND1"] || this.pinPositions["Uno.GND2"] || this.pinPositions["Uno.GND_DIG"]).clone();
    }
    if (clean === "Uno.D9" || clean === "Uno.~9" || clean === "Uno.~D9" || clean === "D9" || clean === "~9" || clean === "~D9") {
      return this.pinPositions["Uno.D9"].clone();
    }
    if (clean === "Uno.5V" || clean === "5V") {
      return this.pinPositions["Uno.5V"].clone();
    }
    if (clean === "Uno.A0" || clean === "A0") {
      return this.pinPositions["Uno.A0"].clone();
    }
    if (clean === "Uno.D13" || clean === "D13") {
      return this.pinPositions["Uno.D13"].clone();
    }
    if (clean === "Uno.D2" || clean === "D2") {
      return this.pinPositions["Uno.D2"].clone();
    }
    if (clean === "Uno.D8" || clean === "D8") {
      return this.pinPositions["Uno.D8"].clone();
    }
    if (clean === "Uno.D10" || clean === "Uno.~10" || clean === "D10") {
      return this.pinPositions["Uno.D10"].clone();
    }
    if (clean === "Uno.D11" || clean === "Uno.~11" || clean === "D11") {
      return this.pinPositions["Uno.D11"].clone();
    }

    for (const key of Object.keys(this.pinPositions)) {
      if (key.endsWith(clean) || key.includes(clean)) {
        return this.pinPositions[key].clone();
      }
    }

    if (clean.toLowerCase().includes('pot')) return this.getBreadboardHole(10, 'a');
    if (clean.toLowerCase().includes('res')) return this.getBreadboardHole(15, 'a');
    if (clean.toLowerCase().includes('led')) return this.getBreadboardHole(18, 'c');
    if (clean.toLowerCase().includes('btn')) return this.getBreadboardHole(8, 'a');

    return this.getBreadboardHole(15, 'a');
  }

  createCurved3DWire(p1, p2, colorHex, wireIndex = 0, conn = null) {
    const dist = p1.distanceTo(p2);
    // Skip zero-distance internal row connections
    if (dist < 0.6) return;

    const isBridge = !!(conn && (conn.isBridge || (conn.from && conn.from.includes('Bridge')) || (conn.to && conn.to.includes('Bridge'))));

    if (isBridge) {
      // Sleek low-profile jumper bridge wire on the breadboard
      const pinMat = new THREE.MeshStandardMaterial({ color: this.c(0x101319), roughness: 0.6 });
      const tipGeo = new THREE.CylinderGeometry(0.08, 0.08, 0.32, 12);

      const p1Mesh = new THREE.Mesh(tipGeo, pinMat);
      p1Mesh.position.copy(p1);
      p1Mesh.position.y += 0.14;
      this.wiresGroup.add(p1Mesh);

      const p2Mesh = new THREE.Mesh(tipGeo, pinMat);
      p2Mesh.position.copy(p2);
      p2Mesh.position.y += 0.14;
      this.wiresGroup.add(p2Mesh);

      const startPoint = p1.clone();
      startPoint.y += 0.28;
      const endPoint = p2.clone();
      endPoint.y += 0.28;

      const pTakeoff = startPoint.clone();
      pTakeoff.y += 0.22;
      const pLanding = endPoint.clone();
      pLanding.y += 0.22;

      const apexY = Math.max(startPoint.y, endPoint.y) + 0.45;
      const pMid = new THREE.Vector3(
        (startPoint.x + endPoint.x) * 0.5 + 0.30,
        apexY,
        (startPoint.z + endPoint.z) * 0.5
      );

      const curve = new THREE.CatmullRomCurve3([startPoint, pTakeoff, pMid, pLanding, endPoint], false, 'centripetal', 0.5);
      const tubeGeo = new THREE.TubeGeometry(curve, 32, 0.16, 12, false);
      const tubeMat = new THREE.MeshStandardMaterial({
        color: this.c(colorHex),
        roughness: 0.28,
        metalness: 0.04
      });

      const wireMesh = new THREE.Mesh(tubeGeo, tubeMat);
      wireMesh.castShadow = true;
      wireMesh.receiveShadow = true;
      wireMesh.userData = { wireIndex, conn, curve };
      this.wiresGroup.add(wireMesh);

      if (!this.wireCurves) this.wireCurves = [];
      this.wireCurves.push({ curve, colorHex });
      return;
    }

    // 1. Hyper-Realistic DuPont Connector Housing (Beveled molded boot, grip ridges & silver crimp window)
    const polymerGrain = this.createPolymerGrainTexture();
    const bootShape = this.createRoundedRectShape(0.32, 0.32, 0.04);
    const bootGeo = new THREE.ExtrudeGeometry(bootShape, {
      depth: 0.76,
      bevelEnabled: true,
      bevelThickness: 0.03,
      bevelSize: 0.03,
      bevelSegments: 2
    });
    bootGeo.rotateX(Math.PI / 2);
    bootGeo.translate(0, 0.38, 0);

    const bootMat = new THREE.MeshStandardMaterial({ color: this.c(0x282d38), roughness: 0.48, bumpMap: polymerGrain, bumpScale: 0.01 });
    const collarMat = new THREE.MeshStandardMaterial({ color: this.c(colorHex), roughness: 0.28 });
    const collarGeo = new THREE.CylinderGeometry(0.17, 0.22, 0.28, 20);
    const metalMat = new THREE.MeshStandardMaterial({ color: this.c(0xb4bcc8), metalness: 0.88, roughness: 0.18 });

    const buildBoot = (pt) => {
      const bGroup = new THREE.Group();
      bGroup.position.copy(pt);
      bGroup.position.y += 0.38;

      const bMesh = new THREE.Mesh(bootGeo, bootMat);
      bMesh.castShadow = true;
      bMesh.receiveShadow = true;
      bGroup.add(bMesh);

      // Tiny Metallic Crimp Contact visible inside side inspection slot
      const latch = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.26, 0.05), metalMat);
      latch.position.set(0, 0, 0.18);
      bGroup.add(latch);

      // Conical Strain-Relief Collar
      const collar = new THREE.Mesh(collarGeo, collarMat);
      collar.position.set(0, 0.48, 0);
      collar.castShadow = true;
      bGroup.add(collar);

      this.wiresGroup.add(bGroup);
    };

    buildBoot(p1);
    buildBoot(p2);

    // Gold Pin Tips into socket
    const goldPinMat = new THREE.MeshStandardMaterial({ color: this.c(0xd4af37), roughness: 0.25, metalness: 0.85 });
    const pinTipGeo = new THREE.CylinderGeometry(0.06, 0.06, 0.4, 8);

    const tip1 = new THREE.Mesh(pinTipGeo, goldPinMat);
    tip1.position.copy(p1);
    this.wiresGroup.add(tip1);

    const tip2 = new THREE.Mesh(pinTipGeo, goldPinMat);
    tip2.position.copy(p2);
    this.wiresGroup.add(tip2);

    // 2. Realistic Sleek 24-AWG Jumper Wire Spline with Natural Arch & Lateral Separation
    const startPoint = p1.clone();
    startPoint.y += 0.88;

    const endPoint = p2.clone();
    endPoint.y += 0.88;

    const dirX = endPoint.x - startPoint.x;
    const dirZ = endPoint.z - startPoint.z;
    const perpX = -dirZ / (dist || 1);
    const perpZ = dirX / (dist || 1);

    let apexY, bowAmount;

    if (this.activeLesson && (this.activeLesson.id === 2 || this.activeLesson.slug === 'blink-an-led' || (this.activeLesson.hash && this.activeLesson.hash.includes('blink')))) {
      if (conn && (conn.from.includes('D13') || conn.to.includes('D13'))) {
        apexY = Math.max(startPoint.y, endPoint.y) + 2.8;
        bowAmount = -0.42;
      } else if (conn && (conn.from.includes('GND') || conn.to.includes('GND'))) {
        apexY = Math.max(startPoint.y, endPoint.y) + 3.1;
        bowAmount = 0.48;
      }
    } else if (conn && (conn.from.includes('A0') || conn.to.includes('A0'))) {
      // Tallest arch for analog wiper wire
      apexY = Math.max(startPoint.y, endPoint.y) + 3.8;
      bowAmount = -0.65;
    } else if (conn && (conn.from.includes('5V') || conn.to.includes('5V'))) {
      // High arch for 5V power wire
      apexY = Math.max(startPoint.y, endPoint.y) + 3.1;
      bowAmount = 0.75;
    } else if (conn && (conn.from.includes('D9') || conn.to.includes('D9'))) {
      // Clean sweeping arch from digital pin 9
      apexY = Math.max(startPoint.y, endPoint.y) + 3.0;
      bowAmount = -0.35;
    } else if (conn && (conn.from.includes('GND') || conn.to.includes('GND'))) {
      // Low smooth arch for ground wire
      apexY = Math.max(startPoint.y, endPoint.y) + 2.3;
      bowAmount = 0.25;
    } else {
      apexY = Math.max(startPoint.y, endPoint.y) + Math.min(dist * 0.16 + 0.6, 2.5) + (wireIndex % 3) * 0.22;
      const bowSign = (wireIndex % 2 === 0) ? 1 : -1;
      bowAmount = Math.min(dist * 0.08, 0.85) * bowSign;
    }

    const pTakeoff = startPoint.clone();
    pTakeoff.y += 0.85;

    const pMid = new THREE.Vector3(
      (startPoint.x + endPoint.x) * 0.5 + perpX * bowAmount,
      apexY,
      (startPoint.z + endPoint.z) * 0.5 + perpZ * bowAmount
    );

    const pLanding = endPoint.clone();
    pLanding.y += 0.85;

    const curve = new THREE.CatmullRomCurve3(
      [startPoint, pTakeoff, pMid, pLanding, endPoint],
      false,
      'centripetal',
      0.5
    );

    // Chunky, hyper-realistic satin-insulated 22-AWG jumper cable
    const tubeGeo = new THREE.TubeGeometry(curve, 64, 0.24, 20, false);
    const tubeMat = new THREE.MeshStandardMaterial({
      color: this.c(colorHex),
      roughness: 0.22,
      metalness: 0.04
    });

    const wireMesh = new THREE.Mesh(tubeGeo, tubeMat);
    wireMesh.castShadow = true;
    wireMesh.receiveShadow = true;
    wireMesh.userData = { wireIndex, conn, curve };
    this.wiresGroup.add(wireMesh);

    if (!this.wireCurves) this.wireCurves = [];
    this.wireCurves.push({ curve, colorHex });
  }

  updateCalloutBadges() {
    if (!this.camera || !this.renderer) return;

    // If 2D Schematic mode is active, hide callout badges to prevent text collisions
    const schematic = document.getElementById('schematic-container');
    const is2D = schematic && schematic.style.display === 'flex';
    const legacyOverlay = document.querySelector('.pin-callout-overlay');
    if (is2D) {
      if (legacyOverlay) legacyOverlay.style.display = 'none';
      return;
    }

    const canvasRect = this.renderer.domElement.getBoundingClientRect();
    const width = canvasRect.width;
    const height = canvasRect.height;
    if (width === 0 || height === 0) return;

    const projectToScreen = (v3) => {
      if (!v3) return null;
      const v = v3.clone().project(this.camera);
      return {
        x: (v.x * 0.5 + 0.5) * width,
        y: (-(v.y * 0.5) + 0.5) * height,
        visible: v.z < 1.0
      };
    };

    let svgLinesHtml = '';
    const addSvgLine = (fromX, fromY, toX, toY) => {
      svgLinesHtml += `
        <line x1="${fromX}" y1="${fromY}" x2="${toX}" y2="${toY}" stroke="#334155" stroke-width="1.2" stroke-linecap="round" />
        <circle cx="${toX}" cy="${toY}" r="3.5" fill="#00E5FF" stroke="#1E293B" stroke-width="1" />
      `;
    };

    // Update PIN ~9 (PWM) - Clamped bounds & positioned below wire trajectory
    const posPwm = projectToScreen(this.pinPositions["Uno.D9"]);
    const badgePwm = document.getElementById('badge-pin-pwm');
    if (badgePwm && posPwm && posPwm.visible) {
      const badgeX = Math.max(12, Math.min(width - 150, posPwm.x + 36));
      const badgeY = Math.max(16, Math.min(height - 35, posPwm.y + 14));
      badgePwm.style.transform = `translate(${badgeX}px, ${badgeY}px)`;
      badgePwm.style.display = 'flex';
      addSvgLine(badgeX, badgeY + 12, posPwm.x, posPwm.y);
    }

    // Update PIN A0 - Clamped bounds
    const posA0 = projectToScreen(this.pinPositions["Uno.A0"]);
    const badgeA0 = document.getElementById('badge-pin-a0');
    if (badgeA0 && posA0 && posA0.visible) {
      const badgeX = Math.max(12, Math.min(width - 130, posA0.x + 36));
      const badgeY = Math.max(16, Math.min(height - 35, posA0.y + 12));
      badgeA0.style.transform = `translate(${badgeX}px, ${badgeY}px)`;
      badgeA0.style.display = 'flex';
      addSvgLine(badgeX, badgeY + 12, posA0.x, posA0.y);
    }

    // Update POTENTIOMETER tag - Clamped at top edge so it never clips off-screen
    const posPot = projectToScreen(this.calloutTargets["POT"] || this.pinPositions["Breadboard.Pot_Leg2"]);
    const tagPot = document.getElementById('tag-pot');
    if (tagPot && posPot && posPot.visible) {
      const badgeX = Math.max(12, Math.min(width - 165, posPot.x + 48));
      const badgeY = Math.max(18, Math.min(height - 35, posPot.y - 14));
      tagPot.style.transform = `translate(${badgeX}px, ${badgeY}px)`;
      tagPot.style.display = 'flex';
      addSvgLine(badgeX, badgeY + 12, posPot.x, posPot.y);
    }

    // Update LED tag - Clamped bounds
    const posLed = projectToScreen(this.calloutTargets["LED"] || this.pinPositions["Breadboard.LED_Anode"]);
    const tagLed = document.getElementById('tag-led');
    if (tagLed && posLed && posLed.visible) {
      const badgeX = Math.max(12, Math.min(width - 120, posLed.x + 36));
      const badgeY = Math.max(18, Math.min(height - 35, posLed.y - 12));
      tagLed.style.transform = `translate(${badgeX}px, ${badgeY}px)`;
      tagLed.style.display = 'flex';
      addSvgLine(badgeX, badgeY + 12, posLed.x, posLed.y);
    }

    const svg = document.getElementById('callout-lines-svg');
    if (svg) {
      svg.innerHTML = svgLinesHtml;
    }
  }

  // =========================================================================
  // INTERACTIVE 3D HARDWARE BUTTONS & POTENTIOMETER
  // =========================================================================

  pressResetButton() {
    if (!this.resetButtonMesh) return;
    this.resetButtonMesh.position.y = 1.24;
    setTimeout(() => {
      if (this.resetButtonMesh) this.resetButtonMesh.position.y = 1.35;
    }, 180);
  }

  pressPushButton(isPressed) {
    if (!this.buttonMesh) return;
    this.buttonMesh.position.y = isPressed ? 1.28 : 1.50;
  }

  setupPotentiometerInteraction() {
    const dom = this.renderer.domElement;

    const onPointerDown = (clientX, clientY) => {
      const rect = dom.getBoundingClientRect();
      this.mouse.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      this.mouse.y = -((clientY - rect.top) / rect.height) * 2 + 1;

      this.raycaster.setFromCamera(this.mouse, this.camera);

      // 1. Check Potentiometer Knob
      if (this.potKnobMesh) {
        const intersects = this.raycaster.intersectObjects(this.potKnobMesh.children, true);
        if (intersects.length > 0) {
          this.potIsDragging = true;
          if (this.controls) this.controls.enabled = false;

          const knobWorldPos = new THREE.Vector3();
          this.potKnobMesh.getWorldPosition(knobWorldPos);
          const screenPos = knobWorldPos.clone().project(this.camera);
          const screenX = (screenPos.x * 0.5 + 0.5) * rect.width + rect.left;
          const screenY = (-(screenPos.y * 0.5) + 0.5) * rect.height + rect.top;

          this.potKnobCenter = { x: screenX, y: screenY };
          this.potPrevAngle = Math.atan2(clientY - screenY, clientX - screenX);
          return true;
        }
      }
      return false;
    };

    const onPointerMove = (clientX, clientY) => {
      if (!this.potIsDragging || !this.potKnobCenter) return;
      const currAngle = Math.atan2(clientY - this.potKnobCenter.y, clientX - this.potKnobCenter.x);
      const deltaAngle = Math.atan2(Math.sin(currAngle - this.potPrevAngle), Math.cos(currAngle - this.potPrevAngle));
      this.potPrevAngle = currAngle;

      const sweepRad = (270 * Math.PI) / 180;
      const scale = 1023 / sweepRad;
      this.potCurrentAngle = Math.max(0, Math.min(1023, this.potCurrentAngle + deltaAngle * scale));
      this.updatePotKnob(this.potCurrentAngle);
      this.updateLedState(Math.floor(this.potCurrentAngle / 4));

      const potSlider = document.getElementById('main-sensor-range') || document.getElementById('telemetry-pot-slider');
      if (potSlider) {
        potSlider.value = Math.round(this.potCurrentAngle);
        potSlider.dispatchEvent(new Event('input'));
      }
    };

    const onPointerUp = () => {
      if (this.potIsDragging) {
        this.potIsDragging = false;
        if (this.controls) this.controls.enabled = true;
      }
      if (this.buttonIsPressed) {
        this.buttonIsPressed = false;
        this.pressPushButton(false);
        if (typeof this.onPushButtonUp === 'function') this.onPushButtonUp();
      }
    };

    dom.addEventListener('mousedown', (e) => {
      if (onPointerDown(e.clientX, e.clientY)) return;

      // 2. Check 3D Arduino Uno Reset Button
      if (this.resetButtonMesh) {
        const hitReset = this.raycaster.intersectObject(this.resetButtonMesh, false);
        if (hitReset.length > 0) {
          this.pressResetButton();
          if (typeof this.onResetClick === 'function') this.onResetClick();
          return;
        }
      }

      // 3. Check 3D Breadboard Push Button (Lesson 3)
      if (this.buttonMesh) {
        const hitBtn = this.raycaster.intersectObject(this.buttonMesh, false);
        if (hitBtn.length > 0) {
          this.buttonIsPressed = true;
          this.pressPushButton(true);
          if (typeof this.onPushButtonDown === 'function') this.onPushButtonDown();
          return;
        }
      }

      // 4. Check Wire Cutter Tool (Snip 3D Wire)
      if (window.appCircuitBuilder && window.appCircuitBuilder.activeTool === 'cutter') {
        const hitWire = this.raycaster.intersectObjects(this.wiresGroup.children, true);
        if (hitWire.length > 0) {
          let root = hitWire[0].object;
          while (root && root.parent && root.parent !== this.wiresGroup) {
            root = root.parent;
          }
          if (root && root.userData && root.userData.conn) {
            window.appCircuitBuilder.removeWire(root.userData.conn.id);
            if (window.audioSynth) window.audioSynth.triggerTone(320, 0.06);
            return;
          } else if (window.appCircuitBuilder.userWires.length > 0) {
            const w = window.appCircuitBuilder.userWires[0];
            window.appCircuitBuilder.removeWire(w.id);
            if (window.audioSynth) window.audioSynth.triggerTone(320, 0.06);
            return;
          }
        }
      }

      // 5. Check Wire Connect Tool (Pick terminal pin in 3D)
      if (window.appCircuitBuilder && window.appCircuitBuilder.activeTool === 'wire') {
        const hits = this.raycaster.intersectObjects([this.boardGroup, this.breadboardGroup], true);
        if (hits.length > 0) {
          const hitPoint = hits[0].point;
          let closestPin = null;
          let minDist = 3.2;
          for (const [pinName, pos] of Object.entries(this.pinPositions)) {
            const d = hitPoint.distanceTo(pos);
            if (d < minDist) {
              minDist = d;
              closestPin = pinName;
            }
          }
          if (closestPin) {
            window.appCircuitBuilder.handlePinClick(closestPin);
            if (window.audioSynth) window.audioSynth.triggerTone(659.25, 0.05);
            return;
          }
        }
      }
    });

    window.addEventListener('mousemove', (e) => onPointerMove(e.clientX, e.clientY));
    window.addEventListener('mouseup', onPointerUp);

    dom.addEventListener('touchstart', (e) => {
      if (e.touches && e.touches.length > 0) {
        if (onPointerDown(e.touches[0].clientX, e.touches[0].clientY)) {
          e.preventDefault();
        }
      }
    }, { passive: false });

    window.addEventListener('touchmove', (e) => {
      if (this.potIsDragging && e.touches && e.touches.length > 0) {
        onPointerMove(e.touches[0].clientX, e.touches[0].clientY);
        e.preventDefault();
      }
    }, { passive: false });

    window.addEventListener('touchend', onPointerUp);
  }

  // =========================================================================
  // REAL-TIME HARDWARE STATE TELEMETRY HOOKS
  // =========================================================================

  updateLedState(dutyCycle = 0, colorHex = null) {
    if (this.ledMesh && this.ledLight) {
      const norm = Math.max(0, Math.min(1, dutyCycle / 255));
      this.ledMesh.material.emissiveIntensity = 0.08 + norm * 3.8;
      this.ledLight.intensity = norm * 4.5;
      if (this.ledGlowSprite) {
        this.ledGlowSprite.material.opacity = norm * 0.65;
        const s = 3.2 + norm * 2.8;
        this.ledGlowSprite.scale.set(s, s, 1);
      }
      if (colorHex) {
        const linearCol = this.c(colorHex);
        this.ledMesh.material.color.copy(linearCol);
        this.ledMesh.material.emissive.copy(linearCol);
        this.ledLight.color.copy(linearCol);
        if (this.ledGlowSprite) this.ledGlowSprite.material.color.copy(linearCol);
      }
    }
  }

  updateUnoBuiltinLed(state) {
    if (this.lLed) {
      this.lLed.material.emissiveIntensity = state ? 2.5 : 0.2;
    }
  }

  flashTxRx() {
    if (this.txLed) {
      this.txLed.material.emissiveIntensity = 2.2;
      setTimeout(() => {
        if (this.txLed) this.txLed.material.emissiveIntensity = 0.2;
      }, 40);
    }
  }

  updatePotKnob(rawAngle0to1023) {
    this.potCurrentAngle = Math.max(0, Math.min(1023, rawAngle0to1023));
    if (this.potKnobMesh) {
      // 270 degree sweep: -135° (0) to +135° (1023) matching reference app
      const angleDeg = (this.potCurrentAngle / 1023) * 270 - 135;
      this.potKnobMesh.rotation.y = -angleDeg * (Math.PI / 180);
    }
  }

  updateServoAngle(angleDeg) {
    if (this.servoArmMesh) {
      this.servoArmMesh.rotation.y = (angleDeg * Math.PI) / 180;
    }
  }

  setButtonPressed(pressed) {
    if (this.buttonMesh) {
      this.buttonMesh.position.y = pressed ? 1.28 : 1.50;
    }
  }

  updateTrafficLight(state) {
    if (!this.trafficLeds.red) return;
    this.trafficLeds.red.material.emissiveIntensity = (state === 'red') ? 2.5 : 0.1;
    this.trafficLeds.yellow.material.emissiveIntensity = (state === 'yellow') ? 2.5 : 0.1;
    this.trafficLeds.green.material.emissiveIntensity = (state === 'green') ? 2.5 : 0.1;
  }

  // =========================================================================
  // CAMERA HUD CONTROLS & KEYBOARD SHORTCUTS
  // =========================================================================

  resetCamera() {
    if (this.controls) {
      const width = this.container ? this.container.clientWidth : 900;
      const height = this.container ? this.container.clientHeight : 600;
      const aspect = width / (height || 1);
      const mobileScale = aspect < 1.25 ? Math.min(1.55, 1.25 / Math.max(0.65, aspect)) : 1.0;
      this.controls.reset();
      this.camera.position.set(-1.0 * mobileScale, 24.5 * mobileScale, 26.8 * mobileScale);
      this.controls.target.set(0.2, 0.8, -0.2);
      this.controls.update();
    }
  }

  rotateCamera(deltaAngle) {
    if (!this.camera || !this.controls) return;
    const target = this.controls.target;
    const offset = this.camera.position.clone().sub(target);
    offset.applyAxisAngle(new THREE.Vector3(0, 1, 0), deltaAngle);
    this.camera.position.copy(target).add(offset);
    this.camera.lookAt(target);
    this.controls.update();
  }

  zoomCamera(factor) {
    if (!this.camera) return;
    // Apply a gentler factor for smooth, controlled incremental zooming
    const softenedFactor = 1.0 + (factor - 1.0) * 0.45;
    this.camera.position.multiplyScalar(softenedFactor);
    const len = this.camera.position.length();
    if (len < 12) this.camera.position.setLength(12);
    if (len > 80) this.camera.position.setLength(80);
    if (this.controls) this.controls.update();
  }

  setFlowActive(active) {
    this.flowActive = !!active;
    if (!this.flowParticlesGroup) {
      this.flowParticlesGroup = new THREE.Group();
      this.scene.add(this.flowParticlesGroup);
    }
    this.flowParticlesGroup.visible = this.flowActive;
    if (this.flowActive) {
      this.rebuildFlowParticles();
    }
  }

  rebuildFlowParticles() {
    if (!this.flowParticlesGroup) return;
    while (this.flowParticlesGroup.children.length > 0) {
      const child = this.flowParticlesGroup.children[0];
      if (child.geometry) child.geometry.dispose();
      this.flowParticlesGroup.remove(child);
    }
    if (!this.wireCurves || this.wireCurves.length === 0) return;

    const particleGeo = new THREE.SphereGeometry(0.24, 8, 8);
    const particleMat = new THREE.MeshBasicMaterial({ color: 0x00e5ff });

    this.flowParticles = [];
    this.wireCurves.forEach((wc, cIdx) => {
      // 3 glowing pulses along each wire
      for (let i = 0; i < 3; i++) {
        const mesh = new THREE.Mesh(particleGeo, particleMat.clone());
        mesh.material.color.setHex(0x38bdf8);
        this.flowParticlesGroup.add(mesh);
        this.flowParticles.push({
          mesh,
          curve: wc.curve,
          offset: i / 3,
          speed: 0.32 + (cIdx % 3) * 0.06
        });
      }
    });
  }

  setupKeyboardControls() {
    window.addEventListener('keydown', (e) => {
      const activeTag = document.activeElement ? document.activeElement.tagName.toLowerCase() : '';
      if (activeTag === 'input' || activeTag === 'textarea') return;

      const panSpeed = 1.2;
      const rotSpeed = 0.05;

      switch (e.key.toLowerCase()) {
        case 'w':
          this.camera.position.z -= panSpeed;
          if (this.controls) this.controls.target.z -= panSpeed;
          break;
        case 's':
          this.camera.position.z += panSpeed;
          if (this.controls) this.controls.target.z += panSpeed;
          break;
        case 'a':
          this.camera.position.x -= panSpeed;
          if (this.controls) this.controls.target.x -= panSpeed;
          break;
        case 'd':
          this.camera.position.x += panSpeed;
          if (this.controls) this.controls.target.x += panSpeed;
          break;
        case 'q':
          this.rotateCamera(rotSpeed * 2);
          break;
        case 'e':
          this.rotateCamera(-rotSpeed * 2);
          break;
      }
    });
  }

  onWindowResize() {
    if (!this.container || !this.renderer || !this.camera) return;
    const width = this.container.clientWidth;
    const height = this.container.clientHeight;
    if (width === 0 || height === 0) return;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
    this.updateCalloutBadges();
  }

  animate() {
    this.animationFrameId = requestAnimationFrame(() => this.animate());

    if (this.controls) {
      this.controls.update();
    }

    if (this.motorFanMesh) {
      this.motorFanMesh.rotation.y += 0.35;
    }

    // Animated Electric Current Flow Pulses
    if (this.flowActive && this.flowParticles && this.flowParticles.length > 0) {
      const now = performance.now() * 0.001;
      this.flowParticles.forEach(p => {
        const t = (now * p.speed + p.offset) % 1.0;
        const pt = p.curve.getPointAt(t);
        p.mesh.position.copy(pt);
      });
    }

    this.updateCalloutBadges();
    if (typeof window.update3DCallouts === 'function') {
      window.update3DCallouts();
    }

    if (this.renderer && this.scene && this.camera) {
      this.renderer.render(this.scene, this.camera);
    }
  }
}

window.Arduino3DWorkbench = Arduino3DWorkbench;
