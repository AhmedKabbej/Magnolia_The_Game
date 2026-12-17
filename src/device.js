// Téléphone / tablette : écran tactile sans souris. Sert à alléger le rendu et à adapter les entrées et les textes.
export const isTouch = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches && !matchMedia('(any-pointer: fine)').matches;
