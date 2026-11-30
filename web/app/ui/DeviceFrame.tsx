import type { View } from "./prefs";

/**
 * The device the page pretends to be. Soundbox and tablet draw a body around the screen; mobile draws a bezel on
 * wide windows and nothing on a real phone (CSS drops it below 600 px). `top` is the soundbox mic light slot.
 */
export default function DeviceFrame({ kind, top, children }: { kind: View; top?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className={`dev dev-${kind}`}>
      {kind === "soundbox" && top && <div className="dev-top">{top}</div>}
      <div className="dev-screen">{children}</div>
      {kind === "soundbox" && <div className="grille" aria-hidden="true" />}
    </div>
  );
}
