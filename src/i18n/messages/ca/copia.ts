type Contents = { movements: number; trades: number; accounts: number; groups: number };

/** Textos de la còpia de seguretat (català: la referència de les claus). */
const copia = {
  title: "Còpia de seguretat",
  download: "Baixa una còpia",
  intro: "Un fitxer amb tot: moviments, categories, comptes, cartera, objectius i grups. Serveix per recuperar-ho si mai passa res.",
  downloadButton: "Baixa la còpia",
  last: (date: string) => `Última còpia: ${date}`,
  never: "Encara no n'has fet cap",
  privacy: "Desa'l en un lloc teu, com l'iCloud o el Drive, i no l'enviïs a ningú: hi ha tots els teus números i els enllaços dels grups.",
  saveFile: "Desa el fitxer",
  sheets: "En full de càlcul",
  sheetsHint: "Per mirar-ho amb l'Excel o el Google Sheets.",
  movements: "Moviments",
  trades: "Operacions",
  restore: "Recupera una còpia",
  restoreHint: "Tria el fitxer que vas baixar. Abans de canviar res veuràs què hi ha a dins.",
  choose: "Tria el fitxer",
  busy: "Un moment…",
  from: (date: string) => `Còpia del ${date}`,
  contents: (c: Contents) =>
    [
      `${c.movements} ${c.movements === 1 ? "moviment" : "moviments"}`,
      `${c.trades} ${c.trades === 1 ? "operació" : "operacions"}`,
      `${c.accounts} ${c.accounts === 1 ? "compte" : "comptes"}`,
      `${c.groups} ${c.groups === 1 ? "grup" : "grups"}`,
    ].join(" · "),
  range: (from: string, to: string) => `Del ${from} al ${to}`,
  warning: "S'esborrarà tot el que tens ara i quedarà només el que hi ha en aquesta còpia. No es pot desfer: si dubtes, baixa abans una còpia d'ara.",
  cancel: "Cancel·la",
  replace: "Substitueix",
  done: "Fet. Tornant a l'inici…",
  errors: {
    download: "No s'ha pogut baixar. Torna-ho a provar.",
    invalid: "Aquest fitxer no és una còpia d'aquesta app.",
    tooBig: "El fitxer és massa gran.",
    failed: "No s'ha pogut recuperar. No s'ha canviat res.",
  },
  sheet: {
    movements: ["Data", "Concepte", "Import", "Categoria", "Compte", "Notes"],
    trades: ["Data", "Nom", "Codi", "Operació", "Quantitat", "Preu", "Divisa del preu", "Comissions", "Import total", "Compte", "Notes"],
    sides: { buy: "Compra", sell: "Venda", transfer_in: "Traspàs (entrada)", transfer_out: "Traspàs (sortida)", scrip: "Accions alliberades", rights_sale: "Venda de drets", reward: "Recompensa" } as Record<string, string>,
  },
};

export default copia;
