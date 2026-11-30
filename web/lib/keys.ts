export function keys() {
  const e = process.env;
  return {
    sarvam: !!e.SARVAM_API_KEY,
    livekit: !!(e.LIVEKIT_URL && e.LIVEKIT_API_KEY && e.LIVEKIT_API_SECRET),
  };
}
