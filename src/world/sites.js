// Every real place on the disc. u = where along the river of time (also when it rises), d = metres from the
// river (negative: toward the centre), r = radius of its level ground, lift = height above the river,
// blend = width of the slope around it (small = cliff), g/gr = ground type and how far it spreads.
// `year` is when it was made or when the scene is set; negative is BCE.
import { place, riverLevel, riverWidth, downstream } from './time.js';
import { GROUND } from './terrain.js';

const S = (id, name, where, year, u, d, r, text, o = {}) => ({ id, name, where, year, u, d, r, text, lift: 4, blend: 22, g: 'none', gr: r * 1.25, face: 'river', ...o });
export const SITES = [
  // ---- The First Fire
  S('firstfire', 'The First Hearth', 'East Africa', -300000, 0.0135, -34, 15, 'Somebody like you sat down beside a fire, and did not sit alone.', { lift: 5, blend: 26, g: 'savanna', gr: 60 }),
  // ---- The Long Walk
  S('raft', 'The Crossing', 'Sunda to Sahul', -50000, 0.098, 0, 0, 'They could not see the far shore. They went anyway.', { when: 'about 50,000 years ago' }),
  S('chauvet', 'The Painted Cave', 'Ardèche, France', -34000, 0.135, -118, 20, 'Lions, horses, and the outline of a hand, held against the rock and breathed around with red.', { lift: 16, blend: 14, when: 'about 36,000 years ago' }),
  S('mammothhouse', 'Houses of Bone', 'Mezhyrich, Ukraine', -13000, 0.176, 62, 34, 'In a land with no trees they built with mammoths. One house holds the jaws of ninety-five.', { when: 'about 15,000 years ago', g: 'snow', gr: 60 }),
  // ---- The Seed
  S('gobekli', 'Göbekli Tepe', 'Anatolia, Türkiye', -9500, 0.219, -74, 34, 'Raised by hunters, before farms, before pottery, before the wheel. The temple came first.', { lift: 15, blend: 40, g: 'dirt' }),
  S('jericho', 'The Tower of Jericho', 'Jordan Valley', -8000, 0.240, 60, 34, 'The first tower. Twenty-two steps inside it, worn by people with no word for stairs.', { g: 'dirt' }),
  S('catalhoyuk', 'Çatalhöyük', 'Anatolia, Türkiye', -7100, 0.261, -66, 44, 'A town with no streets. You came home through the roof, and slept above your grandparents.', { lift: 9, blend: 30, g: 'dirt' }),
  S('piledwellings', 'The Lake Villages', 'Lake Zürich, Switzerland', -4000, 0.279, 14, 10, 'Houses on stilts, and bread, and apples cut in half to dry.', { lift: 2.2 }),
  S('carnac', 'The Stones of Carnac', 'Brittany, France', -4000, 0.297, 86, 64, 'More than three thousand stones, stood up in rows. Nobody alive knows why.', { g: 'lawn' }),
  S('newgrange', 'Newgrange', 'Boyne Valley, Ireland', -3200, 0.316, -84, 46, 'For seventeen minutes on the shortest day of the year, the sun walks in.', { lift: 10, blend: 40, g: 'lawn' }),
  // ---- The River Cities
  S('stonehenge', 'Stonehenge', 'Wiltshire, England', -2500, 0.336, 92, 46, 'The small stones came from Wales, two hundred and forty kilometres away. They were dragged.', { g: 'lawn', gr: 80 }),
  S('mohenjo', 'Mohenjo-daro', 'Indus Valley, Pakistan', -2500, 0.353, -82, 62, 'Straight streets, covered drains, a public bath. No palace has ever been found.', { g: 'dirt', lift: 6 }),
  S('ur', 'The Ziggurat of Ur', 'Sumer, Iraq', -2100, 0.369, 78, 56, 'The people here invented writing. Mostly, at first, to count sheep and beer.', { g: 'dirt', lift: 5 }),
  S('giza', 'The Pyramids of Giza', 'Egypt', -2560, 0.392, 176, 138, 'Two million stones, set by paid crews who signed their work: the Friends of Khufu.', { g: 'sand', gr: 190, lift: 9, blend: 60 }),
  S('knossos', 'Knossos', 'Crete, Greece', -1700, 0.403, -84, 50, 'Painted dolphins, red columns, and a dance where you leapt over a bull.', { lift: 12, blend: 34, g: 'paving' }),
  S('karnak', 'Karnak', 'Thebes, Egypt', -1250, 0.421, 84, 74, 'A hundred and thirty-four columns like a reed-bed made of stone. It took thirty pharaohs.', { g: 'sand', gr: 100, lift: 5 }),
  S('abusimbel', 'Abu Simbel', 'Nubia, Egypt', -1264, 0.437, 176, 40, 'Twice a year the sunrise reaches the gods at the back of the mountain. The god of darkness stays dark.', { g: 'sand', lift: 6, blend: 14 }),
  S('olmec', 'The Olmec Heads', 'Veracruz, Mexico', -1000, 0.450, -92, 40, 'Portraits, twenty tonnes each, of people whose names are gone. The faces are not.', { g: 'jungle', gr: 80, lift: 5 }),
  // ---- The Question
  S('babylon', 'Babylon', 'Mesopotamia, Iraq', -575, 0.4685, 88, 66, 'A blue gate with lions, in a city the colour of dust.', { g: 'paving', lift: 5 }),
  S('persepolis', 'Persepolis', 'Fars, Iran', -515, 0.4815, -118, 66, 'Every nation of the empire is carved on these stairs, walking up, bringing a gift.', { lift: 16, blend: 10, g: 'paving' }),
  S('acropolis', 'The Parthenon', 'Athens, Greece', -438, 0.4965, 104, 58, 'There is not one straight line in it. They bent every stone so that it would look true.', { lift: 44, blend: 13, g: 'paving', gr: 62 }),
  S('sanchi', 'The Great Stupa', 'Sanchi, India', -250, 0.5105, -92, 42, 'An emperor who had killed a hundred thousand people put down his sword, and built this.', { lift: 14, blend: 40, g: 'lawn' }),
  S('alexandria', 'The Lighthouse', 'Alexandria, Egypt', -280, 0.5245, 246, 30, 'A fire a hundred metres up, so that strangers could find their way in.', { lift: 5, blend: 16, g: 'paving' }),
  S('terracotta', 'The Terracotta Army', "Xi'an, China", -210, 0.5265, -96, 58, 'Eight thousand soldiers of clay, and no two of them have the same face.', { g: 'dirt', lift: 5 }),
  S('greatwall', 'The Great Wall', 'China', -221, 0.5405, -230, 0, 'It was built to keep people out. Mostly it carried them.', { ridge: true }),
  S('pontdugard', 'The Aqueduct', 'Nîmes, Gaul', 50, 0.5505, 0, 0, 'Fifty kilometres of water, falling only seventeen metres. Children drank from it and never knew.', { bridge: true }),
  S('petra', 'Petra', 'Jordan', 25, 0.5565, -196, 34, 'They cut it from the top down. You cannot put a mountain back.', { lift: 10, blend: 12, g: 'sand' }),
  S('colosseum', 'The Colosseum', 'Rome, Italy', 80, 0.5655, 102, 88, 'Fifty thousand people could leave in fifteen minutes. Not everyone got to leave.', { g: 'paving', lift: 5 }),
  S('teotihuacan', 'Teotihuacan', 'Valley of Mexico', 200, 0.5830, -112, 92, 'A hundred thousand people lived here. We do not know what they called it.', { g: 'dirt', lift: 6 }),
  // ---- The Roads of Faith
  S('hagiasophia', 'Hagia Sophia', 'Constantinople', 537, 0.6015, 96, 62, 'They set the dome on forty windows, so that it would seem to hang from heaven on a chain.', { g: 'paving', lift: 12, blend: 34 }),
  S('horyuji', 'Hōryū-ji', 'Nara, Japan', 607, 0.6135, -92, 52, 'The oldest wooden buildings on Earth. The centre post was felled in 594.', { g: 'blossom', gr: 90, lift: 8 }),
  S('domeofrock', 'The Dome of the Rock', 'Jerusalem', 691, 0.6225, 92, 54, 'Three faiths, one hill, and the same evening light on all of them.', { g: 'paving', lift: 22, blend: 16 }),
  S('tikal', 'Tikal', 'Petén, Guatemala', 732, 0.6335, -108, 64, 'Above the trees they kept a calendar that could count to the end of the universe, and past it.', { g: 'jungle', gr: 130, lift: 7 }),
  S('borobudur', 'Borobudur', 'Java, Indonesia', 825, 0.6440, 104, 66, 'You climb it walking in circles. At the top there is nothing, which is the point.', { g: 'jungle', gr: 110, lift: 14, blend: 40 }),
  S('samarra', 'The Spiral of Samarra', 'Iraq', 851, 0.6515, -96, 62, 'A road that goes round and round until it is a prayer.', { g: 'sand', lift: 5 }),
  S('viking', 'The Longships', 'Norway to Newfoundland', 1000, 0.6600, 232, 36, 'They pointed a boat at the place where the sun goes down.', { lift: 3.0, blend: 22, g: 'lawn' }),
  S('terraces', 'The Rice Terraces', 'Ifugao, Philippines', 1100, 0.6690, 110, 10, 'A staircase for water, cut by hand, kept by every generation since.', { lift: 18, blend: 90, g: 'terrace', gr: 88 }),
  S('zimbabwe', 'Great Zimbabwe', 'Zimbabwe', 1200, 0.6675, -96, 56, 'A million blocks of granite and no mortar. The walls curve because they wanted them to.', { g: 'savanna', gr: 90, lift: 9 }),
  S('angkor', 'Angkor Wat', 'Cambodia', 1150, 0.6845, 112, 92, 'The largest place of worship ever built. Stand at the gate at dawn and the sun comes up on its crown.', { g: 'jungle', gr: 140, lift: 5 }),
  S('chartres', 'The Cathedral', 'Chartres, France', 1220, 0.6880, -104, 54, 'They built it for hands that were not born yet. Nobody wrote down the masons’ names.', { g: 'cobble', lift: 12, blend: 30 }),
  S('lalibela', 'Lalibela', 'Ethiopia', 1200, 0.6995, -98, 40, 'A church not built but uncovered: one piece of mountain, carved downward, with a congregation inside.', { lift: 8, g: 'dirt' }),
  S('carcassonne', 'The Walled Town', 'Languedoc', 1250, 0.7070, 108, 76, 'Two walls, fifty-two towers, and inside them somebody is always baking bread.', { lift: 26, blend: 44, g: 'cobble' }),
  S('djenne', 'The Mosque of Djenné', 'Mali', 1280, 0.7135, -98, 56, 'Made of earth. Every spring the whole town climbs it to put back what the rain took.', { g: 'sand', gr: 90, lift: 5 }),
  // ---- The Edges Meet
  S('machupicchu', 'Machu Picchu', 'Peru', 1450, 0.7315, -206, 50, 'The stones fit so closely that a blade will not go between them. Nor, for four centuries, did a map.', { lift: 98, blend: 46, g: 'lawn' }),
  S('forbiddencity', 'The Forbidden City', 'Beijing, China', 1420, 0.7430, 116, 100, 'Nine thousand rooms, and one person at the centre who could hardly ever leave.', { g: 'paving', lift: 5 }),
  S('tenochtitlan', 'Tenochtitlan', 'Lake Texcoco, Mexico', 1500, 0.7570, -108, 78, 'A white city standing on a lake. The soldiers who came to take it asked if they were dreaming.', { g: 'paving', lift: 3.4 }),
  S('harbour', 'The Harbour', 'Lisbon, Calicut, Nanjing', 1492, 0.7745, 208, 46, 'The edges of the maps met here. Not everyone had asked to be found.', { lift: 3.4, blend: 12, g: 'cobble' }),
  S('florence', "Brunelleschi's Dome", 'Florence, Italy', 1436, 0.7715, -100, 66, 'Four million bricks, no scaffold to hold them, and a man who said: let me show you with an egg.', { g: 'cobble', lift: 5 }),
  S('moai', 'The Moai', 'Rapa Nui', 1400, 0.7905, 236, 34, 'They stand with their backs to the sea, watching over the living.', { lift: 14, blend: 16, g: 'lawn' }),
  S('stbasil', "St Basil's", 'Moscow, Russia', 1561, 0.7870, -98, 46, 'Nine small churches leaning together in the cold, dressed as a bonfire.', { g: 'cobble', lift: 6 }),
  S('himeji', 'Himeji, the White Heron', 'Japan', 1609, 0.8005, 100, 58, 'It was built for war, with a thousand places to shoot from. No one ever attacked it.', { lift: 26, blend: 28, g: 'blossom', gr: 100 }),
  S('globe', 'The Globe', 'London, England', 1599, 0.8010, -78, 32, 'A penny to stand in the rain and find out that other people felt it too.', { g: 'cobble', lift: 4 }),
  S('taj', 'The Taj Mahal', 'Agra, India', 1648, 0.8135, -112, 84, 'She died having their fourteenth child. He asked for something as quiet as that.', { g: 'lawn', lift: 6 }),
  S('goree', 'The Door of No Return', 'Gorée, Senegal', 1776, 0.8165, 226, 28, 'Twelve and a half million people were forced onto the ships. Almost two million died before land. They had names.', { lift: 6, blend: 9, g: 'dirt' }),
  // ---- The Engine
  S('windmills', 'The Windmills', 'Kinderdijk, Netherlands', 1740, 0.8235, 66, 52, 'A country below the sea, kept dry by the wind that was trying to drown it.', { g: 'lawn', lift: 2.4, near: 3 }),
  S('ironbridge', 'The Iron Bridge', 'Shropshire, England', 1779, 0.8325, 0, 0, 'The first one. They did not know how to join iron, so they used carpentry.', { bridge: true }),
  S('mills', 'The Mills', 'Manchester, England', 1820, 0.8380, -100, 84, 'They taught fire to work. Children worked beside it, fourteen hours a day.', { g: 'cobble', lift: 4 }),
  S('crystalpalace', 'The Crystal Palace', 'London, England', 1851, 0.8440, 104, 78, 'Three hundred thousand panes of glass, put up in nine months, so everyone could see everything.', { g: 'lawn', lift: 5 }),
  S('westminster', 'The Clock', 'London, England', 1859, 0.8535, -72, 52, 'For the first time, everyone agreed what time it was.', { g: 'paving', lift: 3.6, near: 3 }),
  S('neuschwanstein', 'The Last Castle', 'Bavaria', 1886, 0.8575, -216, 34, 'He built it for a world that had already ended, because he missed it.', { lift: 74, blend: 40, g: 'lawn' }),
  S('brooklynbridge', 'The Bridge', 'New York', 1883, 0.8655, 0, 0, 'When the builder fell ill, Emily Roebling finished it. She was the first to cross, carrying a rooster for luck.', { bridge: true }),
  S('liberty', 'Liberty', 'New York Harbour', 1886, 0.8680, 262, 28, 'The first thing twelve million people saw of the rest of their lives.', { lift: 5, blend: 12, g: 'paving' }),
  S('eiffel', 'The Tower', 'Paris, France', 1889, 0.8745, 96, 74, 'It was supposed to come down after twenty years. Someone put a radio on it.', { g: 'lawn', lift: 4 }),
  S('sagrada', 'Sagrada Família', 'Barcelona, Spain', 1882, 0.8770, -100, 52, 'The people who began it knew they would never see it finished. They began it.', { g: 'paving', lift: 6 }),
  S('flyer', 'Twelve Seconds', 'Kitty Hawk', 1903, 0.8800, 208, 22, 'Thirty-six metres. Sixty-six years later, the Moon.', { g: 'sand', lift: 6, blend: 30, gr: 60 }),
  // ---- The Storm
  S('trenches', 'No Man’s Land', 'The Western Front', 1916, 0.8880, -88, 80, 'They said it would be over by Christmas.', { g: 'mud', gr: 104, lift: 4 }),
  S('poppies', 'The Rows', 'Flanders', 1918, 0.8950, 98, 84, 'Each one was the whole world to someone.', { g: 'poppies', gr: 130, lift: 5, blend: 40 }),
  S('stelae', 'The Field of Stelae', 'Berlin, Germany', 1945, 0.9030, -92, 52, 'Six million people. The stones have no names on them. You walk in, and the ground goes down, and it is quiet.', { g: 'concrete', lift: 4 }),
  S('dome', 'The Dome That Stayed', 'Hiroshima, Japan', 1945, 0.9085, 58, 40, 'They taught fire to kill. Every August the city sets lanterns on the river, one for each name.', { g: 'lawn', lift: 3, near: 3 }),
  // ---- The Electric Night
  S('goldengate', 'The Golden Gate', 'San Francisco', 1937, 0.9185, 0, 0, 'Someone chose the colour so that it would be beautiful in fog.', { bridge: true }),
  S('saturn', 'Apollo', 'Cape Canaveral', 1969, 0.9235, 196, 52, 'They carried the fire to the Moon. They left a plaque: we came in peace for all mankind.', { g: 'concrete', lift: 5, blend: 16 }),
  S('berlin', 'The Wall Comes Down', 'Berlin, Germany', 1989, 0.9290, -84, 56, 'They brought hammers, and then strangers, and then music.', { g: 'paving', lift: 4 }),
  S('downtown', 'The City', 'Everywhere', 2000, 0.9440, 92, 122, 'Half of everyone alive lives in a place like this. From above you can see that it is made of windows.', { g: 'concrete', gr: 150, lift: 4, blend: 34 }),
  S('opera', 'The Opera House', 'Sydney, Australia', 1973, 0.9325, 262, 34, 'Ten years late, fourteen times over budget, and nobody has ever once regretted it.', { lift: 5, blend: 9, g: 'paving' }),
  S('megacity', 'The Megacity', 'Asia', 2010, 0.9545, -96, 104, 'Higher, because there were so many of us, and because we could.', { g: 'concrete', gr: 130, lift: 4, blend: 34 }),
  S('favela', 'The Hill', 'Rio de Janeiro, Brazil', 1990, 0.9390, -176, 44, 'Nobody drew a plan. Somebody’s uncle built a room, and then a room on top of that.', { lift: 40, blend: 60, g: 'dirt' }),
  S('dishes', 'The Listeners', 'New Mexico', 1980, 0.9640, 110, 64, 'Twenty-seven ears, turned up to the dark, in case.', { g: 'dirt', lift: 5 }),
  S('yourhouse', 'A House', 'Here', 2026, 0.9715, -56, 22, 'One window is still lit. Somebody is awake.', { g: 'lawn', gr: 40, lift: 5 }),
  // ---- The Unbuilt
  S('lastfire', 'The Newest Hearth', 'Not yet', 2100, 0.9930, -44, 17, 'Somebody like you is keeping a fire. It is the same fire.', { g: 'lawn', gr: 34, lift: 6, blend: 30, span: 0.004 }),
];
// Keep every level ground clear of the river bank, however the river happens to bend there.
const bank = (x, z, u0) => { let e = 1e9; for (let u = u0 - 0.03; u < u0 + 0.03; u += 0.0006) { const [a, b] = place(u, 0); e = Math.min(e, Math.hypot(a - x, b - z) - riverWidth(u)); } return e; };
for (const s of SITES) { if (s.r > 0 && !s.bridge && s.id !== 'piledwellings') for (let i = 0; i < 80; i++) { const [a, b] = place(s.u, s.d); if (bank(a, b, s.u) - s.r > (s.near ?? 13)) break; s.d += Math.sign(s.d) * 1.5; }
  const [x, z] = place(s.u, s.d); s.x = x; s.z = z; s.h = riverLevel(s.u) + s.lift; const f = downstream(s.u); s.tx = f[0]; s.tz = f[1]; // yaw so that local +z (a builder's front) faces the river, local +x runs along it
  const inx = s.d > 0 ? -Math.cos(Math.atan2(z, x)) : Math.cos(Math.atan2(z, x)), inz = s.d > 0 ? -Math.sin(Math.atan2(z, x)) : Math.sin(Math.atan2(z, x)); s.yaw = s.bridge ? Math.atan2(-f[1], f[0]) + Math.PI / 2 : Math.atan2(inx, inz); if (s.face !== 'river') s.yaw += s.face; }
export const SITE = Object.fromEntries(SITES.map((s) => [s.id, s]));
export const PADS = SITES.filter((s) => s.r > 0).map((s) => ({ id: s.id, x: s.x, z: s.z, r: s.r, h: s.h, blend: s.blend, ground: GROUND[s.g] ?? 0, groundR: s.g === 'none' ? 0 : s.gr, birth: s.u }));
