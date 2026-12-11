window.OrbitalViewer = {
    scene: null,
    camera: null,
    renderer: null,
    controls: null,
    animationId: null,
    currentOrbitalGroup: null,
    slicePlane1: null,
    slicePlane2: null,
    currentElementRadius: 100, // default 100 pm

    // Modal state
    modalScene: null,
    modalCamera: null,
    modalRenderer: null,
    modalControls: null,
    modalAnimationId: null,
    modalCurrentOrbitalGroup: null,
    modalSlicePlane1: null,
    modalSlicePlane2: null,
    modalCurrentN: 2,
    modalCurrentL: 1,
    modalCurrentM: 1,
    modalBindingEnergy_eV: 13.6,

    _getDefaultM: function(l) {
        return l === 1 ? 1 : 0;
    },

    _normalizeSingleM: function(l, mParam) {
        if (mParam === undefined || mParam === null || mParam === 'all' || mParam === '') {
            return this._getDefaultM(l);
        }
        const parsed = parseInt(mParam, 10);
        if (isNaN(parsed)) return this._getDefaultM(l);
        return Math.max(-l, Math.min(l, parsed));
    },

    init: function(containerId) {
        const container = document.getElementById(containerId);
        if (!container) return;

        if (this.renderer) return;

        this.scene = new THREE.Scene();

        let width = container.clientWidth || 300;
        let height = container.clientHeight || 200;

        this.camera = new THREE.PerspectiveCamera(45, width / height, 0.05, 1000);
        this.camera.position.z = 8;
        this.camera.position.y = 2;
        this.camera.lookAt(0, 0, 0);

        this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "high-performance" });
        this.renderer.setSize(width, height);
        this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
        this.renderer.localClippingEnabled = true;
        container.appendChild(this.renderer.domElement);

        const ambientLight = new THREE.AmbientLight(0xffffff, 0.85);
        this.scene.add(ambientLight);

        const dirLight1 = new THREE.DirectionalLight(0xffffff, 0.9);
        dirLight1.position.set(5, 10, 7);
        this.scene.add(dirLight1);

        const dirLight2 = new THREE.DirectionalLight(0x00d4ff, 0.5);
        dirLight2.position.set(-5, -5, -5);
        this.scene.add(dirLight2);

        const axesHelper = new THREE.AxesHelper(3);
        this.scene.add(axesHelper);

        if (window.THREE && THREE.OrbitControls) {
            this.controls = new THREE.OrbitControls(this.camera, this.renderer.domElement);
            this.controls.enableDamping = true;
            this.controls.dampingFactor = 0.05;
            this.controls.autoRotate = true;
            this.controls.autoRotateSpeed = 2.0;
            this.controls.enableZoom = false; // Disable scroll-zoom in sidebar to allow page scroll

            // Smart touch handling: allow vertical scrolling to pass through to the sidebar
            const dom = this.renderer.domElement;
            let touchStartX = 0;
            let touchStartY = 0;
            dom.addEventListener('touchstart', (e) => {
                if (e.touches.length === 1) {
                    touchStartX = e.touches[0].clientX;
                    touchStartY = e.touches[0].clientY;
                }
            }, { passive: true });

            dom.addEventListener('touchmove', (e) => {
                if (e.touches.length === 1) {
                    const dx = Math.abs(e.touches[0].clientX - touchStartX);
                    const dy = Math.abs(e.touches[0].clientY - touchStartY);
                    if (dy > dx * 1.1) {
                        this.controls.enabled = false;
                    } else {
                        this.controls.enabled = true;
                    }
                }
            }, { passive: true });

            dom.addEventListener('touchend', () => {
                this.controls.enabled = true;
            }, { passive: true });
        }

        // With clipIntersection: true, only the single front-right quadrant (x > 0 && z > 0) is sliced out
        this.slicePlane1 = new THREE.Plane(new THREE.Vector3(-1, 0, 0), 0);
        this.slicePlane2 = new THREE.Plane(new THREE.Vector3(0, 0, -1), 0);

        this.drawOrbital();
        if (typeof currentView !== 'undefined' && currentView === 'electrons') {
            this.start();
        }

        window.addEventListener('resize', () => this.resize());

        const sliceToggle = document.getElementById('slice-orbital');
        if (sliceToggle && !sliceToggle.hasAttribute('data-orbital-listener')) {
            sliceToggle.setAttribute('data-orbital-listener', 'true');
            sliceToggle.addEventListener('change', () => this.drawOrbital());
        }
    },

    resize: function() {
        const container = document.getElementById('three-canvas-container');
        if (!container || !this.camera || !this.renderer) return;
        const w = container.clientWidth;
        const h = container.clientHeight;
        if (w > 0 && h > 0) {
            if (this._lastWidth === w && this._lastHeight === h) {
                return;
            }
            this._lastWidth = w;
            this._lastHeight = h;
            this.camera.aspect = w / h;
            this.camera.updateProjectionMatrix();
            this.renderer.setSize(w, h);
        }
    },

    setElement: function(elData) {
        if (!elData) return;
        this.currentElementData = elData;
        this.atomicNumber = elData.atomicNumber || 1;
        let r = 100;
        if (elData.radius) {
            if (elData.radius.calculated) r = elData.radius.calculated;
            else if (elData.radius.empirical) r = elData.radius.empirical;
            else if (elData.radius.covalent) r = elData.radius.covalent;
        }
        this.currentElementRadius = r;

        let maxN = 1;
        if (elData.electronConfiguration) {
            const parts = elData.electronConfiguration.split(' ');
            parts.forEach(p => {
                if (p.length > 0 && !p.startsWith('[')) {
                    const n = parseInt(p[0]);
                    if (!isNaN(n) && n > maxN) maxN = n;
                }
            });
        }
        this.outermostN = maxN;
    },

    _getOrientationSubLabel: function(l, mlStr) {
        const lChar = l === 0 ? 's' : (l === 1 ? 'p' : (l === 2 ? 'd' : 'f'));
        if (lChar === 's') return '';
        if (lChar === 'p') {
            if (mlStr === '1') return 'x';
            if (mlStr === '0') return 'y';
            if (mlStr === '-1') return 'z';
        }
        return ` (m=${mlStr})`;
    },

    updateInfoOverlay: function(n, l, mlStr, calculatedRadius, bindingEnergy) {
        const elNameBox = document.getElementById('oi-element');
        const orbitalBox = document.getElementById('oi-orbital');
        const radiusBox = document.getElementById('oi-radius');
        const quantumBox = document.getElementById('oi-quantum');
        const bindingBox = document.getElementById('oi-binding');
        const bindingUnit = document.getElementById('oi-binding-unit');

        if (elNameBox && this.currentElementData) {
            elNameBox.textContent = `${this.currentElementData.name} (${this.currentElementData.symbol})`;
        }

        if (orbitalBox) {
            const lChar = l === 0 ? 's' : (l === 1 ? 'p' : (l === 2 ? 'd' : 'f'));
            const orientation = this._getOrientationSubLabel(l, mlStr);
            orbitalBox.innerHTML = `${n}${lChar}<sub>${orientation}</sub>`;
        }

        if (radiusBox) {
            let formattedRadius = parseFloat(calculatedRadius.toFixed(2));
            radiusBox.textContent = `Radius: ~${formattedRadius} pm`;
        }

        if (quantumBox) {
            quantumBox.innerHTML = `n=${n}, ℓ=${l}, m<sub>ℓ</sub>=${mlStr}`;
        }

        if (bindingBox && bindingEnergy !== undefined) {
            window.currentBindingEnergy_eV = bindingEnergy;

            const updateBindingText = () => {
                const isKj = bindingUnit && bindingUnit.value === 'kJ';
                let val = window.currentBindingEnergy_eV;
                let unitStr = "eV";

                if (isKj) {
                    val *= 96.485;
                    unitStr = "kJ/mol";
                } else {
                    if (val >= 1000) {
                        val /= 1000;
                        unitStr = "keV";
                    }
                }
                bindingBox.textContent = `E ≈ -${parseFloat(val.toFixed(2))} ${unitStr}`;
            };

            if (bindingUnit && !bindingUnit.hasAttribute('data-listener-attached')) {
                bindingUnit.setAttribute('data-listener-attached', 'true');
                bindingUnit.addEventListener('change', updateBindingText);
            }

            updateBindingText();
        }
    },

    // High-resolution smooth spherical geometry (80x64 segments align nodal planes cleanly with mesh edges)
    _evalAngularHarmonic: function(lType, mType, nx, ny, nz) {
        if (lType === 0) return 1.0;
        if (lType === 1) {
            if (mType === 0) return ny;
            if (mType === 1) return nx;
            if (mType === -1) return nz;
            return ny;
        }
        if (lType === 2) {
            if (mType === 0) return (3.0 * ny * ny - 1.0) / 2.0;
            if (mType === 1) return Math.sqrt(3.0) * nx * ny;
            if (mType === -1) return Math.sqrt(3.0) * nz * ny;
            if (mType === 2) return Math.sqrt(3.0) / 2.0 * (nx * nx - nz * nz);
            if (mType === -2) return Math.sqrt(3.0) * nx * nz;
            return (3.0 * ny * ny - 1.0) / 2.0;
        }
        if (lType === 3) {
            if (mType === 0) return 0.5 * ny * (5.0 * ny * ny - 3.0);
            if (mType === 1) return Math.sqrt(6.0) / 4.0 * nx * (5.0 * ny * ny - 1.0);
            if (mType === -1) return Math.sqrt(6.0) / 4.0 * nz * (5.0 * ny * ny - 1.0);
            if (mType === 2) return Math.sqrt(15.0) / 2.0 * ny * (nx * nx - nz * nz);
            if (mType === -2) return Math.sqrt(15.0) * nx * ny * nz;
            if (mType === 3) return Math.sqrt(10.0) / 4.0 * nx * (nx * nx - 3.0 * nz * nz);
            if (mType === -3) return Math.sqrt(10.0) / 4.0 * nz * (3.0 * nx * nx - nz * nz);
            return 0.5 * ny * (5.0 * ny * ny - 3.0);
        }
        return 1.0;
    },

    _getAngularExponent: function(lType) {
        if (lType === 0) return 1.0;
        if (lType === 1) return 0.78;
        if (lType === 2) return 0.65;
        return 0.55;
    },

    _createOrbitalLobeGeometries: function(lType, mType, radius) {
        const baseGeom = new THREE.SphereGeometry(radius, 88, 72);
        const basePos = baseGeom.attributes.position;
        const baseIndex = baseGeom.index;
        const count = basePos.count;
        const angularExp = this._getAngularExponent(lType);

        const yVals = new Float32Array(count);
        const scales = new Float32Array(count);
        for (let i = 0; i < count; i++) {
            const x = basePos.getX(i);
            const y = basePos.getY(i);
            const z = basePos.getZ(i);
            const Y = this._evalAngularHarmonic(lType, mType, x / radius, y / radius, z / radius);
            yVals[i] = Y;
            scales[i] = lType === 0 ? 1.0 : Math.pow(Math.abs(Y), angularExp);
        }

        const buildSignGeometry = (signTarget) => {
            const verts = [];
            const newIndices = [];
            const interiorMap = new Int32Array(count);
            interiorMap.fill(-1);
            let clampIdx = -1;

            const pushVertex = (vx, vy, vz) => {
                const idx = verts.length / 3;
                verts.push(vx, vy, vz);
                return idx;
            };

            const getMappedVertex = (origIdx) => {
                const yv = yVals[origIdx];
                if (signTarget * yv > 1e-5) {
                    if (interiorMap[origIdx] !== -1) return interiorMap[origIdx];
                    const s = scales[origIdx];
                    const idx = pushVertex(
                        basePos.getX(origIdx) * s,
                        basePos.getY(origIdx) * s,
                        basePos.getZ(origIdx) * s
                    );
                    interiorMap[origIdx] = idx;
                    return idx;
                }
                if (clampIdx === -1) clampIdx = pushVertex(0, 0, 0);
                return clampIdx;
            };

            for (let t = 0; t < baseIndex.count; t += 3) {
                const a = baseIndex.getX(t);
                const b = baseIndex.getX(t + 1);
                const c = baseIndex.getX(t + 2);
                const ya = yVals[a] * signTarget;
                const yb = yVals[b] * signTarget;
                const yc = yVals[c] * signTarget;
                if (Math.max(ya, yb, yc) <= 1e-5) continue;

                const na = getMappedVertex(a);
                const nb = getMappedVertex(b);
                const nc = getMappedVertex(c);
                if (na === nb || nb === nc || na === nc) continue;
                newIndices.push(na, nb, nc);
            }

            if (newIndices.length === 0) return null;
            const g = new THREE.BufferGeometry();
            g.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
            g.setIndex(newIndices);
            g.computeVertexNormals();
            g.computeBoundingSphere();
            return g;
        };

        const posGeom = buildSignGeometry(1);
        const negGeom = lType === 0 ? null : buildSignGeometry(-1);
        baseGeom.dispose();
        return { posGeom, negGeom };
    },

    _buildOrbitalMeshGroup: function(n, l, mlVal, doSlice, slicePlanes, maxRadius) {
        const group = new THREE.Group();
        const colorBlue = 0x00d4ff;
        const colorRed = 0xef4444;
        const layers = Math.max(1, n - l);
        const m = this._normalizeSingleM(l, mlVal);
        const angularExp = this._getAngularExponent(l);

        const capVertexShader = `
            varying vec3 vPosition;
            void main() {
                vPosition = position;
                gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
            }
        `;

        const capFragmentShader = `
            varying vec3 vPosition;
            uniform int lType;
            uniform int mType;
            uniform float angularExp;
            uniform vec3 colorPos;
            uniform vec3 colorNeg;
            uniform float maxRadius;
            uniform float rOuter[6];
            uniform float rInner[6];
            uniform int numLayers;
            uniform int sliceAxis;

            void main() {
                float x_orb, y_orb, z_orb;
                if (sliceAxis == 0) {
                    // Cut plane on z = 0, exposed face for x >= 0
                    if (vPosition.x < 0.0) discard;
                    x_orb = vPosition.x;
                    y_orb = vPosition.y;
                    z_orb = 0.0;
                } else {
                    // Cut plane on x = 0 rotated +90deg around Y: local +x points to -z, so world z >= 0 is vPosition.x <= 0
                    if (vPosition.x > 0.0) discard;
                    x_orb = 0.0;
                    y_orb = vPosition.y;
                    z_orb = -vPosition.x;
                }

                float r = sqrt(x_orb * x_orb + y_orb * y_orb + z_orb * z_orb);
                if (r > maxRadius || r < 0.0005) discard;

                float nx = x_orb / r;
                float ny = y_orb / r;
                float nz = z_orb / r;

                float Y = 0.0;
                if (lType == 0) {
                    Y = 1.0;
                } else if (lType == 1) {
                    if (mType == 0) Y = ny;
                    else if (mType == 1) Y = nx;
                    else if (mType == -1) Y = nz;
                } else if (lType == 2) {
                    if (mType == 0) Y = (3.0 * ny * ny - 1.0) / 2.0;
                    else if (mType == 1) Y = sqrt(3.0) * nx * ny;
                    else if (mType == -1) Y = sqrt(3.0) * nz * ny;
                    else if (mType == 2) Y = sqrt(3.0) / 2.0 * (nx * nx - nz * nz);
                    else if (mType == -2) Y = sqrt(3.0) * nx * nz;
                } else if (lType == 3) {
                    if (mType == 0) Y = 0.5 * ny * (5.0 * ny * ny - 3.0);
                    else if (mType == 1) Y = sqrt(6.0) / 4.0 * nx * (5.0 * ny * ny - 1.0);
                    else if (mType == -1) Y = sqrt(6.0) / 4.0 * nz * (5.0 * ny * ny - 1.0);
                    else if (mType == 2) Y = sqrt(15.0) / 2.0 * ny * (nx * nx - nz * nz);
                    else if (mType == -2) Y = sqrt(15.0) * nx * ny * nz;
                    else if (mType == 3) Y = sqrt(10.0) / 4.0 * nx * (nx * nx - 3.0 * nz * nz);
                    else if (mType == -3) Y = sqrt(10.0) / 4.0 * nz * (3.0 * nx * nx - nz * nz);
                }

                float absY = abs(Y);
                float scale = lType == 0 ? 1.0 : pow(absY, angularExp);
                if (scale < 0.002) discard;

                float localR = r / maxRadius;
                float normalizedR = localR / scale;

                int layerIdx = -1;
                float ringShade = 1.0;

                for (int i = 0; i < 6; i++) {
                    if (i >= numLayers) break;
                    if (normalizedR <= rOuter[i] && normalizedR >= rInner[i]) {
                        layerIdx = i;
                        float bandWidth = max(0.05, rOuter[i] - rInner[i]);
                        float bandT = clamp((normalizedR - rInner[i]) / bandWidth, 0.0, 1.0);
                        ringShade = 0.68 + 0.24 * bandT;
                        break;
                    }
                }

                if (layerIdx < 0) discard;

                vec3 cP = colorPos;
                vec3 cN = colorNeg;
                if (layerIdx == 1 || layerIdx == 3 || layerIdx == 5) {
                    cP = colorNeg;
                    cN = colorPos;
                }

                vec3 baseColor = (Y < 0.0) ? cN : cP;
                gl_FragColor = vec4(baseColor * ringShade, 1.0);
            }
        `;

        // Non-overlapping radial bands with clean nodal gaps (eliminates shell Z-fighting completely)
        const R_outer = [];
        const R_inner = [];
        const bandSpan = 1.0 / layers;
        for (let i = 0; i < layers; i++) {
            const out_frac = 1.0 - (i * bandSpan);
            const nodeGap = (i === layers - 1) ? 0.0 : bandSpan * 0.14;
            const in_frac = (i === layers - 1) ? 0.0 : (out_frac - bandSpan + nodeGap);
            R_outer.push(out_frac);
            R_inner.push(in_frac);
        }

        const createCapMaterial = (lType, mType, colorPosHex, colorNegHex, axis) => {
            const rOuterArr = [0, 0, 0, 0, 0, 0];
            const rInnerArr = [0, 0, 0, 0, 0, 0];
            for (let i = 0; i < Math.min(6, layers); i++) {
                rOuterArr[i] = R_outer[i];
                rInnerArr[i] = R_inner[i];
            }
            return new THREE.ShaderMaterial({
                vertexShader: capVertexShader,
                fragmentShader: capFragmentShader,
                uniforms: {
                    lType: { value: lType },
                    mType: { value: mType },
                    angularExp: { value: angularExp },
                    colorPos: { value: new THREE.Color(colorPosHex) },
                    colorNeg: { value: new THREE.Color(colorNegHex) },
                    maxRadius: { value: maxRadius },
                    rOuter: { value: rOuterArr },
                    rInner: { value: rInnerArr },
                    numLayers: { value: Math.min(6, layers) },
                    sliceAxis: { value: axis }
                },
                transparent: false,
                depthWrite: true,
                side: THREE.DoubleSide
            });
        };

        const addLobeShell = (targetGrp, geometry, lobeColorHex, isSolidLayer, opacityBack, opacityFront, orderBase) => {
            if (!geometry) return;
            const commonClip = doSlice && slicePlanes && slicePlanes.length > 0;
            const applyClip = (opts) => {
                if (commonClip) {
                    opts.clippingPlanes = slicePlanes;
                    opts.clipIntersection = true; // Slice ONLY the intersection (x > 0 && z > 0), keeping 270 deg intact!
                    opts.clipShadows = true;
                }
                return opts;
            };

            if (isSolidLayer) {
                const frontMat = new THREE.MeshPhongMaterial(applyClip({
                    color: lobeColorHex,
                    shininess: 85,
                    transparent: false,
                    depthWrite: true,
                    side: THREE.FrontSide
                }));
                targetGrp.add(new THREE.Mesh(geometry, frontMat));

                if (doSlice) {
                    const innerColor = new THREE.Color(lobeColorHex).multiplyScalar(0.76);
                    const backMat = new THREE.MeshPhongMaterial(applyClip({
                        color: innerColor,
                        shininess: 35,
                        transparent: false,
                        depthWrite: true,
                        side: THREE.BackSide
                    }));
                    targetGrp.add(new THREE.Mesh(geometry, backMat));
                }
                return;
            }

            if (doSlice) {
                const backMat = new THREE.MeshPhongMaterial(applyClip({
                    color: lobeColorHex,
                    transparent: true,
                    opacity: opacityBack,
                    shininess: 55,
                    depthWrite: false,
                    side: THREE.BackSide
                }));
                const backMesh = new THREE.Mesh(geometry, backMat);
                backMesh.renderOrder = orderBase;
                targetGrp.add(backMesh);
            }

            // Depth pre-pass on FrontSide ensures the back lobe of an outer transparent shell NEVER overdraws its front lobe
            const depthPreMat = new THREE.MeshPhongMaterial(applyClip({
                color: lobeColorHex,
                colorWrite: false,
                depthWrite: true,
                polygonOffset: true,
                polygonOffsetFactor: 1,
                polygonOffsetUnits: 1,
                side: THREE.FrontSide
            }));
            const depthMesh = new THREE.Mesh(geometry, depthPreMat);
            depthMesh.renderOrder = orderBase + 1;
            targetGrp.add(depthMesh);

            const frontMat = new THREE.MeshPhongMaterial(applyClip({
                color: lobeColorHex,
                transparent: true,
                opacity: opacityFront,
                shininess: 85,
                depthWrite: false,
                depthFunc: THREE.LessEqualDepth,
                side: THREE.FrontSide
            }));
            const frontMesh = new THREE.Mesh(geometry, frontMat);
            frontMesh.renderOrder = orderBase + 2;
            targetGrp.add(frontMesh);
        };

        const addLayerMeshPair = (radiusFrac, isSolid, cPos, cNeg, opacityBack, opacityFront, orderBase) => {
            const { posGeom, negGeom } = this._createOrbitalLobeGeometries(l, m, maxRadius * radiusFrac);
            addLobeShell(group, posGeom, cPos, isSolid, opacityBack, opacityFront, orderBase);
            addLobeShell(group, negGeom, cNeg, isSolid, opacityBack, opacityFront, orderBase + 4);
        };

        // Render innermost layer first -> outermost layer last for clean depth & transparency stacking
        for (let i = layers - 1; i >= 0; i--) {
            const outScale = R_outer[i];
            const inScale = R_inner[i];
            const c1 = (i % 2 === 0) ? colorBlue : colorRed;
            const c2 = (i % 2 === 0) ? colorRed : colorBlue;
            const isInnermost = (i === layers - 1);
            const orderBase = (layers - i) * 12;

            const alphaFront = (layers === 1) ? 1.0 : (doSlice ? 0.84 : Math.max(0.42, 0.72 - (layers - 1 - i) * 0.14));
            const alphaBack = alphaFront * 0.62;
            addLayerMeshPair(outScale, isInnermost, c1, c2, alphaBack, alphaFront, orderBase);

            // Inner radial node wall is only visible when sliced open
            if (doSlice && inScale > 0.01) {
                addLayerMeshPair(inScale, isInnermost, c1, c2, alphaBack * 0.85, alphaFront * 0.9, orderBase - 8);
            }
        }

        if (doSlice) {
            const capGeo = new THREE.PlaneGeometry(maxRadius * 2.5, maxRadius * 2.5);

            // Cut wall 1: z = 0, x >= 0
            const capMatZ = createCapMaterial(l, m, colorBlue, colorRed, 0);
            const capMeshZ = new THREE.Mesh(capGeo, capMatZ);
            capMeshZ.position.set(0, 0, 0);
            group.add(capMeshZ);

            // Cut wall 2: x = 0, z >= 0
            const capMatX = createCapMaterial(l, m, colorBlue, colorRed, 1);
            const capMeshX = new THREE.Mesh(capGeo, capMatX);
            capMeshX.rotation.y = Math.PI / 2;
            capMeshX.position.set(0, 0, 0);
            group.add(capMeshX);
        }

        return group;
    },

    drawOrbital: function(nParam, lParam, subset, force = false) {
        if (!this.scene) return;

        const n = nParam !== undefined ? parseInt(nParam) : (this.currentN || 2);
        const l = lParam !== undefined ? parseInt(lParam) : (this.currentL !== undefined ? this.currentL : 1);
        const rawSub = subset !== undefined ? subset : this.currentMl;
        const mVal = this._normalizeSingleM(l, rawSub);
        const mlStr = mVal.toString();

        this.currentN = n;
        this.currentL = l;
        this.currentMl = mlStr;

        const sliceToggle = document.getElementById('slice-orbital');
        const doSlice = sliceToggle ? sliceToggle.checked : false;
        const Z = this.atomicNumber || 1;

        const orbitalKey = `${Z}_${n}_${l}_${mlStr}_${doSlice}`;
        if (!force && this._renderedOrbitalKey === orbitalKey && this.currentOrbitalGroup) {
            return;
        }
        this._renderedOrbitalKey = orbitalKey;

        const baseR = this.currentElementRadius || 100;
        const outerN = this.outermostN || 2;

        const alpha = 1 / 137.036;
        const safeRelFactor = Math.sqrt(Math.max(0.1, 1 - Math.pow(Z * alpha, 2)));
        const r1 = (52.9 / Z) * safeRelFactor;

        let specificRadius;
        if (outerN <= 1) specificRadius = baseR;
        else if (n === 1) specificRadius = r1;
        else if (n >= outerN) specificRadius = baseR * Math.pow(n / outerN, 2);
        else {
            const k = Math.log(baseR / r1) / (outerN - 1);
            specificRadius = r1 * Math.exp(k * (n - 1));
        }

        let specificBindingEnergy = 0;
        const ie = (this.currentElementData && this.currentElementData.ionizationEnergies && this.currentElementData.ionizationEnergies.length > 0)
                   ? this.currentElementData.ionizationEnergies[0] / 96.485 : 13.6;
        const e1 = 13.6 * Math.pow(Math.max(1, Z - 1), 2);

        if (outerN <= 1) specificBindingEnergy = ie;
        else if (n === 1) specificBindingEnergy = e1;
        else if (n >= outerN) specificBindingEnergy = ie;
        else {
            const kE = Math.log(ie / e1) / (outerN - 1);
            specificBindingEnergy = e1 * Math.exp(kE * (n - 1));
        }

        this.updateInfoOverlay(n, l, mlStr, specificRadius, specificBindingEnergy);

        if (this.currentOrbitalGroup) {
            this.scene.remove(this.currentOrbitalGroup);
            this.currentOrbitalGroup.traverse((child) => {
                if (child.isMesh) {
                    child.geometry.dispose();
                    if (Array.isArray(child.material)) child.material.forEach(m => m.dispose());
                    else child.material.dispose();
                }
            });
            this.currentOrbitalGroup = null;
        }

        const clippingPlanes = doSlice ? [this.slicePlane1, this.slicePlane2] : [];

        // Always keep Slice View control accessible for single orbitals
        const sliceLabel = sliceToggle ? sliceToggle.parentElement : null;
        if (sliceLabel) {
            sliceLabel.style.display = 'flex';
        }

        const maxRadius = this.currentElementRadius / 100.0;
        this.currentOrbitalGroup = this._buildOrbitalMeshGroup(n, l, mVal, doSlice, clippingPlanes, maxRadius);
        this.scene.add(this.currentOrbitalGroup);
    },

    // =========================================================================
    // DEDICATED 3D ORBITAL VISUALIZER MODAL (Single Orientation View)
    // =========================================================================
    initModal: function() {
        const container = document.getElementById('ovm-canvas-container');
        if (!container || this.modalRenderer) return;

        this.modalScene = new THREE.Scene();

        let width = container.clientWidth || 400;
        let height = container.clientHeight || 280;

        this.modalCamera = new THREE.PerspectiveCamera(45, width / height, 0.05, 1000);
        this.modalCamera.position.set(0, 2, 8);
        this.modalCamera.lookAt(0, 0, 0);

        this.modalRenderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "high-performance" });
        this.modalRenderer.setSize(width, height);
        this.modalRenderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
        this.modalRenderer.localClippingEnabled = true;
        container.appendChild(this.modalRenderer.domElement);

        const ambientLight = new THREE.AmbientLight(0xffffff, 0.9);
        this.modalScene.add(ambientLight);

        const dirLight1 = new THREE.DirectionalLight(0xffffff, 1.0);
        dirLight1.position.set(6, 12, 8);
        this.modalScene.add(dirLight1);

        const dirLight2 = new THREE.DirectionalLight(0x00d4ff, 0.6);
        dirLight2.position.set(-6, -6, -6);
        this.modalScene.add(dirLight2);

        const axesHelper = new THREE.AxesHelper(3.5);
        this.modalScene.add(axesHelper);

        if (window.THREE && THREE.OrbitControls) {
            this.modalControls = new THREE.OrbitControls(this.modalCamera, this.modalRenderer.domElement);
            this.modalControls.enableDamping = true;
            this.modalControls.dampingFactor = 0.05;
            this.modalControls.autoRotate = true;
            this.modalControls.autoRotateSpeed = 2.0;
            this.modalControls.enableZoom = true;
            this.modalControls.minDistance = 1.6;
            this.modalControls.maxDistance = 24;
        }

        // With clipIntersection: true, only the single front-right quadrant (x > 0 && z > 0) is sliced out
        this.modalSlicePlane1 = new THREE.Plane(new THREE.Vector3(-1, 0, 0), 0);
        this.modalSlicePlane2 = new THREE.Plane(new THREE.Vector3(0, 0, -1), 0);

        const subshellSelect = document.getElementById('ovm-subshell-select');
        if (subshellSelect) {
            const allSubshells = [
                '1s', '2s', '2p', '3s', '3p', '4s', '3d', '4p',
                '5s', '4d', '5p', '6s', '4f', '5d', '6p', '7s', '5f', '6d', '7p'
            ];
            subshellSelect.innerHTML = allSubshells.map(s => `<option value="${s}">${s}</option>`).join('');
            subshellSelect.addEventListener('change', (e) => {
                const val = e.target.value;
                const n = parseInt(val[0]);
                const lChar = val[1];
                const l = lChar === 's' ? 0 : (lChar === 'p' ? 1 : (lChar === 'd' ? 2 : 3));
                const defaultM = this._getDefaultM(l);
                this.updateModalOrientationOptions(l, defaultM);
                this.drawModalOrbital(n, l, defaultM);
            });
        }

        const orientationSelect = document.getElementById('ovm-orientation-select');
        if (orientationSelect) {
            orientationSelect.addEventListener('change', (e) => {
                const mVal = e.target.value;
                this.drawModalOrbital(this.modalCurrentN, this.modalCurrentL, mVal);
            });
        }

        const sliceToggle = document.getElementById('ovm-slice-toggle');
        if (sliceToggle) {
            sliceToggle.addEventListener('change', () => {
                this.drawModalOrbital(this.modalCurrentN, this.modalCurrentL, this.modalCurrentM);
            });
        }

        const autoRotateToggle = document.getElementById('ovm-autorotate-toggle');
        if (autoRotateToggle) {
            autoRotateToggle.addEventListener('change', (e) => {
                if (this.modalControls) this.modalControls.autoRotate = e.target.checked;
            });
        }

        const energyUnitSelect = document.getElementById('ovm-energy-unit');
        if (energyUnitSelect) {
            energyUnitSelect.addEventListener('change', () => {
                this.updateModalBindingEnergyText();
            });
        }

        window.addEventListener('resize', () => this.resizeModal());
    },

    updateModalOrientationOptions: function(l, selectedM) {
        const orientationSelect = document.getElementById('ovm-orientation-select');
        if (!orientationSelect) return;

        const chosenM = this._normalizeSingleM(l, selectedM).toString();
        let options = [];
        if (l === 0) {
            options = [{ val: '0', label: 'Spherical (m = 0)' }];
        } else if (l === 1) {
            options = [
                { val: '1', label: 'Px (m = +1)' },
                { val: '0', label: 'Py (m = 0)' },
                { val: '-1', label: 'Pz (m = -1)' }
            ];
        } else if (l === 2) {
            options = [
                { val: '0', label: 'dz² (m = 0)' },
                { val: '1', label: 'dxz (m = +1)' },
                { val: '-1', label: 'dyz (m = -1)' },
                { val: '2', label: 'dx²-y² (m = +2)' },
                { val: '-2', label: 'dxy (m = -2)' }
            ];
        } else if (l === 3) {
            options = [
                { val: '0', label: 'fz³ (m = 0)' },
                { val: '1', label: 'fxz² (m = +1)' },
                { val: '-1', label: 'fyz² (m = -1)' },
                { val: '2', label: 'fz(x²-y²) (m = +2)' },
                { val: '-2', label: 'fxyz (m = -2)' },
                { val: '3', label: 'fx(x²-3y²) (m = +3)' },
                { val: '-3', label: 'fy(3x²-y²) (m = -3)' }
            ];
        }

        orientationSelect.innerHTML = options.map(o =>
            `<option value="${o.val}" ${String(o.val) === chosenM ? 'selected' : ''}>${o.label}</option>`
        ).join('');
    },

    openModal: function(nParam, lParam, mParam) {
        const modal = document.getElementById('orbital-visualizer-modal');
        if (!modal) return;

        const n = nParam !== undefined ? parseInt(nParam) : (this.currentN || 2);
        const l = lParam !== undefined ? parseInt(lParam) : (this.currentL !== undefined ? this.currentL : 1);
        const m = this._normalizeSingleM(l, mParam !== undefined ? mParam : this.currentMl);

        if (window.PeriodicaNativeSlider && window.PeriodicaNativeSlider.setVisibility) {
            window.PeriodicaNativeSlider.setVisibility(false);
        }

        modal.style.display = 'flex';

        if (!this.modalRenderer) {
            this.initModal();
        }

        const el = (typeof selectedElement !== 'undefined' && selectedElement) ? selectedElement : this.currentElementData;
        if (el) {
            this.setElement(el);
            const elBadge = document.getElementById('ovm-el-badge');
            if (elBadge) elBadge.textContent = `${el.atomicNumber} ${el.symbol}`;
            const elName = document.getElementById('ovm-el-name');
            if (elName) {
                const lChar = l === 0 ? 's' : (l === 1 ? 'p' : (l === 2 ? 'd' : 'f'));
                elName.textContent = `${el.name} — ${n}${lChar} Orbital`;
            }
            const configSub = document.getElementById('ovm-config-preview');
            if (configSub) configSub.textContent = el.electronConfigurationNoble || el.electronConfiguration || '';
        }

        const lChar = l === 0 ? 's' : (l === 1 ? 'p' : (l === 2 ? 'd' : 'f'));
        const subshellKey = `${n}${lChar}`;
        const subSelect = document.getElementById('ovm-subshell-select');
        if (subSelect) subSelect.value = subshellKey;

        this.updateModalOrientationOptions(l, m);

        setTimeout(() => {
            this.resizeModal();
            this.drawModalOrbital(n, l, m);
            this.startModalAnimation();
        }, 30);
    },

    closeModal: function() {
        const modal = document.getElementById('orbital-visualizer-modal');
        if (modal) modal.style.display = 'none';
        this.stopModalAnimation();

        if (typeof syncNativeSliderVisibility === 'function') {
            syncNativeSliderVisibility();
        }
    },

    resizeModal: function() {
        const container = document.getElementById('ovm-canvas-container');
        if (!container || !this.modalCamera || !this.modalRenderer) return;
        if (container.clientWidth > 0 && container.clientHeight > 0) {
            this.modalCamera.aspect = container.clientWidth / container.clientHeight;
            this.modalCamera.updateProjectionMatrix();
            this.modalRenderer.setSize(container.clientWidth, container.clientHeight);
        }
    },

    drawModalOrbital: function(nParam, lParam, mlParam) {
        if (!this.modalScene) return;

        const n = parseInt(nParam);
        const l = parseInt(lParam);
        const mVal = this._normalizeSingleM(l, mlParam);
        const mlStr = mVal.toString();

        this.modalCurrentN = n;
        this.modalCurrentL = l;
        this.modalCurrentM = mlStr;

        const lChar = l === 0 ? 's' : (l === 1 ? 'p' : (l === 2 ? 'd' : 'f'));

        const badge = document.getElementById('ovm-orientation-badge');
        if (badge) {
            if (l === 0) {
                badge.innerHTML = `${n}s (m = 0)`;
            } else if (l === 1) {
                const pAxis = mlStr === '1' ? 'x' : (mlStr === '0' ? 'y' : 'z');
                badge.innerHTML = `${n}p<sub>${pAxis}</sub> (m = ${mlStr})`;
            } else {
                badge.innerHTML = `${n}${lChar} (m = ${mlStr})`;
            }
        }

        const quantumText = document.getElementById('ovm-quantum-text');
        if (quantumText) {
            quantumText.innerHTML = `n=${n}, ℓ=${l}, m<sub>ℓ</sub>=${mlStr}`;
        }

        const baseR = this.currentElementRadius || 100;
        const outerN = this.outermostN || 2;
        const Z = this.atomicNumber || 1;

        const alpha = 1 / 137.036;
        const safeRelFactor = Math.sqrt(Math.max(0.1, 1 - Math.pow(Z * alpha, 2)));
        const r1 = (52.9 / Z) * safeRelFactor;

        let specificRadius;
        if (outerN <= 1) specificRadius = baseR;
        else if (n === 1) specificRadius = r1;
        else if (n >= outerN) specificRadius = baseR * Math.pow(n / outerN, 2);
        else {
            const k = Math.log(baseR / r1) / (outerN - 1);
            specificRadius = r1 * Math.exp(k * (n - 1));
        }

        const radText = document.getElementById('ovm-radius-text');
        if (radText) radText.textContent = `~${parseFloat(specificRadius.toFixed(1))} pm`;

        let specificBindingEnergy = 0;
        const ie = (this.currentElementData && this.currentElementData.ionizationEnergies && this.currentElementData.ionizationEnergies.length > 0)
                   ? this.currentElementData.ionizationEnergies[0] / 96.485 : 13.6;
        const e1 = 13.6 * Math.pow(Math.max(1, Z - 1), 2);

        if (outerN <= 1) specificBindingEnergy = ie;
        else if (n === 1) specificBindingEnergy = e1;
        else if (n >= outerN) specificBindingEnergy = ie;
        else {
            const kE = Math.log(ie / e1) / (outerN - 1);
            specificBindingEnergy = e1 * Math.exp(kE * (n - 1));
        }
        this.modalBindingEnergy_eV = specificBindingEnergy;
        this.updateModalBindingEnergyText();

        const occText = document.getElementById('ovm-occupancy-text');
        if (occText && this.currentElementData) {
            const cfg = this.currentElementData.electronConfiguration || '';
            const match = cfg.match(new RegExp(`${n}${lChar}(\\d+)`));
            const count = match ? parseInt(match[1]) : 0;
            const numOrbs = 2 * l + 1;
            const mIndex = mVal + l;
            let orbElectrons = 0;
            if (count > mIndex) orbElectrons = 1;
            if (count > numOrbs + mIndex) orbElectrons = 2;

            if (orbElectrons === 2) occText.innerHTML = '<span style="color:#00ffff; font-weight:800;">Paired (↿⇂)</span>';
            else if (orbElectrons === 1) occText.innerHTML = '<span style="color:#22c55e; font-weight:800;">Single (↿)</span>';
            else occText.innerHTML = '<span style="color:#94a3b8;">Empty (0 e⁻)</span>';
        }

        if (this.modalCurrentOrbitalGroup) {
            this.modalScene.remove(this.modalCurrentOrbitalGroup);
            this.modalCurrentOrbitalGroup.traverse((child) => {
                if (child.isMesh) {
                    child.geometry.dispose();
                    if (Array.isArray(child.material)) child.material.forEach(m => m.dispose());
                    else child.material.dispose();
                }
            });
            this.modalCurrentOrbitalGroup = null;
        }

        const sliceToggle = document.getElementById('ovm-slice-toggle');
        const doSlice = sliceToggle ? sliceToggle.checked : false;
        const clippingPlanes = doSlice ? [this.modalSlicePlane1, this.modalSlicePlane2] : [];

        const maxRadius = this.currentElementRadius / 100.0;
        if (this.modalControls) {
            this.modalControls.minDistance = Math.max(1.2, maxRadius * 1.35);
        }
        this.modalCurrentOrbitalGroup = this._buildOrbitalMeshGroup(n, l, mVal, doSlice, clippingPlanes, maxRadius);
        this.modalScene.add(this.modalCurrentOrbitalGroup);
    },

    updateModalBindingEnergyText: function() {
        const unitSelect = document.getElementById('ovm-energy-unit');
        const bindingText = document.getElementById('ovm-binding-text');
        if (!bindingText) return;

        const isKj = unitSelect && unitSelect.value === 'kJ';
        let val = this.modalBindingEnergy_eV || 13.6;
        let unitStr = "eV";

        if (isKj) {
            val *= 96.485;
            unitStr = "kJ/mol";
        } else {
            if (val >= 1000) {
                val /= 1000;
                unitStr = "keV";
            }
        }
        bindingText.textContent = `-${parseFloat(val.toFixed(2))} ${unitStr}`;
    },

    isRunning: false,

    start: function() {
        if (this.isRunning) return;
        this.isRunning = true;
        this.animate();
    },

    stop: function() {
        this.isRunning = false;
        if (this.animationId) {
            cancelAnimationFrame(this.animationId);
            this.animationId = null;
        }
    },

    animate: function() {
        if (!this.isRunning) return;
        if (!this.boundAnimate) this.boundAnimate = this.animate.bind(this);
        this.animationId = requestAnimationFrame(this.boundAnimate);

        if (this.controls) this.controls.update();
        if (this.renderer && this.scene && this.camera) this.renderer.render(this.scene, this.camera);
    },

    isModalRunning: false,

    startModalAnimation: function() {
        if (this.isModalRunning) return;
        this.isModalRunning = true;
        this.animateModal();
    },

    stopModalAnimation: function() {
        this.isModalRunning = false;
        if (this.modalAnimationId) {
            cancelAnimationFrame(this.modalAnimationId);
            this.modalAnimationId = null;
        }
    },

    animateModal: function() {
        if (!this.isModalRunning) return;
        if (!this.boundAnimateModal) this.boundAnimateModal = this.animateModal.bind(this);
        this.modalAnimationId = requestAnimationFrame(this.boundAnimateModal);

        if (this.modalControls) this.modalControls.update();
        if (this.modalRenderer && this.modalScene && this.modalCamera) {
            this.modalRenderer.render(this.modalScene, this.modalCamera);
        }
    }
};
