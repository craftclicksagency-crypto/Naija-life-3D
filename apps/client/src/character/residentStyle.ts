import * as THREE from 'three';

// Stable across district remounts. Only instance materials are modified, never
// shared geometry, the player's wardrobe or the skeleton used by animation.
export function styleResident(materials: THREE.Material[], id: string, tunic: boolean, height: number) {
  let seed = 2166136261;
  for (const letter of id) seed = Math.imul(seed ^ letter.charCodeAt(0), 16777619);
  const value = (shift: number) => ((seed >>> shift) & 255) / 255;
  const features = new THREE.Vector4(value(0) * .28 - .14, value(8) * .24 - .12, value(16) * .018 - .009, height);
  const palette = [0x9a3929, 0x216964, 0x592443, 0x23436a, 0x947239, 0x31333b, 0x305831, 0x653f83];
  const dye = new THREE.Color(palette[(seed >>> 20) % palette.length]);
  const trim = new THREE.Color([0xffd881, 0xd8f1f4, 0x9cbfcb, 0xe1ab91][seed & 3]);
  for (const mat of materials) {
    const prepare = mat.onBeforeCompile;
    const key = mat.customProgramCacheKey();
    mat.customProgramCacheKey = () => key + (tunic ? '_resident_weave' : '_resident');
    mat.onBeforeCompile = function(shader, renderer) {
      prepare.call(this, shader, renderer);
      shader.uniforms.residentFace = { value: features };
      shader.uniforms.residentDye = { value: dye };
      shader.uniforms.residentTrim = { value: trim };
      shader.uniforms.residentPattern = { value: (seed >>> 10) % 5 };
      shader.vertexShader = shader.vertexShader.replace('#include <common>', `#include <common>
        uniform vec4 residentFace;
        varying vec3 residentLocal;`).replace('#include <begin_vertex>', `#include <begin_vertex>
        residentLocal = position;
        float down = residentFace.w - position.y;
        float face = smoothstep(0.035, 0.09, down) * (1.0-smoothstep(0.235, 0.30, down))
                   * (1.0-smoothstep(0.10, 0.15, abs(position.x)));
        float jaw = smoothstep(0.14, 0.22, down);
        transformed.x *= 1.0 + face * mix(residentFace.x, residentFace.y, jaw);
        transformed.z += residentFace.z * face * smoothstep(0.015, 0.065, position.z)
                       * (1.0-smoothstep(0.012, 0.052, abs(position.x)));
      `);
      shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>
        varying vec3 residentLocal;
        uniform vec3 residentDye, residentTrim;
        uniform float residentPattern;`);
      if (tunic) shader.fragmentShader = shader.fragmentShader.replace('#include <alphatest_fragment>', `
        {
          vec3 p = residentLocal;
          float x = abs(p.x);
          float pattern = sin(56.0 * (p.y + x));
          if (residentPattern > 0.5) pattern = sin(88.0 * p.y);
          if (residentPattern > 1.5) pattern = cos(72.0*p.x) * cos(72.0*p.y);
          if (residentPattern > 2.5) pattern = sin(56.0*p.y + 2.2*sin(55.0*p.x));
          if (residentPattern > 3.5) pattern = cos(68.0*p.x) + cos(68.0*p.y);
          float fabric = smoothstep(0.73,0.75,p.y)*(1.0-smoothstep(1.42,1.46,p.y))*(1.0-smoothstep(.62,.68,x));
          float stitch = max(1.0-smoothstep(.007,.012,abs(x-.043)),1.0-smoothstep(.008,.016,abs(p.y-.79)));
          vec3 weave = mix(residentDye, residentTrim, max(stitch*.82, smoothstep(.68,.86,pattern)*.46));
          diffuseColor.rgb = mix(diffuseColor.rgb, weave * (.60 + .4*diffuseColor.b), fabric);
        }
        #include <alphatest_fragment>`);
    };
  }
}
