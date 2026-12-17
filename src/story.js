// ---------------------------------------------------------------------------------------------
// L'HISTOIRE (référence pour tous les textes)
//
// Lui : 42 ans, né en 1984. Depuis plus de 30 ans il rêve de trois endroits — c'est tout ce qu'il
// lui reste de son enfance. Ce sont en fait trois moments du MÊME jour : dimanche 14 juin 1992.
//   06:12  le quai de gare : sa mère lui lâche la main, « juste une seconde », et monte dans le train ;
//   14:06  les collines    : papa l'emmène se promener pour ne pas en parler ;
//   23:51  l'arrêt de bus  : il attend qu'elle revienne par le dernier bus. Elle ne revient pas.
// Le lendemain, à 8 ans, il a enregistré par-dessus la cassette de ce dimanche. Personne ne lui a volé
// ce souvenir : c'est lui qui l'a effacé, pour arrêter d'attendre. Elle s'appelait Magnolia.
//
// La RÉGIE, c'est l'endroit où sa mémoire a été montée. La voix qui dit « TU », c'est lui, enfant :
// le monteur. Elle sait tout, elle l'aide et le retient à la fois.
// ---------------------------------------------------------------------------------------------

// Une phrase par salle, selon le nombre de bandes retrouvées (0 → 3). Chaque phrase n'est dite qu'une fois.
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

// Dit au bout de chaque espace liminal
export const WORLD_LINES = {
  collines: { end: 'ASSIEDS-TOI' },
  arret: { end: 'LE DERNIER BUS EST PASSÉ' },
  train: { end: 'ELLE NE SE RETOURNE PAS' },
};

// Le même jour, trois heures
export const WORLD_TITLES = {
  train: 'DIM. 14/06/92 — 06:12',
  collines: 'DIM. 14/06/92 — 14:06',
  arret: 'DIM. 14/06/92 — 23:51',
};

// Au retour d'un espace liminal
export const FOUND_LINES = ['UNE BANDE', 'ENCORE UNE', 'LA DERNIÈRE'];

export function lineFor(prefix, found) {
  const arr = ROOM_LINES[prefix];
  return arr[Math.min(found, arr.length - 1)];
}

// Écrans qui ne mènent nulle part : des morceaux du « noir », toujours de sa vie, toujours faux.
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

// Fin, quand les trois bandes sont retrouvées : les secondes effacées.
// [texte, classe] — classe : 'clock' (horodatage), 'voice' (paroles de la mère), 'you' (la voix de la régie)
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
