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
    marketInPeriod: "מהשוק",
    inPeriod: "בתקופה",
    high: "שיא",
    low: "שפל",
    /** Compres i vendes marcades al gràfic, comparades amb el mínim i el màxim del període que es veu. */
    trades: {
      buy: { one: (qty) => `קנייה · ${qty}`, many: "קניות", distance: (pct) => `${pct} מעל השפל` },
      sell: { one: (qty) => `מכירה · ${qty}`, many: "מכירות", distance: (pct) => `${pct} מתחת לשיא` },
    },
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
  },
};

export default estadistiques;
