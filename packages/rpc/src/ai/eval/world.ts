import type { TabPeople } from "data";

/** A made-up user with two Sams, two Goa trips and a placeholder. Shared by the tests and the examples. */
export const ME = "u-me";
/** Thursday. */
export const NOW = new Date("2026-12-17T12:00:00Z");

const me = { participantId: "", userId: ME, name: "Alex Rivera", username: "alexr" };
const member = (tab: string, id: string, name: string, username: string | null) => ({
  participantId: `${tab}:${id}`,
  userId: `u-${id}`,
  name,
  username,
});
const tab = (
  id: string,
  name: string,
  currency: string,
  isDirect: boolean,
  people: TabPeople["people"],
): TabPeople => ({ id, name, currency, isDirect, archivedAt: null, people: [{ ...me, participantId: `${id}:me` }, ...people] });

export const TABS: TabPeople[] = [
  tab("flat", "Flat 4B", "USD", false, [
    member("flat", "mei", "Mei Tanaka", "mei"),
    member("flat", "jordan", "Jordan Cole", "jcole"),
  ]),
  tab("goa", "Goa Trip", "INR", false, [
    member("goa", "samlee", "Sam Lee", "samlee"),
    member("goa", "mei", "Mei Tanaka", "mei"),
    { participantId: "goa:priya", userId: null, name: "Priya", username: null },
  ]),
  tab("goa24", "Goa Trip 2024", "INR", false, [member("goa24", "samok", "Sam Okafor", "samok")]),
  tab("d-samlee", "Direct", "USD", true, [member("d-samlee", "samlee", "Sam Lee", "samlee")]),
  tab("d-samok", "Direct", "USD", true, [member("d-samok", "samok", "Sam Okafor", "samok")]),
  tab("d-mei", "Direct", "CAD", true, [member("d-mei", "mei", "Mei Tanaka", "mei")]),
];
