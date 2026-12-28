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
    marketInPeriod: "sense aportacions",
    inPeriod: "en el període",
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
    price: "Pel preu",
    currency: "Pel canvi de divisa",
    note: "El preu i el canvi de compra són la mitjana del que encara tens. Les comissions compten a la part del preu.",
    sameCurrency: (currency: string) =>
      `Cotitza en ${currency}, la teva divisa: tot el guany ve del preu. Si és un fons amb empreses d'altres països, l'efecte de les seves divises ja és dins del preu.`,
  },
};

export default estadistiques;
