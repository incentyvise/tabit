/** Sections of /guides, in order. */
export const guideGroups = {
  tabit: "Using Tab",
  compare: "Choosing an app",
  splitting: "Splitting rent, bills and trips",
  splitwise: "Splitwise, explained",
} as const;

export type GuideGroup = keyof typeof guideGroups;
export const groupKeys = Object.keys(guideGroups) as [GuideGroup, ...GuideGroup[]];
