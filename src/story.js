// tous les textes du jeu
//
// l'histoire (pour pas oublier) :
// il a 42 ans, il reve de 3 endroits depuis qu'il est petit. c'est le meme jour, dimanche 14 juin 1992
// 06:12 le quai : sa mere monte dans le train
// 14:06 les collines : son pere l'emmene se promener
// 23:51 l'arret de bus : il attend qu'elle revienne, elle revient pas
// le lendemain il a enregistré par dessus la cassette. elle s'appelait Magnolia
// la voix qui dit TU c'est lui enfant

// phrases dans les salles (selon le nb de mondes faits)
export const ROOM_LINES = {
  s01: [
    'C\'EST ICI QU\'ON A MONTÉ TES SOUVENIRS',
    'TU AS RETROUVÉ UNE BANDE',
    'ARRÊTE DE CHERCHER',
    'TU TE SOUVIENS QUI A APPUYÉ SUR REC ?',
  ],
  s02: [
    'UNE SEULE TÉLÉ DIT LA VÉRITÉ',
    'LES AUTRES MENTENT POUR TE PROTÉGER',
    'ELLE N\'EST DANS AUCUNE TÉLÉ',
    'TU AVAIS HUIT ANS',
  ],
  s03: [
    'IL TE MANQUE TROIS BANDES',
    'REGARDE LA DATE',
    'TOUJOURS LE MÊME DIMANCHE',
    'VA JUSQU\'AU BOUT',
  ],
};

export const IDLE_LINES = ['TU ATTENDS ENCORE ?', 'ELLE NE VIENDRA PAS', 'C\'ÉTAIT UN DIMANCHE', 'TU AVAIS HUIT ANS', 'TU T\'EN SOUVIENS, MAINTENANT ?'];

// a la fin de chaque monde
export const WORLD_LINES = {
  collines: { end: 'ASSIEDS-TOI' },
  arret: { end: 'LE DERNIER BUS EST PASSÉ' },
  train: { end: 'ELLE NE SE RETOURNE PAS' },
};

// les 3 heures
export const WORLD_TITLES = {
  train: 'DIM. 14/06/92 — 06:12',
  collines: 'DIM. 14/06/92 — 14:06',
  arret: 'DIM. 14/06/92 — 23:51',
};

// quand on revient d'un monde
export const FOUND_LINES = ['UNE BANDE', 'ENCORE UNE', 'LA DERNIÈRE'];

export function lineFor(prefix, found) {
  const arr = ROOM_LINES[prefix];
  return arr[Math.min(found, arr.length - 1)];
}

// textes des mauvais ecrans
export const LOST_TITLES = ['SOUVENIR INTROUVABLE', 'SOUVENIR PERDU'];
export const LOST_LINES = [
  'Ta chambre, le lundi. Le lit était fait. Tu ne le faisais jamais.',
  'La cuisine. Papa a mis trois assiettes. Puis il en a rangé une.',
  'L\'école, le lundi. Personne ne t\'a posé de questions. Personne.',
  'Le répondeur. Un message de quatre secondes. Tu ne l\'as jamais écouté.',
  'Noël 92. Un cadeau sans étiquette sous le sapin.',
  'La salle de bain. Il restait son parfum. Papa l\'a jeté en mars.',
  'Le jardin. Papa a coupé un arbre. Tu ne sais plus lequel.',
  'Tes dix ans. Sur la photo, quelqu\'un a été découpé.',
  'Le collège. Une femme te faisait signe derrière la grille. Tu n\'as pas regardé.',
  'Le grenier. Une boîte de cassettes. Il en manque une.',
  'Ton mariage. Une chaise vide au premier rang. Tu ne sais pas pour qui.',
  'La gare, vingt ans plus tard. Tu n\'as pas réussi à descendre du train.',
  'Ta fille sur la balançoire. Elle a un sourire que tu ne connais pas.',
  'Le salon, juin 92. Le voyant REC est allumé. Ta main est sur la touche.',
];

// texte de fin
// [texte, classe css] : clock / voice (la mere) / you
export const REVEAL_LINES = [
  ['◀◀ REMBOBINAGE', 'rew'],
  ['DIM. 14/06/92 — 06:12:04', 'clock'],
  ['Le quai. Maman s\'accroupit devant toi.'],
  ['« Je reviens ce soir, mon cœur.', 'voice'],
  ['Attends-moi. »', 'voice'],
  ['Tu as attendu. À l\'arrêt de bus. Jusqu\'au dernier.'],
  ['Elle n\'est jamais revenue.'],
  ['Le lendemain, tu as pris la cassette du dimanche.'],
  ['Et tu as appuyé sur REC.'],
  ['PERSONNE NE T\'A VOLÉ CE JOUR-LÀ', 'you'],
  ['C\'EST TOI QUI L\'AS EFFACÉ', 'you'],
  ['POUR ARRÊTER DE L\'ATTENDRE', 'you'],
];
