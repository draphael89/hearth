// What the land itself is like in each chapter. Read by the land shader as uniform arrays.
// Colours are sRGB hex; converted to linear once.
import { hex, toLinear } from '../core/math.js';
const c = (h) => toLinear(hex(h));
export const LAND = [
  //  grass          soil           rock          ridge rough floor  forest farm  sand  snowline  wet
  { id: 'fire',     grass: c(0xa8914c), dry: c(0xc2a45c), soil: c(0x8a5a36), rock: c(0x7a5c48), ridge: 80,  floor: 10, forest: 0.18, farm: 0.0,  sand: 0.05, snow: 250 },
  { id: 'walk',     grass: c(0x7f8a62), dry: c(0xb6b79a), soil: c(0x6d6a5e), rock: c(0x6a7078), ridge: 205, floor: 12, forest: 0.22, farm: 0.0,  sand: 0.0,  snow: 34  },
  { id: 'seed',     grass: c(0x76923f), dry: c(0xb3a455), soil: c(0x8c6a45), rock: c(0x8a7c6a), ridge: 130, floor: 12, forest: 0.34, farm: 0.42, sand: 0.05, snow: 190 },
  { id: 'rivers',   grass: c(0x7e9a3c), dry: c(0xd3b178), soil: c(0xc59a63), rock: c(0xb08558), ridge: 105, floor: 8,  forest: 0.07, farm: 0.55, sand: 0.9,  snow: 400 },
  { id: 'marble',   grass: c(0x7d8f46), dry: c(0xc0a766), soil: c(0xb58d5e), rock: c(0xb0a08c), ridge: 150, floor: 14, forest: 0.24, farm: 0.5,  sand: 0.22, snow: 260 },
  { id: 'faith',    grass: c(0x55803a), dry: c(0x9f9a52), soil: c(0x8f6640), rock: c(0x7d776c), ridge: 215, floor: 12, forest: 0.48, farm: 0.5,  sand: 0.1,  snow: 150 },
  { id: 'oceans',   grass: c(0x5d8a3c), dry: c(0xa29a50), soil: c(0x8a6544), rock: c(0x807768), ridge: 150, floor: 10, forest: 0.4,  farm: 0.6,  sand: 0.05, snow: 170 },
  { id: 'engine',   grass: c(0x66793f), dry: c(0x8c8450), soil: c(0x5f4c3e), rock: c(0x645c55), ridge: 110, floor: 8,  forest: 0.2,  farm: 0.5,  sand: 0.0,  snow: 190 },
  { id: 'storm',    grass: c(0x5c6b3c), dry: c(0x7d7650), soil: c(0x5a4a3c), rock: c(0x5f5a55), ridge: 80,  floor: 6,  forest: 0.1,  farm: 0.15, sand: 0.0,  snow: 300 },
  { id: 'electric', grass: c(0x5a7e3e), dry: c(0x8f9058), soil: c(0x77695a), rock: c(0x77726b), ridge: 85,  floor: 5,  forest: 0.22, farm: 0.2,  sand: 0.0,  snow: 300 },
  { id: 'unbuilt',  grass: c(0x7d9a5c), dry: c(0xb8b483), soil: c(0x9a7f66), rock: c(0x8d8780), ridge: 45,  floor: 6,  forest: 0.12, farm: 0.0,  sand: 0.0,  snow: 300 },
];
