// Draws the flock in 3D. The only file that uses Three.js, which needs import rather than require.

import {
    BufferGeometry, Color, DirectionalLight, DoubleSide, DynamicDrawUsage, Float32BufferAttribute, Fog,
    HemisphereLight, InstancedBufferAttribute, InstancedMesh, MeshStandardMaterial, PerspectiveCamera, Scene, WebGLRenderer,
} from 'three';

const BANKING_SECONDS = 0.25; // How long birds take to roll into a turn
const LIFT = 14; // Stronger keeps birds more level in turns

// The lighting with Soft light at 0, and at 100. With a strong sun, the whole flock blinks when it turns together.
// Softer light comes from all round, so birds look much the same whichever way they face, but their shape shows less.
// sun, behind and fill are brightnesses. below: the colour of the fill from underneath. roughness: 1 is matt, with no glints
const CRISP = { sun: 4.5, behind: 2.5, fill: 1.8, below: new Color(0x606060), roughness: 0.42, metalness: 0.25 };
const SOFT = { sun: 0.7, behind: 0.45, fill: 3.2, below: new Color(0xa8a8a8), roughness: 1, metalness: 0 };

// A folded paper dart pointing along z: two long wings meeting in a shallow V
function dartShape() {
    const nose = [0, 0, 0.6];
    const tail = [0, -0.06, -0.3];
    const left = [-0.36, 0.1, -0.45];
    const right = [0.36, 0.1, -0.45];
    const shape = new BufferGeometry();
    // Corners aren't shared between the wings, so each wing is flat and catches the light on its own
    shape.setAttribute('position', new Float32BufferAttribute([...nose, ...left, ...tail, ...nose, ...tail, ...right], 3));
    shape.computeVertexNormals();
    return shape;
}

export class Darts {
    constructor(canvas) {
        this.renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
        this.scene = new Scene();
        this.scene.background = new Color(0x000000);
        this.scene.fog = new Fog(0x000000, 1, 100); // Birds further away are darker, which shows the depth
        this.camera = new PerspectiveCamera(45, 1, 0.5, 400);

        this.sun = new DirectionalLight(0xffffff);
        this.sun.position.set(0.5, 1, 0.4);
        this.behind = new DirectionalLight(0xffffff);
        this.behind.position.set(-0.6, -0.3, -1);
        this.fill = new HemisphereLight(0xffffff);
        this.scene.add(this.sun, this.behind, this.fill);

        this.shape = dartShape();
        this.material = new MeshStandardMaterial({ side: DoubleSide });
        this.setSoftness(0);
        this.setCount(0);
    }

    // softness: 0 to 1
    setSoftness(softness) {
        const between = key => CRISP[key] + (SOFT[key] - CRISP[key]) * softness;
        this.sun.intensity = between('sun');
        this.behind.intensity = between('behind');
        this.fill.intensity = between('fill');
        this.fill.groundColor.lerpColors(CRISP.below, SOFT.below, softness);
        this.material.roughness = between('roughness');
        this.material.metalness = between('metalness');
    }

    setCount(count) {
        if (this.birds) {
            this.scene.remove(this.birds);
            this.birds.dispose();
        }
        // One drawing that's repeated for each bird, all sent to the graphics card in one go
        this.birds = new InstancedMesh(this.shape, this.material, count);
        this.birds.instanceMatrix.setUsage(DynamicDrawUsage);
        this.birds.instanceColor = new InstancedBufferAttribute(new Float32Array(count * 3), 3);
        this.birds.instanceColor.setUsage(DynamicDrawUsage);
        this.birds.frustumCulled = false;
        this.scene.add(this.birds);
        this.ups = new Float32Array(count * 3); // Which way each bird's back is facing
    }

    resize(width, height) {
        this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
        this.renderer.setSize(width, height);
        this.camera.aspect = width / height;
        this.camera.updateProjectionMatrix();
    }

    // Turns each bird to face where it's going, leaning into its turns. colourOf(bird) gives its colour as [r, g, b]
    place(flock, size, elapsed, colourOf) {
        const { positions, velocities, pushes } = flock;
        const matrices = this.birds.instanceMatrix.array;
        const colours = this.birds.instanceColor.array;
        const { ups } = this;
        const roll = 1 - Math.exp(-elapsed / BANKING_SECONDS);

        for (let bird = 0; bird < flock.count; bird++) {
            const i = bird * 3;
            const speed = Math.hypot(velocities[i], velocities[i + 1], velocities[i + 2]) || 1;
            const fx = velocities[i] / speed, fy = velocities[i + 1] / speed, fz = velocities[i + 2] / speed;

            ups[i] += (pushes[i] - ups[i]) * roll;
            ups[i + 1] += (pushes[i + 1] + LIFT - ups[i + 1]) * roll;
            ups[i + 2] += (pushes[i + 2] - ups[i + 2]) * roll;
            // Sideways is at right angles to forwards and up, then up is corrected to be at right angles to both
            let sx = ups[i + 1] * fz - ups[i + 2] * fy, sy = ups[i + 2] * fx - ups[i] * fz, sz = ups[i] * fy - ups[i + 1] * fx;
            const length = Math.hypot(sx, sy, sz) || 1;
            sx /= length; sy /= length; sz /= length;
            const ux = fy * sz - fz * sy, uy = fz * sx - fx * sz, uz = fx * sy - fy * sx;

            const m = bird * 16;
            matrices[m] = sx * size; matrices[m + 1] = sy * size; matrices[m + 2] = sz * size; matrices[m + 3] = 0;
            matrices[m + 4] = ux * size; matrices[m + 5] = uy * size; matrices[m + 6] = uz * size; matrices[m + 7] = 0;
            matrices[m + 8] = fx * size; matrices[m + 9] = fy * size; matrices[m + 10] = fz * size; matrices[m + 11] = 0;
            matrices[m + 12] = positions[i]; matrices[m + 13] = positions[i + 1]; matrices[m + 14] = positions[i + 2]; matrices[m + 15] = 1;

            const colour = colourOf(bird);
            colours[i] = colour[0]; colours[i + 1] = colour[1]; colours[i + 2] = colour[2];
        }
        this.birds.instanceMatrix.needsUpdate = true;
        this.birds.instanceColor.needsUpdate = true;
    }

    // angle: how far round the flock the camera is
    render([x, y, z], distance, angle) {
        this.camera.position.set(x + Math.sin(angle) * distance, y + distance * 0.12, z + Math.cos(angle) * distance);
        this.camera.lookAt(x, y, z);
        this.scene.fog.near = distance * 0.8;
        this.scene.fog.far = distance * 2.4;
        this.renderer.render(this.scene, this.camera);
    }

    dispose() {
        this.birds.dispose();
        this.shape.dispose();
        this.material.dispose();
        this.renderer.dispose();
        this.renderer.forceContextLoss(); // Browsers only allow a few of these at once
    }
}

// [red, green, blue], as the graphics card wants it
export function toRgb(hex) {
    return new Color(hex).toArray();
}
