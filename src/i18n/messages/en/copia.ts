import type { Messages } from "../types";

const copia: Messages["copia"] = {
  title: "Backup",
  download: "Download a backup",
  intro: "One file with everything: movements, categories, accounts, portfolio, goals and groups. Use it to get your data back if anything ever goes wrong.",
  downloadButton: "Download backup",
  last: (date) => `Last backup: ${date}`,
  never: "You haven't made one yet",
  privacy: "Keep it somewhere of your own, such as iCloud or Drive, and don't send it to anyone: it holds all your figures and your group links.",
  saveFile: "Save file",
  sheets: "As a spreadsheet",
  sheetsHint: "To look at it in Excel or Google Sheets.",
  movements: "Movements",
  trades: "Trades",
  restore: "Restore a backup",
  restoreHint: "Choose the file you downloaded. You'll see what's inside before anything changes.",
  choose: "Choose file",
  busy: "One moment…",
  from: (date) => `Backup from ${date}`,
  contents: (c) =>
    [
      `${c.movements} ${c.movements === 1 ? "movement" : "movements"}`,
      `${c.trades} ${c.trades === 1 ? "trade" : "trades"}`,
      `${c.accounts} ${c.accounts === 1 ? "account" : "accounts"}`,
      `${c.groups} ${c.groups === 1 ? "group" : "groups"}`,
    ].join(" · "),
  range: (from, to) => `From ${from} to ${to}`,
  warning: "Everything you have now will be deleted and replaced with what's in this backup. This can't be undone: if in doubt, download a backup of today first.",
  cancel: "Cancel",
  replace: "Replace",
  done: "Done. Going back home…",
  errors: {
    download: "Couldn't download it. Try again.",
    invalid: "This file isn't a backup from this app.",
    tooBig: "The file is too big.",
    failed: "Couldn't restore it. Nothing has changed.",
  },
  sheet: {
    movements: ["Date", "Concept", "Amount", "Category", "Account", "Notes"],
    trades: ["Date", "Name", "Code", "Trade", "Quantity", "Price", "Price currency", "Fees", "Total amount", "Account", "Notes"],
    sides: { buy: "Buy", sell: "Sell", transfer_in: "Transfer in", transfer_out: "Transfer out", scrip: "Scrip shares", rights_sale: "Rights sale", reward: "Reward" },
  },
};

export default copia;
