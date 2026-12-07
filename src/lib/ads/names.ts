/**
 * The creative's own name (`DodgeballStory`), which is what an ad is called. The campaign it runs in (`Today's SVMK`) is shared by many ads,
 * and the content tag the ad name starts with (`368` in `368MissingPieces052026`) is a separate field, so neither is the title.
 */
export function creativeName(a: { conceptKey: string; contentTag?: string }): string {
  const key = a.conceptKey.trim();
  const tag = (a.contentTag ?? "").trim();
  return tag && key.length > tag.length && key.toLowerCase().startsWith(tag.toLowerCase()) ? key.slice(tag.length) : key;
}
