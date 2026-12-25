/** The people in the examples. Each seed gives a face in a colour of its own. */
export const faceSeeds = { You: "you", Alex: "alex", Mei: "mei", Sam: "tess" };

export type ExamplePerson = keyof typeof faceSeeds;
export const examplePeople = Object.keys(faceSeeds) as ExamplePerson[];
