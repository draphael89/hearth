// The two typefaces, carried inside the page so that the words look the same everywhere (SIL Open Font License).
import eb from '../assets/eb-garamond-latin-500-normal.woff2';
import ebi from '../assets/eb-garamond-latin-400-italic.woff2';
import co from '../assets/cormorant-garamond-latin-500-normal.woff2';
export async function loadFonts() { const F = [['EB Garamond', eb, { weight: '500' }], ['EB Garamond', ebi, { weight: '400', style: 'italic' }], ['Cormorant Garamond', co, { weight: '500' }]]; await Promise.all(F.map(async ([n, u, o]) => { try { const bytes = Uint8Array.from(atob(u.split(',')[1]), (c) => c.charCodeAt(0)); const f = new FontFace(n, bytes, o); await f.load(); document.fonts.add(f); } catch (e) { console.warn('font', n, e); } })); }
