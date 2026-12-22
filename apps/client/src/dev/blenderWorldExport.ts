import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import type { Scene } from 'three';

export async function exportBlenderWorld(name = 'Naija_World') {
  if (!import.meta.env.DEV) {
    throw new Error('Development mode required');
  }

  const state = (window as unknown as {
    __r3fGame?: { scene: Scene }
  }).__r3fGame;

  if (!state?.scene) {
    throw new Error('Game scene is not ready');
  }

  state.scene.updateMatrixWorld(true);

  const exporter = new GLTFExporter();

  const result = await exporter.parseAsync(state.scene, {
    binary: true,
    onlyVisible: true,
    maxTextureSize: 1024
  });

  if (!(result instanceof ArrayBuffer)) {
    throw new Error('Expected binary GLB');
  }

  const blob = new Blob([result], {
    type: 'model/gltf-binary'
  });

  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');

  link.href = url;
  link.download = `${name}_${Date.now()}.glb`;

  document.body.appendChild(link);
  link.click();
  link.remove();

  setTimeout(() => URL.revokeObjectURL(url), 60000);

  console.log('World exported:', blob.size, 'bytes');
}

if (import.meta.env.DEV) {
  window.addEventListener('keydown', async (event) => {
    if (event.ctrlKey && event.shiftKey && event.code === 'KeyE') {
      event.preventDefault();

      try {
        await exportBlenderWorld('Naija_World');
        alert('World exported successfully');
      } catch (error) {
        console.error(error);
        alert('Export failed: ' + String(error));
      }
    }
  });
}
