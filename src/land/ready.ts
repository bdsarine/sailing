import type { Scene } from '../babylon';

// Babylon checks onReadyObservable at render start. Own both subscriptions so
// leaving, retrying and the watchdog all disarm the previous transition.
export function waitForRaid(scene: Scene, reveal: () => void, after = 3) {
  let frames = 0, done = false;
  const ready = scene.onReadyObservable.addOnce(() => {
    if (!done) frames = after;
  });
  const rendered = scene.onAfterRenderObservable.add(() => {
    if (frames && --frames === 0) finish();
  });
  const timer = setTimeout(finish, 12000);
  function cancel() {
    if (done) return;
    done = true;
    clearTimeout(timer);
    scene.onReadyObservable.remove(ready);
    scene.onAfterRenderObservable.remove(rendered);
  }
  function finish() {
    if (done) return;
    cancel();
    reveal();
  }
  return cancel;
}
