// Draws the flock in 3D. The only file that uses Three.js, which needs import rather than require.

import {
    BufferGeometry, Color, DirectionalLight, DoubleSide, DynamicDrawUsage, Float32BufferAttribute, Fog,
    HemisphereLight, InstancedBufferAttribute, InstancedMesh, MeshStandardMaterial, PerspectiveCamera, Scene, SRGBColorSpace,
    WebGLRenderer,
} from 'three';

const BANKING_SECONDS = 0.25; // How long birds take to roll into a turn
const LIFT = 14; // Stronger keeps birds more level in turns

// The lighting with Soft light at 0, and at 100. With a strong sun and shiny wings, the whole flock blinks when it turns
// together. Softer light comes mostly from all round, so birds look much the same whichever way they face.
// sun, behind and fill are brightnesses. below: the colour of the fill from underneath. roughness: 1 is matt, with no glints
const CRISP = { sun: 4.5, behind: 2.5, fill: 1.8, below: new Color(0x606060), roughness: 0.42, metalness: 0.25 };
const SOFT = { sun: 0.7, behind: 0.45, fill: 3.2, below: new Color(0xa8a8a8), roughness: 1, metalness: 0 };
// What Even light at 100 changes that to. It has no shadows, but doesn't show the birds' shape
const EVEN = { sun: 0, behind: 0, fill: 2.7, below: new Color(0xffffff) };
// Extra lights for the sides left in shadow, and how bright they are when they're on. Soft light and Even light don't change these
const EXTRA = { front: 1, left: 1, right: 1, under: 2 };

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

// amount: 0 gives from, 1 gives to
function mix(from, to, amount) {
    return from + (to - from) * amount;
}

export class Darts {
    constructor(canvas) {
        this.renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
        this.scene = new Scene();
        this.scene.background = new Color(0x000000);
        this.scene.fog = new Fog(0x000000, 1, 100); // Birds further away are darker, which shows the depth
        this.camera = new PerspectiveCamera(45, 1, 0.5, 400);

        // Only the direction a light comes from matters, not how far away it is. front, left and right are placed in render,
        // as they move with the camera
        this.lights = {
            fill: new HemisphereLight(0xffffff),
            sun: new DirectionalLight(0xffffff),
            behind: new DirectionalLight(0xffffff),
            front: new DirectionalLight(0xffffff),
            left: new DirectionalLight(0xffffff),
            right: new DirectionalLight(0xffffff),
            under: new DirectionalLight(0xffffff),
        };
        this.lights.sun.position.set(0.5, 1, 0.4);
        this.lights.behind.position.set(-0.6, -0.3, -1);
        this.lights.under.position.set(0, -1, 0);
        this.scene.add(...Object.values(this.lights));

        this.shape = dartShape();
        this.material = new MeshStandardMaterial({ side: DoubleSide });
        this.setCount(0);
    }

    // softness and evenness: 0 to 1. isOn(name) says whether each light is on
    setLights(softness, evenness, isOn) {
        for (const [name, light] of Object.entries(this.lights)) {
            const brightness = EXTRA[name] ?? mix(mix(CRISP[name], SOFT[name], softness), EVEN[name], evenness);
            light.intensity = isOn(name) ? brightness : 0; // Removing it instead would cause a pause, to rebuild the shaders
        }
        this.lights.fill.groundColor.lerpColors(CRISP.below, SOFT.below, softness).lerp(EVEN.below, evenness);
        this.material.roughness = mix(CRISP.roughness, SOFT.roughness, softness);
        this.material.metalness = mix(CRISP.metalness, SOFT.metalness, softness);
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

    // angle: how far round the flock the camera is. fade: how much darker birds get further away, 0 to 1
    render([x, y, z], distance, angle, fade) {
        this.camera.position.set(x + Math.sin(angle) * distance, y + distance * 0.12, z + Math.cos(angle) * distance);
        this.camera.lookAt(x, y, z);
        this.lights.front.position.set(Math.sin(angle), 0.12, Math.cos(angle));
        this.lights.right.position.set(Math.cos(angle), 0, -Math.sin(angle));
        this.lights.left.position.set(-Math.cos(angle), 0, Math.sin(angle));
        this.scene.fog.near = distance * 0.8;
        // Where birds would be completely black. Half the fade puts that twice as far behind the near point
        this.scene.fog.far = distance * (0.8 + 1.6 / Math.max(fade, 0.0001));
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

const converter = new Color();

// Writes [red, green, blue] into rgb, as the graphics card wants it. hue: in degrees. saturation and lightness: 0 to 1
export function hslToRgb(hue, saturation, lightness, rgb) {
    // In the same colour space as hex colours, or they'd come out paler
    converter.setHSL((hue / 360 % 1 + 1) % 1, saturation, lightness, SRGBColorSpace);
    rgb[0] = converter.r; rgb[1] = converter.g; rgb[2] = converter.b;
    return rgb;
}

// [hue in degrees, saturation, lightness], in the same colour space as hslToRgb
export function toHsl(hex) {
    const { h, s, l } = new Color(hex).getHSL({}, SRGBColorSpace);
    return [h * 360, s, l];
}

// [red, green, blue], as the graphics card wants it
export function toRgb(hex) {
    return new Color(hex).toArray();
}
