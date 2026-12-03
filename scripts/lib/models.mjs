/** Shared model-tag filtering and sit status helpers for sit.mjs and sit-vibe.mjs. */

/** Same needles as ghost-on-the-menu listPilotModels. Never POST these. */
export const SKIP_MODEL =
  /embed|nomic|translategemma|jam-ft|grader|aya-expanse|qwen3\.6:latest|deepseek-v3\.1|qwen3-coder:480b|glm-4\.6/i;

export function isCloudTag(name) {
  return /:cloud$|-cloud$/.test(String(name ?? ''));
}

/** Cloud tags first. SKIP_MODEL never listed, so it is never POSTed. */
export function sitModels(names) {
  const keep = [...(names ?? [])].filter((n) => String(n).trim() !== '' && !SKIP_MODEL.test(n));
  keep.sort((a, b) => {
    const ac = isCloudTag(a) ? 0 : 1;
    const bc = isCloudTag(b) ? 0 : 1;
    if (ac !== bc) return ac - bc;
    return String(a).localeCompare(String(b));
  });
  return keep;
}

export function skipSentence(name) {
  return `${name} is SKIP_MODEL, never POSTed`;
}
