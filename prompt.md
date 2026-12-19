# Storm Passage — Original Prompt

Build a playable 3D scene in the browser where I can pilot a boat across a raging sea. Let me control the boat with **WASD** and use the **mouse** to look around as I steer.

I want the storm to feel real down to the smallest splash. Vary the height, spacing, and force of the waves so the sea feels unpredictable. When the bow slams into a wave, I want to see water break over the deck and the wind carry away the fine spray. Give the scene strong, high-contrast lighting, with lightning that briefly reveals the shape of the waves in the dark.

Use the WebGPU blueprint as a reference. You have the freedom to change any part of the approach if it makes the result more convincing.

Play it yourself and watch how the boat, water, and light interact from different angles. Keep refining anything that gives away the simulation. Only show me the finished scene when, in your judgment, it’s virtually indistinguishable from real footage.

## Original WebGPU blueprint

The following stack and version pins come from the original design brief. For the current WebGL 2 game, follow the [README](README.md).

### Proposed tech stack

| Area | Tools and techniques |
| --- | --- |
| Language and build | TypeScript 5.7.2 in strict mode, ES2022, ES modules, Vite 6.0.5, npm |
| Rendering | Three.js 0.172.0 (`WebGPURenderer`), `@types/three` 0.172.0, WebGPU, WGSL compute shaders, and Three.js Shading Language (TSL) for materials |
| Ocean | JONSWAP wave spectrum, three 256 × 256 inverse FFT grids spanning 280 m, 48 m, and 8 m, and a clipmap mesh that follows the camera |
| Foam and spray | Detect breaking waves from the displacement Jacobian, preserve foam across frames with two alternating buffers, and simulate up to 65,536 spray droplets on the GPU |
| Boat | A procedurally modeled hull with wet PBR materials, 24 buoyancy probes, asynchronous GPU readback, and rigid-body physics for thrust, steering, drag, and stability |
| Lighting and optics | Branching 3D lightning, Fresnel reflections, subsurface scattering through wave crests, lens droplet refraction, automatic exposure, and ACES filmic tone mapping |
| Camera | Mouse orbit and wheel zoom with a level horizon and at least 0.85 m of clearance above the local wave surface |
| Audio | Web Audio API for synthesized wind, hull impacts, and distance-delayed thunder |

### Design goals

- **Ocean** — Layer long swells, steep wind waves, and fine ripples. Let foam linger and disperse after a crest breaks. The blueprint suggests a JONSWAP spectrum and a three-scale inverse FFT.
- **Boat and camera** — Sample the water at multiple points along the hull so the boat pitches, rolls, and recovers with the waves. Let the mouse orbit the boat and the wheel control zoom. Keep the horizon level and the camera above the water.
- **Light and sound** — Reflect the boat’s warm lantern on the dark sea. Let lightning shine through thin wave crests and refract through droplets on the lens. Delay the thunder according to the distance of the strike.
- **Performance** — The blueprint targets 60–120 FPS and an initial load time under two seconds, with minimal reliance on large external assets.

### Original project setup

<details>
<summary>Installation commands, package.json, and tsconfig.json for a fresh WebGPU project</summary>

```bash
mkdir storm-ocean && cd storm-ocean
npm init -y
npm install three@0.172.0
npm install -D typescript@5.7.2 vite@6.0.5 @types/three@0.172.0
```

### `package.json`
```json
{
  "name": "storm-ocean-webgpu",
  "private": true,
  "version": "1.0.0",
  "type": "module",
  "scripts": {
    "dev": "vite --host",
    "build": "tsc && vite build",
    "preview": "vite preview"
  },
  "dependencies": {
    "three": "0.172.0"
  },
  "devDependencies": {
    "@types/three": "0.172.0",
    "typescript": "5.7.2",
    "vite": "6.0.5"
  }
}
```

### `tsconfig.json`
```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "ESNext",
    "moduleResolution": "bundler",
    "strict": true,
    "noUnusedLocals": true,
    "noUnusedParameters": true,
    "skipLibCheck": true,
    "lib": ["ES2022", "DOM", "DOM.Iterable"]
  },
  "include": ["src"]
}
```

</details>
