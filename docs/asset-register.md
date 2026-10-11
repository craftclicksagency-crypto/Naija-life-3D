# Asset Register — Naija Life 3D (Milestone 1)

This register tracks all 3D models, textures, materials, and audio considered or used in Frontend Milestone 1.

## Policy & Compliance
- **No external accounts or purchased assets**: In accordance with the prototype rules, zero commercial store assets have been purchased and no credentials or proprietary URLs are embedded.
- **Runnable offline/fallback guarantee**: The prototype includes a fully procedural, articulated mannequin character with rigged body segments, animated joint hierarchies, and authentic Nigerian fabric patterns (stylised Ankara prints procedurally generated in WebGL shaders/canvas).
- **Milestone 1 scope**: All assets in this milestone are strictly for testing movement mechanics, scale, lighting, and collision response in a development test scene.

---

## Registered Assets

### 1. Prototype Character Model
- **Identifier**: `char_placeholder_mannequin_v1`
- **Asset Type**: Articulated procedural 3D character mesh with head, torso, pelvis, limbs, shoes, and cap.
- **Creator / Source**: In-engine procedural generation (Craftclicks Frontend Team).
- **Licence**: MIT / Project Internal.
- **Format**: Three.js dynamic Group / Mesh hierarchy.
- **Polycount**: ~2,400 triangles.
- **Textures / Shaders**: Procedural Ankara wax-print shader & matte cloth materials (Zero external network dependencies).
- **Animations**: In-engine kinematic walk cycle, run cycle, idle breathing, and action reach.
- **Status / Verification**: Verified in browser test scene. Fully compatible with frame-rate-independent delta animation.
- **Notes**: Clearly labelled as a temporary development character. Not a final realistic human model.

### 2. Development Test Scene Environment
- **Identifier**: `env_dev_test_scene_v1`
- **Asset Type**: Modular street block (asphalt road, sidewalk kerbs, zebra crossing, concrete barriers, street lamps, market kiosk stalls, bollards).
- **Creator / Source**: Procedural Three.js geometry & PBR procedural materials.
- **Licence**: MIT / Project Internal.
- **Format**: Three.js composite scene hierarchy.
- **Scale / Proportions**: 1 unit = 1 metre (Road width: 7m, Sidewalk: 2.5m, Kiosks: 3x2.5x2.6m).
- **Status / Verification**: Verified. Static collision bounds registered in the physics engine.
- **Notes**: Explicitly labelled "Development test scene". Not an accurate or complete recreation of Wuse 2, Abuja.

---

## Assets Deferred to Future Milestones
- High-fidelity rigged GLTF/GLB human models (subject to licence verification and polycount optimization for mobile WebGL).
- Exterior buildings and architectural facades for Wuse 2 anchor roads (Adetokunbo Ademola / Aminu Kano Crescent).
- Vehicle model (sedan with independent wheels and collision mesh).
- Audio sound effects (footsteps, ambient Abuja street soundscapes, vehicle engine).
