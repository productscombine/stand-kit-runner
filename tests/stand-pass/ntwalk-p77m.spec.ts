import { test } from './kit';
import fs from 'node:fs';
import { evidence } from './standPass';
import { p77Check, p77Verdict } from './p77Verdict';
test('p77m gum', async ({ app: p }) => {
  const r = await p.evaluate(async () => {
    const out: any = {};
    out.devices = (await navigator.mediaDevices.enumerateDevices()).map((d) => d.kind);
    for (const [k, c] of [['video', { video: true }], ['audio', { audio: true }], ['both', { video: true, audio: true }]] as any) {
      try { const s = await Promise.race([navigator.mediaDevices.getUserMedia(c), new Promise((_, j) => setTimeout(() => j(new Error('timeout 12s')), 12000))]) as MediaStream; out[k] = 'ok ' + s.getTracks().map((t) => t.kind).join('+'); s.getTracks().forEach((t) => t.stop()); } catch (e: any) { out[k] = String(e?.name || e) + ': ' + String(e?.message || '').slice(0, 80); }
    }
    return out;
  });
  const ok = (k: string) => String(r[k]).startsWith('ok');
  // a device with no microphone answers NotFoundError to a request that names audio: named in the note, no FAIL. A refusal
  // (NotAllowedError) or a timeout is a FAIL with or without one.
  const noMic = !r.devices.includes('audioinput');
  const sound = (k: string, name: string) => p77Check(name, ok(k) || (noMic && /^NotFoundError/.test(r[k])), ok(k) ? r[k] : `${r[k]}; devices: ${r.devices.join(', ') || 'none'}${noMic ? ' (no audioinput)' : ''}`);
  r.checks = [p77Check('the camera stream came', ok('video'), r.video), sound('audio', 'the microphone stream came'), sound('both', 'the camera and the microphone came together')];
  fs.writeFileSync(evidence('p77m.json'), JSON.stringify(r, null, 1));
  p77Verdict(r.checks, 'p77m');
});
