export const builders = {
  stonehenge(k) {
    const R = 15.5, n = 30; k.mat('rubble', 0x9a968c, { age: 0.8 }); k.mat('rock', 0x9c978c, { age: 0.7 });
    k.ring(n, R, (k, i) => { k.box(2.1, 4.1, 1.1, { taper: 0.9, ry: k.r.range(-0.05, 0.05) }); });
    k.ring(n, R, (k) => { k.box(3.3, 0.8, 1.0, { y: 4.1 }); }, Math.PI / n);
    for (let i = 0; i < 5; i++) k.push().turn(-1.1 + i * 0.55 + Math.PI).move(0, 0, 8).at(0, 0, 0, () => { const h = 5.4 + (2 - Math.abs(i - 2)) * 0.8; k.box(2.1, h, 1.2, { x: -1.7, taper: 0.88 }); k.box(2.1, h, 1.2, { x: 1.7, taper: 0.88 }); k.box(4.9, 1.1, 1.3, { y: h }); }).pop();
  },
};
export const houses = [];
