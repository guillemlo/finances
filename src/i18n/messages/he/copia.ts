import type { Messages } from "../types";

const copia: Messages["copia"] = {
  title: "גיבוי",
  download: "הורדת גיבוי",
  downloadButton: "הורדת הגיבוי",
  last: (date) => `גיבוי אחרון: ${date}`,
  never: "עדיין אין גיבוי",
  privacy: "כדאי לשמור אותו במקום פרטי, כמו iCloud או Drive, ולא לשלוח לאף אחד: יש בו את כל המספרים שלך ואת הקישורים לקבוצות.",
  saveFile: "שמירת הקובץ",
  sheets: "כגיליון אלקטרוני",
  movements: "תנועות",
  trades: "פעולות",
  restore: "שחזור גיבוי",
  choose: "בחירת קובץ",
  busy: "רגע אחד…",
  from: (date) => `גיבוי מתאריך ${date}`,
  contents: (c) =>
    [
      c.movements === 1 ? "תנועה אחת" : `${c.movements} תנועות`,
      c.trades === 1 ? "פעולה אחת" : `${c.trades} פעולות`,
      c.accounts === 1 ? "חשבון אחד" : `${c.accounts} חשבונות`,
      c.groups === 1 ? "קבוצה אחת" : `${c.groups} קבוצות`,
    ].join(" · "),
  range: (from, to) => `מ-${from} עד ${to}`,
  warning: "כל מה שיש עכשיו יימחק ויוחלף במה שיש בגיבוי הזה. אי אפשר לבטל: אם יש ספק, כדאי להוריד קודם גיבוי של היום.",
  cancel: "ביטול",
  replace: "החלפה",
  done: "בוצע. חוזרים לדף הבית…",
  errors: {
    download: "ההורדה נכשלה. כדאי לנסות שוב.",
    invalid: "הקובץ הזה אינו גיבוי של האפליקציה.",
    tooBig: "הקובץ גדול מדי.",
    failed: "השחזור נכשל. שום דבר לא השתנה.",
  },
  sheet: {
    movements: ["תאריך", "תיאור", "סכום", "קטגוריה", "חשבון", "הערות"],
    trades: ["תאריך", "שם", "קוד", "פעולה", "כמות", "מחיר", "מטבע המחיר", "עמלות", "סכום כולל", "חשבון", "הערות"],
    sides: { buy: "קנייה", sell: "מכירה", transfer_in: "העברה נכנסת", transfer_out: "העברה יוצאת", scrip: "מניות הטבה", rights_sale: "מכירת זכויות", reward: "תגמול" },
  },
};

export default copia;
