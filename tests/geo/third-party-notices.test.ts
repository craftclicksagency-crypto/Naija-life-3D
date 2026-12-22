/** The face-scan files are Apache-2.0: the licence, the notice and the exact verified files must ship together. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

const pub = 'apps/client/public/';
const notices = readFileSync(`${pub}licences/third-party-notices.txt`, 'utf8');

test('the shipped face model is the file named in the notices', () => {
  const sha = createHash('sha256').update(readFileSync(`${pub}models/face_landmarker.task`)).digest('hex');
  assert.ok(notices.includes(sha), `notices do not name ${sha}`);
});

test('the notices name the installed library version', () => {
  const { version, license } = JSON.parse(readFileSync('node_modules/@mediapipe/tasks-vision/package.json', 'utf8'));
  assert.equal(license, 'Apache-2.0');
  assert.ok(notices.includes(`version ${version}`), `notices do not name ${version}`);
});

test('the full licence text ships and the Help panel links both files', () => {
  const licence = readFileSync(`${pub}licences/mediapipe-LICENSE.txt`, 'utf8');
  for (const part of ['Apache License', 'Version 2.0, January 2004', 'END OF TERMS AND CONDITIONS', 'Lucent Technologies']) {
    assert.ok(licence.includes(part), part);
  }
  const help = readFileSync('apps/client/src/ui/HelpPanel.tsx', 'utf8');
  assert.ok(help.includes('licences/third-party-notices.txt') && help.includes('licences/mediapipe-LICENSE.txt'));
});
