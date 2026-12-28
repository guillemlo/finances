import type { Messages } from "../types";

const estadistiques: Messages["estadistiques"] = {
  chart: {
    series: "מה להציג",
    period: "תקופה",
    ranges: { "1m": "ח׳", "3m": "3 ח׳", "6m": "6 ח׳", "1y": "שנה", all: "הכול" },
    months: ["ינו׳", "פבר׳", "מרץ", "אפר׳", "מאי", "יוני", "יולי", "אוג׳", "ספט׳", "אוק׳", "נוב׳", "דצמ׳"],
    value: "שווי",
    gain: "רווח",
    price: "מחיר",
    marketInPeriod: "ללא הפקדות",
    inPeriod: "בתקופה",
    aria: (label) => `התפתחות: ${label}. גררו את האצבע כדי לראות כל יום.`,
  },
  month: {
    seeMovements: "תנועות",
    average: (amount) => `ממוצע החודשים שהסתיימו: ${amount}`,
  },
  year: { cumulative: "חיסכון מצטבר" },
  accounts: { title: "חשבונות", update: "עדכון", total: "סך הכול", empty: "הזינו את היתרה של כל חשבון כדי לראות אותה כאן" },
  gains: {
    title: "רווחים והפסדים",
    whereFrom: "מאיפה מגיע הרווח",
    price: "מהמחיר",
    currency: "משער המטבע",
    note: "מחיר הקנייה והשער הם הממוצע של מה שעדיין בידיכם. העמלות נכללות בחלק של המחיר.",
    sameCurrency: (currency) =>
      `נסחר ב-${currency}, המטבע שלכם, ולכן כל הרווח מגיע מהמחיר. אם זו קרן עם חברות ממדינות אחרות, השפעת המטבעות שלהן כבר כלולה במחיר.`,
  },
};

export default estadistiques;
