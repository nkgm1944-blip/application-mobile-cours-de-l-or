// =====================================================================
//  CATALOGUE DES PIÈCES
//  Pour ajouter une pièce : copiez un bloc { ... } et changez les valeurs.
//  - id        : identifiant unique, sans espace ni accent
//  - face      : texte court gravé sur la pièce dessinée (4-6 caractères)
//  - nom       : nom affiché
//  - pays      : pays émetteur
//  - annees    : années de frappe
//  - poids     : poids TOTAL de la pièce en grammes
//  - titre     : pureté en millièmes (900 = 90 % d'or)
//  - orFin     : poids d'OR PUR en grammes (= poids × titre / 1000)
//  - diametre  : en millimètres
//  - avers / revers : motifs, pour aider la reconnaissance par photo
//  - decote    : marge du négociant quand il vous ACHÈTE la pièce (%)
//  - prime     : marge du négociant quand il vous VEND la pièce (%)
//  - motsCles  : autres façons de taper la pièce dans la recherche
//  Les marges sont des moyennes observées chez les négociants ; elles
//  varient selon le négociant, l'état de la pièce et la demande.
//  Ce fichier sert à la page ET à la fonction serveur de reconnaissance.
// =====================================================================

export const COINS = [
  // ---------- France ----------
  { id: "napoleon-20f", face: "20 F", nom: "Napoléon 20 F", pays: "France", annees: "1803-1914",
    poids: 6.45, titre: 900, orFin: 5.806, diametre: 21,
    avers: "Tête de Napoléon, Marianne, Génie ou Cérès selon l'époque", revers: "« 20 FRANCS » dans une couronne, ou coq (type Coq 1899-1914)",
    decote: 3, prime: 8, motsCles: "napo, 20 francs, 20f, coq, marianne, genie, louis, ceres" },
  { id: "demi-napoleon-10f", face: "10 F", nom: "Demi-Napoléon 10 F", pays: "France", annees: "1850-1914",
    poids: 3.23, titre: 900, orFin: 2.903, diametre: 19,
    avers: "Tête de Napoléon III, Cérès ou Marianne", revers: "« 10 FRANCS » dans une couronne, ou coq",
    decote: 4, prime: 12, motsCles: "10 francs, 10f, demi napo" },
  { id: "40f", face: "40 F", nom: "40 Francs or", pays: "France", annees: "1803-1839",
    poids: 12.9, titre: 900, orFin: 11.61, diametre: 26,
    avers: "Napoléon Ier, Louis XVIII, Charles X ou Louis-Philippe", revers: "« 40 FRANCS » dans une couronne ou sous un écu",
    decote: 4, prime: 10, motsCles: "40 francs, quarante francs" },
  { id: "50f", face: "50 F", nom: "50 Francs Napoléon III", pays: "France", annees: "1855-1904",
    poids: 16.13, titre: 900, orFin: 14.516, diametre: 28,
    avers: "Napoléon III tête nue ou laurée, ou Génie", revers: "Armoiries impériales « 50 FRANCS »",
    decote: 4, prime: 10, motsCles: "50 francs, cinquante francs" },
  { id: "100f", face: "100 F", nom: "100 Francs or", pays: "France", annees: "1855-1936",
    poids: 32.26, titre: 900, orFin: 29.032, diametre: 35,
    avers: "Napoléon III ou Génie ailé (IIIe République)", revers: "Armoiries « 100 FRANCS »",
    decote: 3, prime: 8, motsCles: "100 francs, cent francs, genie" },

  // ---------- Suisse ----------
  { id: "vreneli-20chf", face: "20 CHF", nom: "Vreneli 20 CHF", pays: "Suisse", annees: "1897-1949",
    poids: 6.45, titre: 900, orFin: 5.806, diametre: 21,
    avers: "Buste d'Helvetia (jeune femme) devant les Alpes, « HELVETIA »", revers: "Écu suisse à croix, « 20 Fr. » et branche de chêne",
    decote: 3, prime: 8, motsCles: "20 chf, 20 francs suisses, helvetia, suisse, vreneli" },
  { id: "vreneli-10chf", face: "10 CHF", nom: "Vreneli 10 CHF", pays: "Suisse", annees: "1911-1922",
    poids: 3.23, titre: 900, orFin: 2.903, diametre: 19,
    avers: "Buste d'Helvetia devant les Alpes", revers: "Écu suisse, « 10 Fr. »",
    decote: 4, prime: 12, motsCles: "10 chf, 10 francs suisses, petit vreneli" },

  // ---------- Union latine et Europe ----------
  { id: "20f-belge", face: "20 FB", nom: "20 Francs belges", pays: "Belgique", annees: "1865-1914",
    poids: 6.45, titre: 900, orFin: 5.806, diametre: 21,
    avers: "Léopold II ou Albert Ier", revers: "Armoiries couronnées « 20 FRANCS »",
    decote: 3, prime: 8, motsCles: "belgique, leopold, union latine" },
  { id: "20-lires", face: "20 L", nom: "20 Lires italiennes", pays: "Italie", annees: "1861-1927",
    poids: 6.45, titre: 900, orFin: 5.806, diametre: 21,
    avers: "Victor-Emmanuel II ou Umberto Ier", revers: "Armoiries de Savoie couronnées « L. 20 »",
    decote: 3, prime: 8, motsCles: "italie, lire, union latine, umberto" },
  { id: "20-mark", face: "20 M", nom: "20 Mark allemands", pays: "Allemagne", annees: "1871-1915",
    poids: 7.965, titre: 900, orFin: 7.168, diametre: 22.5,
    avers: "Empereur ou roi (Guillaume II, Louis III…)", revers: "Aigle impérial « DEUTSCHES REICH 20 MARK »",
    decote: 3, prime: 8, motsCles: "allemagne, mark, reich, wilhelm" },
  { id: "10-florins", face: "10 G", nom: "10 Florins néerlandais", pays: "Pays-Bas", annees: "1875-1933",
    poids: 6.729, titre: 900, orFin: 6.056, diametre: 22.5,
    avers: "Guillaume III ou reine Wilhelmine", revers: "Armoiries couronnées « 10 G »",
    decote: 3, prime: 8, motsCles: "pays bas, gulden, wilhelmina, hollande" },
  { id: "20-kronen", face: "20 K", nom: "20 Couronnes autrichiennes", pays: "Autriche", annees: "1892-1916",
    poids: 6.775, titre: 900, orFin: 6.098, diametre: 21,
    avers: "François-Joseph Ier", revers: "Aigle bicéphale « 20 COR »",
    decote: 3, prime: 8, motsCles: "autriche, corona, kronen, couronnes" },
  { id: "100-kronen", face: "100 K", nom: "100 Couronnes autrichiennes", pays: "Autriche", annees: "1908-1915 (refrappes)",
    poids: 33.875, titre: 900, orFin: 30.488, diametre: 37,
    avers: "François-Joseph Ier", revers: "Aigle bicéphale « 100 CORONA »",
    decote: 2, prime: 5, motsCles: "autriche, corona, kronen, 100 couronnes" },
  { id: "ducat", face: "1 D", nom: "Ducat autrichien", pays: "Autriche", annees: "1915 (refrappe)",
    poids: 3.491, titre: 986, orFin: 3.442, diametre: 19.75,
    avers: "François-Joseph Ier lauré", revers: "Aigle bicéphale couronné",
    decote: 4, prime: 10, motsCles: "ducat, dukat, autriche" },
  { id: "4-ducats", face: "4 D", nom: "4 Ducats autrichiens", pays: "Autriche", annees: "1915 (refrappe)",
    poids: 13.964, titre: 986, orFin: 13.77, diametre: 39.5,
    avers: "François-Joseph Ier lauré", revers: "Grand aigle bicéphale couronné",
    decote: 3, prime: 7, motsCles: "4 ducats, quatre ducats, dukaten" },

  // ---------- Royaume-Uni ----------
  // Souverain : même poids et même or pour tous les règnes ; seul le portrait change.
  // (l'identifiant « souverain » est gardé pour Elizabeth II : les collections déjà
  //  enregistrées sur les téléphones restent valables)
  { id: "souverain-victoria-jeune", face: "VIC", nom: "Souverain Victoria tête jeune", pays: "Royaume-Uni", annees: "1838-1887",
    poids: 7.988, titre: 917, orFin: 7.322, diametre: 22.05,
    avers: "Jeune reine Victoria, cheveux noués en chignon, « VICTORIA D:G: BRITANNIAR: REGINA F:D: »", revers: "Écu couronné dans une couronne de laurier, ou Saint Georges terrassant le dragon (à partir de 1871)",
    decote: 3, prime: 7, motsCles: "sovereign, victoria, young head, tete jeune, reine" },
  { id: "souverain-victoria-jubile", face: "VIC", nom: "Souverain Victoria Jubilé", pays: "Royaume-Uni", annees: "1887-1893",
    poids: 7.988, titre: 917, orFin: 7.322, diametre: 22.05,
    avers: "Victoria avec petite couronne et voile (effigie du Jubilé)", revers: "Saint Georges terrassant le dragon",
    decote: 3, prime: 7, motsCles: "sovereign, victoria, jubilee, jubile, reine" },
  { id: "souverain-victoria-voilee", face: "VIC", nom: "Souverain Victoria tête voilée", pays: "Royaume-Uni", annees: "1893-1901",
    poids: 7.988, titre: 917, orFin: 7.322, diametre: 22.05,
    avers: "Victoria âgée, voilée et couronnée (« old head »)", revers: "Saint Georges terrassant le dragon",
    decote: 3, prime: 7, motsCles: "sovereign, victoria, old head, veiled, voilee, vieille, reine" },
  { id: "souverain-edouard-vii", face: "E VII", nom: "Souverain Édouard VII", pays: "Royaume-Uni", annees: "1902-1910",
    poids: 7.988, titre: 917, orFin: 7.322, diametre: 22.05,
    avers: "Édouard VII tête nue, barbu, tourné vers la droite, « EDWARDVS VII »", revers: "Saint Georges terrassant le dragon",
    decote: 3, prime: 7, motsCles: "sovereign, edouard, edward, edwardvs, roi" },
  { id: "souverain-george-v", face: "G V", nom: "Souverain George V", pays: "Royaume-Uni", annees: "1911-1932",
    poids: 7.988, titre: 917, orFin: 7.322, diametre: 22.05,
    avers: "George V tête nue, barbu, tourné vers la gauche, « GEORGIVS V »", revers: "Saint Georges terrassant le dragon (frappé aussi au Canada, en Australie, en Inde et en Afrique du Sud)",
    decote: 3, prime: 7, motsCles: "sovereign, george, georges, georgivs, george 5, roi" },
  { id: "souverain", face: "E II", nom: "Souverain Elizabeth II", pays: "Royaume-Uni", annees: "1957-2022",
    poids: 7.988, titre: 917, orFin: 7.322, diametre: 22.05,
    avers: "Elizabeth II, portrait selon l'époque (jeune avec laurier, puis diadème), « ELIZABETH II »", revers: "Saint Georges terrassant le dragon",
    decote: 3, prime: 7, motsCles: "sovereign, elizabeth, elisabeth, reine, livre, anglais, angleterre" },
  { id: "souverain-charles-iii", face: "C III", nom: "Souverain Charles III", pays: "Royaume-Uni", annees: "2023-aujourd'hui",
    poids: 7.988, titre: 917, orFin: 7.322, diametre: 22.05,
    avers: "Charles III tête nue, tourné vers la gauche, « CHARLES III »", revers: "Saint Georges terrassant le dragon",
    decote: 3, prime: 7, motsCles: "sovereign, charles, roi" },
  { id: "demi-souverain", face: "½ £", nom: "Demi-Souverain", pays: "Royaume-Uni", annees: "1817-aujourd'hui",
    poids: 3.994, titre: 917, orFin: 3.661, diametre: 19.3,
    avers: "Souverain britannique", revers: "Saint Georges terrassant le dragon",
    decote: 4, prime: 10, motsCles: "half sovereign, demi souverain" },
  { id: "britannia", face: "1 oz", nom: "Britannia 1 oz", pays: "Royaume-Uni", annees: "1987-aujourd'hui",
    poids: 31.104, titre: 999.9, orFin: 31.103, diametre: 38.61,
    avers: "Souverain britannique", revers: "Britannia debout avec trident et bouclier",
    decote: 2, prime: 4, motsCles: "britannia, once, oz" },

  // ---------- Onces modernes ----------
  { id: "krugerrand", face: "1 oz", nom: "Krugerrand 1 oz", pays: "Afrique du Sud", annees: "1967-aujourd'hui",
    poids: 33.93, titre: 917, orFin: 31.103, diametre: 32.77,
    avers: "Paul Kruger de profil « SUID-AFRIKA SOUTH AFRICA »", revers: "Antilope springbok bondissant",
    decote: 2, prime: 4, motsCles: "kruger, once, oz, springbok" },
  { id: "krugerrand-demi", face: "½ oz", nom: "Krugerrand ½ oz", pays: "Afrique du Sud", annees: "1980-aujourd'hui",
    poids: 16.965, titre: 917, orFin: 15.552, diametre: 27.07,
    avers: "Paul Kruger de profil", revers: "Springbok bondissant « 1/2 OZ »",
    decote: 3, prime: 6, motsCles: "demi kruger, 1/2 once" },
  { id: "maple-leaf", face: "1 oz", nom: "Maple Leaf 1 oz", pays: "Canada", annees: "1979-aujourd'hui",
    poids: 31.11, titre: 999.9, orFin: 31.103, diametre: 30,
    avers: "Souverain britannique « ELIZABETH II / CHARLES III CANADA »", revers: "Feuille d'érable « FINE GOLD 1 OZ OR PUR »",
    decote: 2, prime: 4, motsCles: "feuille d'erable, erable, once, oz, canada" },
  { id: "philharmonique", face: "1 oz", nom: "Philharmonique de Vienne 1 oz", pays: "Autriche", annees: "1989-aujourd'hui",
    poids: 31.103, titre: 999.9, orFin: 31.103, diametre: 37,
    avers: "Orgue du Musikverein de Vienne", revers: "Instruments de l'orchestre (violoncelle, violons, cor…)",
    decote: 2, prime: 4, motsCles: "philharmoniker, vienne, philharmonie, once" },
  { id: "american-eagle", face: "1 oz", nom: "American Eagle 1 oz", pays: "États-Unis", annees: "1986-aujourd'hui",
    poids: 33.931, titre: 917, orFin: 31.103, diametre: 32.7,
    avers: "Liberté marchant avec torche et rameau « LIBERTY »", revers: "Aigle (famille d'aigles ou tête d'aigle selon l'année)",
    decote: 2, prime: 5, motsCles: "eagle, aigle, usa, once, liberty" },
  { id: "buffalo", face: "1 oz", nom: "American Buffalo 1 oz", pays: "États-Unis", annees: "2006-aujourd'hui",
    poids: 31.108, titre: 999.9, orFin: 31.103, diametre: 32.7,
    avers: "Profil d'Amérindien « LIBERTY »", revers: "Bison « UNITED STATES OF AMERICA »",
    decote: 2, prime: 5, motsCles: "bison, buffalo, usa, once" },
  { id: "kangourou", face: "1 oz", nom: "Kangourou (Nugget) 1 oz", pays: "Australie", annees: "1986-aujourd'hui",
    poids: 31.107, titre: 999.9, orFin: 31.103, diametre: 32.1,
    avers: "Souverain britannique « AUSTRALIA »", revers: "Kangourou (motif différent chaque année)",
    decote: 2, prime: 4, motsCles: "kangaroo, nugget, australie, once" },
  { id: "panda", face: "30 g", nom: "Panda chinois 30 g", pays: "Chine", annees: "2016-aujourd'hui",
    poids: 30, titre: 999, orFin: 29.97, diametre: 32,
    avers: "Temple du Ciel de Pékin", revers: "Panda (motif différent chaque année)",
    decote: 2, prime: 5, motsCles: "panda, chine, 30 grammes" },

  // ---------- Amériques ----------
  { id: "50-pesos", face: "50 $", nom: "50 Pesos mexicains", pays: "Mexique", annees: "1921-1947",
    poids: 41.667, titre: 900, orFin: 37.5, diametre: 37,
    avers: "Ange de l'Indépendance, volcans, « 37.5 Gr. ORO PURO »", revers: "Aigle sur un cactus avec serpent",
    decote: 2, prime: 5, motsCles: "centenario, mexique, pesos" },
  { id: "20-pesos", face: "20 $", nom: "20 Pesos mexicains", pays: "Mexique", annees: "1917-1959",
    poids: 16.666, titre: 900, orFin: 15.0, diametre: 27.5,
    avers: "Calendrier aztèque (pierre du Soleil)", revers: "Aigle sur un cactus avec serpent",
    decote: 3, prime: 6, motsCles: "mexique, pesos, azteque" },
  { id: "20-dollars", face: "20 $", nom: "20 Dollars US (Double Eagle)", pays: "États-Unis", annees: "1849-1933",
    poids: 33.436, titre: 900, orFin: 30.093, diametre: 34,
    avers: "Tête de la Liberté, ou Liberté debout (Saint-Gaudens)", revers: "Aigle héraldique ou aigle en vol",
    decote: 3, prime: 7, motsCles: "double eagle, saint gaudens, liberty, usa" },
  { id: "10-dollars", face: "10 $", nom: "10 Dollars US (Eagle)", pays: "États-Unis", annees: "1795-1933",
    poids: 16.718, titre: 900, orFin: 15.046, diametre: 27,
    avers: "Tête de la Liberté ou Indien (Indian Head)", revers: "Aigle",
    decote: 3, prime: 8, motsCles: "eagle, indian head, liberty, usa" },
];
