import type { Messages } from "../types";

const objectius: Messages["objectius"] = {
  title: "יעדי חיסכון",
  create: "יעד חיסכון חדש",
  editGoal: "עריכת יעד",
  empty: "הציבו לעצמכם יעד, כמו טיול או קרן חירום, וראו איך מתקרבים אליו.",
  name: "שם",
  namePlaceholder: "למשל: טיול ליפן",
  target: "הסכום הרצוי",
  date: "תאריך (לא חובה)",
  source: "התקדמות",
  byHand: "אזין בעצמי",
  fromAccount: (name) => `היתרה של ${name}`,
  saved: "נחסך עד עכשיו",
  monthly: (amount) => `${amount} בחודש כדי להגיע ליעד`,
  nameRequired: "תנו שם ליעד",
  targetRequired: "הזינו את הסכום שתרצו לחסוך",
};

export default objectius;
