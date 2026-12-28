/* QuizE 3D-Abenteuer – Liste der Ereignisse (ohne three.js, auch für Lehrkraft und Fernbedienung).
   Die Ids stehen genauso im Server (WORLD_EVENTS). */
import { BIOMES } from './biomes.js';

/** Liste für die Lehrkraft (Knöpfe) und die Handys (Hinweis). biome = nur in dieser Landschaft. */
export const EVENTS = [
  { id: 'quake', controlIcon: 'activity', icon: '💥', name: 'Erdbeben', hint: 'Alles wackelt – ihr lauft nur halb so schnell!' },
  { id: 'storm', controlIcon: 'wind', icon: '💨', name: 'Sturm', hint: 'Der Wind schiebt euch – dagegen steuern!' },
  { id: 'fog', controlIcon: 'cloud-fog', icon: '🌫️', name: 'Nebel', hint: 'Lauft nah heran, um etwas zu erkennen.' },
  { id: 'night', controlIcon: 'cloud-lightning', icon: '⛈️', name: 'Gewitter-Nacht', hint: 'Dunkel! Eure Laternen leuchten den Weg.' },
  { id: 'ice', controlIcon: 'cuboid', icon: '🧊', name: 'Glatteis', biome: 'frost', hint: 'Spiegelglatt – ihr rutscht und könnt hinfallen!' },
  { id: 'avalanche', controlIcon: 'snowflake', icon: '❄️', name: 'Lawine', biome: 'frost', hint: 'Schneebälle rollen heran – ausweichen, sonst friert ihr ein!' },
  { id: 'lava', controlIcon: 'flame', icon: '🔥', name: 'Lava', biome: 'glut', hint: 'Nicht in die glühenden Lavaflecken treten!' },
  { id: 'ashfall', controlIcon: 'cloud-rain', icon: '☄️', name: 'Ascheregen', biome: 'glut', hint: 'Rote Kreise zeigen, wo Glutbrocken einschlagen.' },
  { id: 'flood', controlIcon: 'waves', icon: '🌊', name: 'Flut', biome: 'kueste', hint: 'Das Wasser steigt – ihr watet langsamer.' },
  { id: 'crabs', controlIcon: 'shell', icon: '🦀', name: 'Krabben', biome: 'kueste', hint: 'Krabben zwicken, wenn ihr zu nah kommt!' },
  { id: 'sandstorm', controlIcon: 'tornado', icon: '🏜️', name: 'Sandsturm', biome: 'wueste', hint: 'Kaum Sicht, der Sand schiebt euch.' },
  { id: 'quicksand', controlIcon: 'tornado', icon: '🌀', name: 'Treibsand', biome: 'wueste', hint: 'Die Sandstrudel ziehen euch hinein!' },
  { id: 'shrooms', controlIcon: 'sprout', icon: '🍄', name: 'Glühpilze', biome: 'moor', hint: 'Wer einen Pilz berührt, wird kräftig durchgeschüttelt.' },
  { id: 'frogs', controlIcon: 'footprints', icon: '🐸', name: 'Froschregen', biome: 'moor', hint: 'Es regnet Frösche! Quak!' },
  { id: 'boars', controlIcon: 'paw-print', icon: '🐗', name: 'Wildschweine', biome: 'wald', hint: 'Eine Herde rennt durch – aus dem Weg!' },
  { id: 'bees', controlIcon: 'bug', icon: '🐝', name: 'Bienenschwarm', biome: 'wald', hint: 'Lauft dem Schwarm davon!' },
  { id: 'leafwhirl', controlIcon: 'leaf', icon: '🍂', name: 'Laubwirbel', biome: 'herbst', hint: 'Windhosen wirbeln euch herum!' },
  { id: 'chestnuts', controlIcon: 'nut', icon: '🌰', name: 'Kastanienregen', biome: 'herbst', hint: 'Achtung, Schatten am Boden – da fällt gleich was!' },
  { id: 'crystals', controlIcon: 'gem', icon: '💎', name: 'Kristallwachstum', biome: 'kristall', hint: 'Wo es leuchtet, schießt gleich ein Kristall hoch!' },
  { id: 'float', controlIcon: 'orbit', icon: '🪐', name: 'Schwerelos', biome: 'kristall', hint: 'Ihr schwebt und gleitet durch die Grotte.' },
];
export const EVENT_BY_ID = Object.fromEntries(EVENTS.map((e) => [e.id, e]));
/** Ereignisse, die in einer Landschaft möglich sind (null = Lobby/Ziel: nur die allgemeinen) */
export const eventsFor = (biomeId) => EVENTS.filter((e) => !e.biome || e.biome === biomeId);

/** Namen der Landschaften (für „nur im Frostgipfel“) */
export const BIOME_NAMES = Object.fromEntries(BIOMES.map((b) => [b.id, b.name]));
/** Landschaft der Frage mit diesem Index – wie im 3D-Raum; Lobby (−1) = keine */
export const biomeIdAt = (i) => (i < 0 ? null : BIOMES[((i % BIOMES.length) + BIOMES.length) % BIOMES.length].id);
