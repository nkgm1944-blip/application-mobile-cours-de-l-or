// =====================================================================
//  LISTE DES PIÈCES
//  Pour ajouter une pièce : copiez un bloc { ... } et changez les valeurs.
//  - id          : identifiant unique, sans espace ni accent
//  - nom         : nom affiché
//  - face        : texte court gravé sur la pièce dessinée en haut de page
//  - orFin       : poids d'OR FIN en grammes (pas le poids total de la pièce)
//  - decote      : prime de RACHAT par défaut (le négociant vous achète la
//                  pièce à « valeur métal − decote %»)
//  - prime       : prime de VENTE par défaut (le négociant vous vend la
//                  pièce à « valeur métal + prime %»)
//  - motsCles   : autres façons de taper la pièce dans la recherche
//                  (facultatif ; majuscules et accents ne comptent pas)
//  Ces primes sont des estimations moyennes observées chez les négociants
//  français ; elles varient selon le négociant, l'état et la demande.
//  Ce fichier est utilisé à la fois par la page et par la fonction
//  serveur d'identification photo.
// =====================================================================

export const COINS = [
  { id: "napoleon-20f", face: "20 F",  nom: "Napoléon 20 F",       pays: "France",       orFin: 5.806,  decote: 3, prime: 8, motsCles: "napo, 20 francs, 20f, coq, marianne, genie, louis" },
  { id: "vreneli-20chf", face: "20 CHF", nom: "Vreneli 20 CHF",      pays: "Suisse",       orFin: 5.806,  decote: 3, prime: 8, motsCles: "20 chf, 20 francs suisses, helvetia, suisse" },
  { id: "souverain", face: "1 £",     nom: "Souverain",           pays: "Royaume-Uni",  orFin: 7.322,  decote: 3, prime: 7, motsCles: "sovereign, livre, anglais, angleterre" },
  { id: "krugerrand", face: "1 oz",    nom: "Krugerrand 1 oz",     pays: "Afrique du Sud", orFin: 31.103, decote: 2, prime: 4, motsCles: "kruger, once, oz" },
  { id: "maple-leaf", face: "1 oz",    nom: "Maple Leaf 1 oz",     pays: "Canada",       orFin: 31.103, decote: 2, prime: 4, motsCles: "feuille d'erable, erable, once, oz" },
  { id: "50-pesos", face: "50 $",      nom: "50 Pesos mexicains",  pays: "Mexique",      orFin: 37.5,   decote: 2, prime: 5, motsCles: "centenario, mexique, pesos" },
  // Exemple d'ajout :
  // { id: "10-francs", face: "10 F", nom: "Demi-Napoléon 10 F", pays: "France", orFin: 2.903, decote: 4, prime: 10, motsCles: "demi napoleon, 10f" },
];
