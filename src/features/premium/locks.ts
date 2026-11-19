// Whether a lesson or path is closed to this viewer: Premium content, and a viewer without Premium.
// The server enforces the same rule (src/server/access/premium.ts); pages use this to offer "Go Premium" instead.
export const lockedFor = (item: { premium?: boolean }, viewerPremium: boolean) => !!item.premium && !viewerPremium;
