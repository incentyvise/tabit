/** Sections of /guides, in order. */
export const guideGroups = {
  splitwise: "Splitwise, explained",
  compare: "Choosing an app",
  splitting: "Splitting rent and bills",
  tabit: "Using Tab It",
} as const;

export type GuideGroup = keyof typeof guideGroups;
export const groupKeys = Object.keys(guideGroups) as [GuideGroup, ...GuideGroup[]];
