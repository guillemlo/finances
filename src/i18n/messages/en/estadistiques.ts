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
    marketInPeriod: "from the market",
    inPeriod: "in this period",
    valueNote: "Value is what your holding is worth each day: it drops when you sell, but that isn't a loss.",
    gainNote: "Includes what you hold now and what you've already gained or lost by selling.",
    high: "high",
    low: "low",
    /** Compres i vendes marcades al gràfic, comparades amb el mínim i el màxim del període que es veu. */
    trades: {
      buy: { one: (qty) => `Buy · ${qty}`, many: "Buys", distance: (pct) => `${pct} above the low` },
      sell: { one: (qty) => `Sell · ${qty}`, many: "Sells", distance: (pct) => `${pct} below the high` },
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
    price: "From the price",
    currency: "From the exchange rate",
    note: "The buy price and rate are the average of what you still hold. Fees count towards the price part.",
    sameCurrency: (currency) =>
      `It trades in ${currency}, your currency, so all the gain comes from the price. If it's a fund with companies from other countries, the effect of their currencies is already in the price.`,
  },
};

export default estadistiques;
