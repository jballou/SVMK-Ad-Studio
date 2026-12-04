// One thing plays at a time. Starting any audio or video stops whatever else was playing, and a player calls
// its release when it goes away (including when its page is hidden by navigation).
let current: { stop: () => void } | null = null;

/** Marks this player as the one playing and stops the previous one. Returns a function that gives the slot up. */
export function claimPlayback(stop: () => void): () => void {
  const me = { stop };
  if (current && current !== me) current.stop();
  current = me;
  return () => { if (current === me) current = null; };
}
