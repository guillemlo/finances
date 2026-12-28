/** Textos dels objectius d'estalvi (català: la referència de les claus). */
const objectius = {
  title: "Objectius d'estalvi",
  create: "Nou objectiu d'estalvi",
  editGoal: "Editar objectiu",
  empty: "Posa't una meta, com un viatge o un coixí per a imprevistos, i mira com t'hi acostes.",
  name: "Nom",
  namePlaceholder: "p. ex. Viatge al Japó",
  target: "Vull estalviar",
  date: "Data (opcional)",
  source: "Quant portes",
  byHand: "Ho escric jo",
  fromAccount: (name: string) => `Saldo de ${name}`,
  saved: "Import actual",
  monthly: (amount: string) => `${amount} al mes per arribar-hi`,
  nameRequired: "Posa un nom a l'objectiu",
  targetRequired: "Escriu l'import que vols estalviar",
};

export default objectius;
