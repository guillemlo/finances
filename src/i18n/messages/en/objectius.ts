import type { Messages } from "../types";

const objectius: Messages["objectius"] = {
  title: "Savings goals",
  create: "New savings goal",
  editGoal: "Edit goal",
  empty: "Set yourself a goal, like a trip or a rainy-day fund, and watch yourself get closer.",
  name: "Name",
  namePlaceholder: "e.g. Trip to Japan",
  target: "Target",
  date: "Date (optional)",
  source: "Progress",
  byHand: "I'll type it in",
  fromAccount: (name) => `${name} balance`,
  saved: "Saved so far",
  monthly: (amount) => `${amount} a month to get there`,
  nameRequired: "Give the goal a name",
  targetRequired: "Enter the amount you want to save",
};

export default objectius;
