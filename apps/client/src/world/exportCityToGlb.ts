import * as THREE from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';

export interface GlbExportResult {
  success: boolean;
  size: number;
  downloadUrl?: string;
  error?: string;
}

export async function exportCityToGlb(rootObject: THREE.Object3D): Promise<GlbExportResult> {
  return new Promise((resolve) => {
    try {
      const exporter = new GLTFExporter();

      exporter.parse(
        rootObject,
        async (gltf) => {
          try {
            const arrayBuffer = gltf as ArrayBuffer;
            const blob = new Blob([arrayBuffer], { type: 'model/gltf-binary' });

            // Post binary payload to Vite backend server to write directly to filesystem
            const res = await fetch('/api/save-glb', {
              method: 'POST',
              headers: { 'Content-Type': 'application/octet-stream' },
              body: blob,
            });

            await res.json();
            const downloadUrl = URL.createObjectURL(blob);

            resolve({
              success: true,
              size: arrayBuffer.byteLength,
              downloadUrl,
            });
          } catch (err: any) {
            resolve({
              success: false,
              size: 0,
              error: err?.message || String(err),
            });
          }
        },
        (error) => {
          resolve({
            success: false,
            size: 0,
            error: (error as any)?.message || String(error),
          });
        },
        {
          binary: true,
          embedImages: true,
          onlyVisible: true,
        }
      );
    } catch (err: any) {
      resolve({
        success: false,
        size: 0,
        error: err?.message || String(err),
      });
    }
  });
}

/**
 * Helper to trigger an immediate browser download of the city GLB
 */
export function downloadGlbBlob(downloadUrl: string, filename = 'wuse_2_city.glb') {
  const link = document.createElement('a');
  link.href = downloadUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}
