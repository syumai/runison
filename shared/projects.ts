import { languageStarters } from "./language-starters.ts";
export const projects = {
  ...languageStarters,
  basic: {
    title: "Main file only",
    description:
      "Start with the language sample and add your own files and folders.",
    server: false,
  },
  leaderboard: {
    title: "Leaderboard",
    description:
      "Edit the scores, then press Run. Three files separate the data, ranking logic and console output.",
    server: false,
  },
  poll: {
    title: "Live poll",
    description:
      "Press Serve and share the URL to collect votes for tea or coffee. Edit the page separately from the server logic.",
    server: true,
  },
};
export type ProjectId = keyof typeof projects;
export function isProject(value: unknown): value is ProjectId {
  return typeof value === "string" && Object.hasOwn(projects, value);
}
