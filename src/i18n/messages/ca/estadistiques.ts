/** Gràfics i estadístiques compartits per diverses pantalles (català: la referència de les claus). */
const estadistiques = {
  chart: {
    series: "Què es mostra",
    period: "Període",
    ranges: { "1m": "1 M", "3m": "3 M", "6m": "6 M", "1y": "1 A", all: "Tot" },
    months: ["gen.", "febr.", "març", "abr.", "maig", "juny", "jul.", "ag.", "set.", "oct.", "nov.", "des."],
    value: "Valor",
    gain: "Guany",
    price: "Preu",
    /** Canvi en el període, sense comptar els diners que s'hi han afegit o retirat. */
    since: (date: string) => (/^(1|11)\//.test(date) ? `des de l'${date}` : `des del ${date}`),
    high: "màx.",
    low: "mín.",
    /** Compres i vendes marcades al gràfic, comparades amb el mínim i el màxim del període que es veu. */
    trades: {
      zones: { low: "Prop del mínim", mid: "A mig camí", high: "Prop del màxim" },
      buy: { one: (qty: string) => `Compra · ${qty}`, many: "Compres" },
      sell: { one: (qty: string) => `Venda · ${qty}`, many: "Vendes" },
    },
    aria: (label: string) => `Evolució: ${label}. Arrossega el dit per veure cada dia.`,
  },
  month: {
    seeMovements: "Moviments",
    average: (amount: string) => `Mitjana dels mesos tancats: ${amount}`,
  },
  year: { cumulative: "Estalvi acumulat" },
  accounts: { title: "Comptes", update: "Actualitza", total: "Total", empty: "Posa el saldo de cada compte per veure'l aquí" },
  gains: {
    title: "Guanys i pèrdues",
    whereFrom: "D'on ve el guany",
    whereFromHeld: "Guany del que encara tens",
    price: "Pel preu",
    currency: "Pel canvi de divisa",
  },
};

export default estadistiques;
