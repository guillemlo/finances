import type { Messages } from "../types";

const estadistiques: Messages["estadistiques"] = {
  chart: {
    series: "What to show",
    period: "Period",
    ranges: { "1m": "1M", "3m": "3M", "6m": "6M", "1y": "1Y", all: "All" },
    months: ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"],
    value: "Value",
    gain: "Gain",
    price: "Price",
    since: (date) => `since ${date}`,
    high: "high",
    low: "low",
    /** Compres i vendes marcades al gràfic, comparades amb el mínim i el màxim del període que es veu. */
    trades: {
      zones: { low: "Near the low", mid: "Mid-range", high: "Near the high" },
      buy: { one: (qty) => `Buy · ${qty}`, many: "Buys" },
      sell: { one: (qty) => `Sell · ${qty}`, many: "Sells" },
    },
    aria: (label) => `Over time: ${label}. Drag to see each day.`,
  },
  month: {
    seeMovements: "Movements",
    average: (amount) => `Average of finished months: ${amount}`,
  },
  year: { cumulative: "Savings so far" },
  accounts: { title: "Accounts", update: "Update", total: "Total", empty: "Add each account's balance to see it here" },
  gains: {
    title: "Gains and losses",
    whereFrom: "Where the gain comes from",
    whereFromHeld: "Gain on what you still hold",
    price: "From the price",
    currency: "From the exchange rate",
  },
};

export default estadistiques;
