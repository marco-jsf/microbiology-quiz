// Garden art: the hand-authored pixel sprites (the 3D garden paints them),
// the icons of the shop and the garden cards, and the palette swap of rare
// colour variants. Pure drawing helpers — no DOM access at module level
// (canvases are created lazily), so Node tooling can import SPRITE_DATA.
//
// Sprites are authored at 1× as a palette (one char → '#rrggbb' or
// '#rrggbbaa') plus rows of chars ('.' = transparent), rendered once into a
// cached offscreen canvas and drawn scaled by an integer factor with image
// smoothing off. Style follows the painted background: muted, slightly
// desaturated colours, light from the top-left, soft darker edges on the
// shadow side (never pure black). `ground` = how many of the bottom rows sit
// BELOW the ground line (contact shadows, the front half of the pond).
// Trees and bushes are painted procedurally (plants.js); only their icons are here.

import { isPlant } from './data.js';
import { plantArt, iconLook } from './plants.js';

// ---- Sprite data ----------------------------------------------------------
// name → { pal: {char: colour}, ground: rows below the ground line, frames: [rows[]] }.
// Every row of a sprite has the same length; one char = one pixel.
// Sprites: flowers mushrooms stones birdbath(3 frames) lantern feeder lightpole
// pond(4 frames) nest nestFront egg_<tier>(crack 0..3) butterfly_<colour>
// (open / wings up) petal(3 rotations) marker feather(2).
// <sprites>
export const SPRITE_DATA = {
  flowers: {
    pal: { o: '#2b4430', d: '#45633a', g: '#5f8344', G: '#83a458', P: '#f4cbd5', p: '#de98ae', q: '#b06c88', W: '#f8f6e8', w: '#e1e2d0', v: '#b4b9a6', Y: '#f6e39c', y: '#e0c05c', u: '#b38f3b', c: '#d9a441', b: '#b2c4e4', B: '#7d93c3', z: '#14241a59' },
    ground: 1,
    frames: [
      [
        '.......PPp................',
        '......Ppcpq...............',
        '.......pqq.......PPp......',
        '.WWw....g.......Ppcpq.....',
        'Wwcwv...g...Y..y.pqq......',
        '.wvv.G..g...YYyu..g...WWw.',
        '..g...g.g.G..yu.G.g..Wwcwv',
        '..g.....dgb..g...gg.G.wvv.',
        'b.g.G...db.B.g.b..dg...g..',
        '.GdgG.g.d..Ggg.GBgd.GG.g.b',
        'GgdgGgdgdg.ggddgGgdGgdgdg.',
        'dodgodgogdodgodgogdodgogd.',
        '.zzzzzzzzzzzzzzzzzzzzzzzz.',
      ],
    ],
  },
  mushrooms: {
    pal: { R: '#da7f69', r: '#b8524a', k: '#8b3a37', K: '#5c2a2b', w: '#f2ebda', U: '#d9cdb2', u: '#ab9d82', S: '#f0e8d5', s: '#cfc2a6', t: '#9f9278', g: '#5f8344', G: '#83a458', z: '#14241a59' },
    ground: 1,
    frames: [
      [
        '...RRrr.........',
        '.RRwRrrrk.......',
        'RRrrrrwrk.......',
        'Rwrrrrrkk..RRr..',
        '.kkkkkkK..Rwrrk.',
        '...UUu....kkkkK.',
        '...SSs.....UUu..',
        '...SSstRrk.Sst.g',
        'gGSSSsttsgGSstgG',
        'zzzzzzzzzzzzzzzz',
      ],
    ],
  },
  stones: {
    pal: { H: '#c2c6b5', L: '#a3a898', m: '#858b7d', d: '#676d62', D: '#4c5249', o: '#363d36', M: '#93ad57', n: '#6f8a45', N: '#556e3a', z: '#14241a59' },
    ground: 1,
    frames: [
      [
        '....MMMMnn............',
        '..MMMMnnLLmm..........',
        '.MMnHHLLLLmmd.........',
        'nnHHLLLLLmmmdd........',
        'NHLLLLLLmmmmddoMMnn...',
        'LLLLLLLmmmmddMMnHLLm..',
        'LLLLLmmmmmddnHHLLLmmd.',
        'mLLmmmmmmdddHLLLLmmddo',
        'mmmmmmmdddddmLmmmmdddo',
        'ddddddddddDDddddddDDoo',
        'zzzzzzzzzzzzzzzzzzzzzz',
      ],
    ],
  },
  birdbath: {
    pal: { H: '#c9cdbd', L: '#abb09f', l: '#8f9585', m: '#757b6d', d: '#5b6157', D: '#434941', w: '#86aebd', W: '#a9c9d3', v: '#6a93a3', x: '#e4f0ee', M: '#8ca351', n: '#6f8a45', z: '#14241a59' },
    ground: 1,
    frames: [
      [
        '...HHHHHHHHHHHHHHHL...',
        '..HLWxxWWWWWWWWWWWlm..',
        '.HLvwwwwwwwwxwwwwwvmd.',
        'HLLLLLLLLLLLLLLLLLlmmd',
        'LlllllllllllllllllmmdD',
        '.llllllllllllllmmmmdD.',
        '..dmmmmmmmmmmmmmmmdD..',
        '.....DddmmmmmmddD.....',
        '........HLlmdD........',
        '........LLlmdD........',
        '........LLlmdD........',
        '........LLlmdD........',
        '........LLlmdD........',
        '.......MLLlmdD........',
        '.......LLLlmmdD.......',
        '......HLLllmmdD.......',
        '.....MLLlllmmmdD......',
        '....nddddddddddDD.....',
        '...zzzzzzzzzzzzzzzz...',
      ],
      [
        '...HHHHHHHHHHHHHHHL...',
        '..HLWWWWxxWWWWWWWWlm..',
        '.HLvwwwwwwwwwwwxwwvmd.',
        'HLLLLLLLLLLLLLLLLLlmmd',
        'LlllllllllllllllllmmdD',
        '.llllllllllllllmmmmdD.',
        '..dmmmmmmmmmmmmmmmdD..',
        '.....DddmmmmmmddD.....',
        '........HLlmdD........',
        '........LLlmdD........',
        '........LLlmdD........',
        '........LLlmdD........',
        '........LLlmdD........',
        '.......MLLlmdD........',
        '.......LLLlmmdD.......',
        '......HLLllmmdD.......',
        '.....MLLlllmmmdD......',
        '....nddddddddddDD.....',
        '...zzzzzzzzzzzzzzzz...',
      ],
      [
        '...HHHHHHHHHHHHHHHL...',
        '..HLWWWWWWWxxWWWWWlm..',
        '.HLvwwwxwwwwwwwwwwvmd.',
        'HLLLLLLLLLLLLLLLLLlmmd',
        'LlllllllllllllllllmmdD',
        '.llllllllllllllmmmmdD.',
        '..dmmmmmmmmmmmmmmmdD..',
        '.....DddmmmmmmddD.....',
        '........HLlmdD........',
        '........LLlmdD........',
        '........LLlmdD........',
        '........LLlmdD........',
        '........LLlmdD........',
        '.......MLLlmdD........',
        '.......LLLlmmdD.......',
        '......HLLllmmdD.......',
        '.....MLLlllmmmdD......',
        '....nddddddddddDD.....',
        '...zzzzzzzzzzzzzzzz...',
      ],
    ],
  },
  lantern: {
    pal: { h: '#77817a', m: '#4f5852', d: '#353c37', o: '#232925', W: '#fff6cf', Y: '#ffdf8a', y: '#f0b558', r: '#c9853e', z: '#14241a59' },
    ground: 1,
    frames: [
      [
        '....h....',
        '...hmd...',
        '..hmmmd..',
        '.hmmmmdd.',
        'ommmmmddo',
        '.oWYdYyo.',
        '.oWYdYyo.',
        '.oYYdyyo.',
        '.oYydyro.',
        '.ommmmdo.',
        '..ommdo..',
        '...hmd...',
        '...hmd...',
        '...hmd...',
        '...hmd...',
        '...hmd...',
        '...hmd...',
        '...hmd...',
        '...hmd...',
        '...hmd...',
        '...hmd...',
        '...hmd...',
        '..hmmdo..',
        '.hmmmddo.',
        '.ommmmdo.',
        '.zzzzzzz.',
      ],
    ],
  },
  feeder: {
    pal: { A: '#c88a69', a: '#a5634c', b: '#7f473a', B: '#57302a', L: '#c0a172', l: '#9e8053', m: '#795e3b', M: '#523e29', I: '#2f241b', e: '#e6d29a', E: '#bb9a5d', f: '#88693f', g: '#5f8344', G: '#83a458', d: '#45633a', z: '#14241a59' },
    ground: 1,
    frames: [
      [
        '.........AA.........',
        '........AAab........',
        '.......AAaaab.......',
        '......AAbbbbbb......',
        '.....AAaaaaaabb.....',
        '....AAaaaaaaaabb....',
        '...AbbbbbbbbbbbbB...',
        '..AAaaaaaaaaaaaabB..',
        '.AAaaaaaaaaaaaaaabB.',
        'BBBBBBBBBBBBBBBBBBBB',
        '...LlIIIIIIIIIIlmM..',
        '...LlIIIIIIIIIIlmM..',
        '...LlIIIIIIIIIIlmM..',
        '...LlIeEIIIIfEIlmM..',
        '...LleEEfEeEEEflmM..',
        '.LLLLLLLLLLLLLllllmM',
        '.mmmmmmmmmmmmmmmmmmM',
        '...MM..LLlmM...MM...',
        '.....MMLLlmMMM......',
        '.......LLlmM........',
        '.......LLlmM........',
        '.......LLlmM........',
        '.......LLlmM........',
        '.......LLlmM........',
        '.......LLlmM........',
        '.......LLlmM........',
        '.......LLlmM........',
        '.......LLlmM........',
        '.......LLlmM........',
        '.......LLlmM........',
        '.......LLlmM........',
        '......GLLlmMg.......',
        '.....gGLLlmMgG......',
        '....GggdddddgGg.....',
        '.....zzzzzzzzzz.....',
      ],
    ],
  },
  // Light pole (Lichtermast): string lights are tied to the iron band (lights.js POLE_HOOK).
  lightpole: {
    pal: { L: '#c0a172', l: '#9e8053', m: '#795e3b', M: '#523e29', i: '#8a918b', I: '#4f5852', o: '#353c37', g: '#5f8344', G: '#83a458', e: '#45633a', z: '#14241a59' },
    ground: 1,
    frames: [
      [
        '....MM....',
        '...MLlM...',
        '..MLLlmM..',
        '..MMMMMM..',
        '...LlmM...',
        '...LlmM...',
        '...iiIo...',
        '...LlmM...',
        '...LlmM...',
        '...LlmM...',
        '...LlmM...',
        '...LlmM...',
        '...LmmM...',
        '...LlmM...',
        '...LlmM...',
        '...LlmM...',
        '...LlmM...',
        '...LlmM...',
        '...LlmM...',
        '...LlmM...',
        '...LlmM...',
        '...LlmM...',
        '...LlmM...',
        '...LlmM...',
        '...LmmM...',
        '...LlmM...',
        '...LlmM...',
        '...LlmM...',
        '...LlmM...',
        '...llmM...',
        '...LlmM...',
        '...LlmM...',
        '...LlmM...',
        '...LmmM...',
        '...LlmM...',
        '...LlmM...',
        '...LlmM...',
        '...LlmM...',
        '...LlmM...',
        '...LlmM...',
        '...LlmM...',
        '...LlmM...',
        '...LlmM...',
        '...LlmM...',
        '...LlmM...',
        '...LmmM...',
        '...LlmM...',
        '...LlmM...',
        '...LlmM...',
        '...LlmM...',
        '...llmM...',
        '...LlmM...',
        '...LlmM...',
        '...LlmM...',
        '..GLlmMg..',
        '.gGLlmMgG.',
        '.GgLlmMgg.',
        '.gGeeeeGg.',
        '.zzzzzzzz.',
      ],
    ],
  },
  pond: {
    pal: { x: '#e2eeea', W: '#b2cfd3', w: '#8db3c0', v: '#6e98a8', V: '#5a8292', u: '#4a7080', H: '#b9bdae', L: '#9ea394', m: '#82887a', d: '#666c60', D: '#4b5148', o: '#2f4834', O: '#3c5a3e', M: '#8aa556', n: '#6c8746', P: '#7fa35a', p: '#5f8442', k: '#f2c3d0', K: '#d68aa3', G: '#83a458', g: '#5f8344' },
    ground: 6,
    frames: [
      [
        '.................MooooooooooooooMMnoooooo.................',
        '..........ooooooDDWWOOWOOWWOOWOODDDOWOOWWooooMMo..........',
        '.G...oooDDOWWOOWOWxxxWWWWWWWWWWWWWWWWWWWWOOWODDWooooo...G.',
        'gG.GowOOwOwwwwwwwwwwwwwwwwwwwwwwwwwwwwkwwwwwwxxwOOwOOoG.Gg',
        'gggGwwwwwwwwwwwwwwwwwwwwwwwwwWWWWwwwwkKkwwwwwwwwwwwwwwGggg',
        'owwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwPPpppwwwwwwwwwwwwwwwwo',
        'DvvvvMMnvvvvvvvvvvvvvwwwvvvvvvvvvvvvvvvvvvPPpvvvvvvHLLvvvD',
        '.DDvLLmmdvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvppvvvvvLLmmdDD.',
        '...DDDDDVVHLLVVVVVVVVVVVVVVVVVVVVvvVVVVVVVVVVVHLLVVDDDD...',
        '.....DDDDLLmmdVMMMnVVVVVVVVVVVVVVVVVVVVVHLLLVLLmmdDDD.....',
        '..........DDDDLLLmmduuHLLuuuHLLLuuuMMnuLLLmmdDDD..........',
        '.................DDDDDDDDDDDDDDDDDDDDDDDD.................',
      ],
      [
        '.................MooooooooooooooMMnoooooo.................',
        '..........ooooooDDWWOOWOOWWOOWOODDDOWOOWWooooMMo..........',
        '.G...oooDDOWWOOWOWWWWxxxWWWWWWWWWWWWWWWWWOOWODDWooooo...G.',
        'gG.GowOOwOwwwwwwwwwwwwwwwwwwwwwwwwwwwwkwwwwwwwwxOOwOOoG.Gg',
        'gggGwwwwwwwwwwwwwwwwwwwwwwWWWWwwwwwwwkKkwwwwwwwwwwwwwwGggg',
        'owwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwPPpppwwwwwwwwwwwwwwwwo',
        'DvvvvMMnvvvvvvvvvvvvvvvvwwwvvvvvvvvvvvvvvvPPpvvvvvvHLLvvvD',
        '.DDvLLmmdvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvppvvvvvLLmmdDD.',
        '...DDDDDVVHLLVVVVVVVVVVVVVVVVVvvVVVVVVVVVVVVVVHLLVVDDDD...',
        '.....DDDDLLmmdVMMMnVVVVVVVVVVVVVVVVVVVVVHLLLVLLmmdDDD.....',
        '..........DDDDLLLmmduuHLLuuuHLLLuuuMMnuLLLmmdDDD..........',
        '.................DDDDDDDDDDDDDDDDDDDDDDDD.................',
      ],
      [
        '.................MooooooooooooooMMnoooooo.................',
        '..........ooooooDDWWOOWOOWWOOWOODDDOWOOWWooooMMo..........',
        '.G...oooDDOWWOOWOWWWWWWWxxxWWWWWWWWWWWWWWOOWODDWooooo...G.',
        'gG.GowOOwOwwwwwwwwwwwwwwwwwwwwwwwwwwwwkwwwwwwxxwOOwOOoG.Gg',
        'gggGwwwwwwwwwwwwwwwwwwwWWWWwwwwwwwwwwkKkwwwwwwwwwwwwwwGggg',
        'owwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwPPpppwwwwwwwwwwwwwwwwo',
        'DvvvvMMnvvvvvvvvvvvvvvvvvvvwwwvvvvvvvvvvvvPPpvvvvvvHLLvvvD',
        '.DDvLLmmdvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvppvvvvvLLmmdDD.',
        '...DDDDDVVHLLVVVVVVVVVVVVVVvvVVVVVVVVVVVVVVVVVHLLVVDDDD...',
        '.....DDDDLLmmdVMMMnVVVVVVVVVVVVVVVVVVVVVHLLLVLLmmdDDD.....',
        '..........DDDDLLLmmduuHLLuuuHLLLuuuMMnuLLLmmdDDD..........',
        '.................DDDDDDDDDDDDDDDDDDDDDDDD.................',
      ],
      [
        '.................MooooooooooooooMMnoooooo.................',
        '..........ooooooDDWWOOWOOWWOOWOODDDOWOOWWooooMMo..........',
        '.G...oooDDOWWOOWOWWWWxxxWWWWWWWWWWWWWWWWWOOWODDWooooo...G.',
        'gG.GowOOwOwwwwwwwwwwwwwwwwwwwwwwwwwwwwkwwwwxxwwwOOwOOoG.Gg',
        'gggGwwwwwwwwwwwwwwwwwwwwwwWWWWwwwwwwwkKkwwwwwwwwwwwwwwGggg',
        'owwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwPPpppwwwwwwwwwwwwwwwwo',
        'DvvvvMMnvvvvvvvvvvvvvvvvwwwvvvvvvvvvvvvvvvPPpvvvvvvHLLvvvD',
        '.DDvLLmmdvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvppvvvvvLLmmdDD.',
        '...DDDDDVVHLLVVVVVVVVVVVVVVVVVvvVVVVVVVVVVVVVVHLLVVDDDD...',
        '.....DDDDLLmmdVMMMnVVVVVVVVVVVVVVVVVVVVVHLLLVLLmmdDDD.....',
        '..........DDDDLLLmmduuHLLuuuHLLLuuuMMnuLLLmmdDDD..........',
        '.................DDDDDDDDDDDDDDDDDDDDDDDD.................',
      ],
    ],
  },
  nest: {
    pal: { T: '#cdab74', t: '#a6834e', n: '#85643c', N: '#62482b', D: '#45311e', i: '#2f2318', z: '#14241a59' },
    ground: 1,
    frames: [
      [
        '.....t.T..NTT..nTT..ttt...n....',
        '..tTTNTTNDDDDDDDDDDDDDNTDNttN..',
        'tTTTNDiiiiiiiiiiiiiiiiiiiDDtttN',
        'TTTNnTTTNTTTNnTTTNTTTNnTTTNtttD',
        'tttNtttttNntttttNtttttNntttnnDn',
        '.ttttDttttDnttttDttttDnttttDnn.',
        '...DNNNDNNNNDNNNDNNNNDNNNDNN...',
        '......NNNNDNNNNNDNNNNNNDN......',
        '....zzzzzzzzzzzzzzzzzzzzzzz....',
      ],
    ],
  },
  nestFront: {
    pal: { T: '#cdab74', t: '#a6834e', n: '#85643c', N: '#62482b', D: '#45311e', z: '#14241a59' },
    ground: 1,
    frames: [
      [
        '...............................',
        '...............................',
        '...............................',
        'TTTNnTTTNTTTNnTTTNTTTNnTTTNtttD',
        'tttNtttttNntttttNtttttNntttnnDn',
        '.ttttDttttDnttttDttttDnttttDnn.',
        '...DNNNDNNNNDNNNDNNNNDNNNDNN...',
        '......NNNNDNNNNNDNNNNNNDN......',
        '....zzzzzzzzzzzzzzzzzzzzzzz....',
      ],
    ],
  },
  egg_normal: {
    pal: { H: '#fbf6e6', a: '#ece1c5', b: '#cdbd98', c: '#a08d6c', s: '#b89a72', S: '#97784f', k: '#4a3a29', h: '#241b13' },
    ground: 0,
    frames: [
      [
        '..HHa..',
        '.aHHsb.',
        '.sHaab.',
        'aaaaabb',
        'aaaaabb',
        'asaabSc',
        'baabSbc',
        '.bSbcc.',
        '..ccc..',
      ],
      [
        '..HHa..',
        '.aHHsb.',
        '.sHaab.',
        'aaaaakk',
        'aaaakkb',
        'asaabSc',
        'baabSbc',
        '.bSbcc.',
        '..ccc..',
      ],
      [
        '..HHa..',
        '.aHHsb.',
        '.sHaab.',
        'aakkakk',
        'aaakkkb',
        'asaabSc',
        'baabSbc',
        '.bSbcc.',
        '..ccc..',
      ],
      [
        '..HHa..',
        '.aHhhb.',
        '.sHkab.',
        'akkkakk',
        'kkakkkb',
        'asaabSc',
        'baabSbc',
        '.bSbcc.',
        '..ccc..',
      ],
    ],
  },
  egg_rare: {
    pal: { H: '#f0f8fa', a: '#cde2ea', b: '#a5c3d2', c: '#7998ac', s: '#7aa0bb', S: '#5e86a3', k: '#2c465c', h: '#16212b' },
    ground: 0,
    frames: [
      [
        '..HHa..',
        '.aHHsb.',
        '.sHaab.',
        'aaaaabb',
        'aaaaabb',
        'aasabSc',
        'baabbbc',
        '.bbScc.',
        '..ccc..',
      ],
      [
        '..HHa..',
        '.aHHsb.',
        '.sHaab.',
        'aaaaakk',
        'aaaakkb',
        'aasabSc',
        'baabbbc',
        '.bbScc.',
        '..ccc..',
      ],
      [
        '..HHa..',
        '.aHHsb.',
        '.sHaab.',
        'aakkakk',
        'aaakkkb',
        'aasabSc',
        'baabbbc',
        '.bbScc.',
        '..ccc..',
      ],
      [
        '..HHa..',
        '.aHhhb.',
        '.sHkab.',
        'akkkakk',
        'kkakkkb',
        'aasabSc',
        'baabbbc',
        '.bbScc.',
        '..ccc..',
      ],
    ],
  },
  egg_epic: {
    pal: { H: '#f1e6fa', a: '#cfb9e6', b: '#a88dcc', c: '#7d63a6', s: '#ecc860', S: '#cfa13a', k: '#45325f', h: '#1a1229' },
    ground: 0,
    frames: [
      [
        '..HHa..',
        '.aHHsb.',
        '.sHaab.',
        'aaaaabb',
        'aaaaabb',
        'aasaSbc',
        'baabbSc',
        '.bbScc.',
        '..ccc..',
      ],
      [
        '..HHa..',
        '.aHHsb.',
        '.sHaab.',
        'aaaaakk',
        'aaaakkb',
        'aasaSbc',
        'baabbSc',
        '.bbScc.',
        '..ccc..',
      ],
      [
        '..HHa..',
        '.aHHsb.',
        '.sHaab.',
        'aakkakk',
        'aaakkkb',
        'aasaSbc',
        'baabbSc',
        '.bbScc.',
        '..ccc..',
      ],
      [
        '..HHa..',
        '.aHhhb.',
        '.sHkab.',
        'akkkakk',
        'kkakkkb',
        'aasaSbc',
        'baabbSc',
        '.bbScc.',
        '..ccc..',
      ],
    ],
  },
  butterfly_yellow: {
    pal: { A: '#f6eba8', a: '#e3cf73', b: '#c4ac55', k: '#4b4231' },
    ground: 0,
    frames: [
      [
        'AA...AA',
        'AaAkAaa',
        '.Aakaa.',
        '.bbkbb.',
        '..b.b..',
      ],
      [
        '..A.A..',
        '.AAkAa.',
        '..aka..',
        '..bkb..',
        '.......',
      ],
    ],
  },
  butterfly_white: {
    pal: { A: '#f7f6ee', a: '#dfe1d3', b: '#b9beae', k: '#3c403a' },
    ground: 0,
    frames: [
      [
        'AA...AA',
        'AaAkAaa',
        '.Aakaa.',
        '.bbkbb.',
        '..b.b..',
      ],
      [
        '..A.A..',
        '.AAkAa.',
        '..aka..',
        '..bkb..',
        '.......',
      ],
    ],
  },
  butterfly_blue: {
    pal: { A: '#c3d4ee', a: '#93abd8', b: '#7088bb', k: '#2e3448' },
    ground: 0,
    frames: [
      [
        'AA...AA',
        'AaAkAaa',
        '.Aakaa.',
        '.bbkbb.',
        '..b.b..',
      ],
      [
        '..A.A..',
        '.AAkAa.',
        '..aka..',
        '..bkb..',
        '.......',
      ],
    ],
  },
  petal: {
    pal: { P: '#f8d3dc', p: '#eaa6ba', q: '#c98299' },
    ground: 0,
    frames: [
      [
        'PPp',
        '.pq',
        '...',
      ],
      [
        'P..',
        'pp.',
        '.q.',
      ],
      [
        '.P.',
        '.p.',
        '.q.',
      ],
    ],
  },
  marker: {
    pal: { W: '#fbfbf4', w: '#d5dad6', k: '#1d2722' },
    ground: 0,
    frames: [
      [
        '..kkkkk..',
        '..kWWwk..',
        '..kWWwk..',
        'kkkWWwkkk',
        'kWWWWWWwk',
        '.kWWWWwk.',
        '..kWWwk..',
        '...kwk...',
        '....k....',
      ],
    ],
  },
  feather: {
    pal: { W: '#f3f1e8', w: '#cfcbbd' },
    ground: 0,
    frames: [
      [
        'WWw',
        '.ww',
      ],
      [
        'Ww.',
        '.Ww',
      ],
    ],
  },
};
// </sprites>

// Sprite-local anchor point (1×, from the sprite's top-left).
const LANTERN_LAMP = [4.5, 7];                                      // centre of the glass

const OBJECTS = new Set(['flowers', 'mushrooms', 'birdbath', 'pond', 'lantern', 'feeder', 'stones']);
const TIERS = ['normal', 'rare', 'epic'];

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

/* ------------------------------------------------------------------ canvas + colour helpers */

function makeCanvas(w, h) {
  if (typeof document !== 'undefined' && document.createElement) {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    return c;
  }
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(w, h);
  return null;
}

// '#rgb' | '#rrggbb' | '#rrggbbaa' → [r, g, b, a] (0..255)
export function parseHex(hex) {
  let h = String(hex).replace('#', '');
  if (h.length === 3) h = h.split('').map(c => c + c).join('');
  const n = parseInt(h.slice(0, 6), 16);
  const a = h.length >= 8 ? parseInt(h.slice(6, 8), 16) : 255;
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255, a];
}

// Current device-pixel scale of a context (the caller applies devicePixelRatio
// via setTransform), so icons can snap to whole device pixels.
function ctxScale(ctx) {
  try { const m = ctx.getTransform(); return Math.abs(m.a) || 1; } catch (e) { return 1; }
}

/* ------------------------------------------------------------------ sprite cache */

const spriteCache = new Map();

function spriteDims(name) {
  const s = SPRITE_DATA[name];
  if (!s) return null;
  const rows = s.frames[0];
  return { w: rows[0].length, h: rows.length, ground: s.ground || 0, frames: s.frames.length };
}

// 1× canvas for one sprite frame (built once, then cached).
function spriteCanvas(name, fi = 0) {
  const spr = SPRITE_DATA[name];
  if (!spr) return null;
  fi = ((fi % spr.frames.length) + spr.frames.length) % spr.frames.length;
  const key = name + ':' + fi;
  if (spriteCache.has(key)) return spriteCache.get(key);
  const rows = spr.frames[fi];
  const w = rows[0].length, h = rows.length;
  const c = makeCanvas(w, h);
  if (c) {
    const g = c.getContext('2d');
    const img = g.createImageData(w, h);
    const pal = {};
    for (const k in spr.pal) pal[k] = parseHex(spr.pal[k]);
    for (let y = 0; y < h; y++) {
      const row = rows[y];
      for (let x = 0; x < w; x++) {
        const col = pal[row[x]];
        if (!col) continue;
        const i = (y * w + x) * 4;
        img.data[i] = col[0]; img.data[i + 1] = col[1]; img.data[i + 2] = col[2]; img.data[i + 3] = col[3];
      }
    }
    g.putImageData(img, 0, 0);
  }
  spriteCache.set(key, c);
  return c;
}

// Draw a sprite frame with its top-left at (x, y), each sprite pixel px×px.
function blit(ctx, name, fi, x, y, px) {
  const c = spriteCanvas(name, fi);
  if (!c) return;
  const was = ctx.imageSmoothingEnabled;
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(c, Math.round(x), Math.round(y), c.width * px, c.height * px);
  ctx.imageSmoothingEnabled = was;
}

// Soft radial glow (white→transparent alpha falloff, tinted), cached per colour.
const glowCache = new Map();
function glowCanvas(color) {
  if (glowCache.has(color)) return glowCache.get(color);
  const S = 64;
  const c = makeCanvas(S, S);
  if (c) {
    const g = c.getContext('2d');
    const [r, gg, b] = parseHex(color);
    const grad = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
    grad.addColorStop(0, `rgba(${r},${gg},${b},1)`);
    grad.addColorStop(0.25, `rgba(${r},${gg},${b},0.62)`);
    grad.addColorStop(0.55, `rgba(${r},${gg},${b},0.2)`);
    grad.addColorStop(1, `rgba(${r},${gg},${b},0)`);
    g.fillStyle = grad;
    g.fillRect(0, 0, S, S);
  }
  glowCache.set(color, c);
  return c;
}

// Additive-ish soft light centred at (x, y) with radius r (rx, ry for ellipses).
function drawGlow(ctx, color, x, y, rx, ry, alpha) {
  if (alpha <= 0.002) return;
  const c = glowCanvas(color);
  if (!c) return;
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  ctx.globalAlpha = clamp(alpha, 0, 1);
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(c, x - rx, y - ry, rx * 2, ry * 2);
  ctx.restore();
}

/* ------------------------------------------------------------------ lantern light (its icon) */

function lanternFlicker(t) {
  // Several slow sines → a gentle, never-jumpy breathing of the flame.
  return 0.84 + 0.08 * Math.sin(t * 2.1) + 0.05 * Math.sin(t * 5.3 + 1.3) + 0.03 * Math.sin(t * 9.7 + 0.4);
}

function drawLanternLight(ctx, lampX, lampY, baseY, px, t, strength = 1) {
  const f = lanternFlicker(t) * strength;
  drawGlow(ctx, '#ffd88f', lampX, lampY, 12 * px, 12 * px, 0.34 * f);
  drawGlow(ctx, '#fff1c8', lampX, lampY, 4 * px, 4 * px, 0.32 * f);
  if (baseY != null) drawGlow(ctx, '#ffd88f', lampX, baseY, 10 * px, 2.5 * px, 0.16 * f);
}

/* ------------------------------------------------------------------ shop icons */

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  if (ctx.roundRect) { ctx.roundRect(x, y, w, h, r); return; }
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// Little backdrop "card" for effect icons.
function iconBackdrop(ctx, w, h, top, bottom) {
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, top); g.addColorStop(1, bottom);
  ctx.save();
  roundRect(ctx, 1, 1, w - 2, h - 2, Math.min(7, w / 6));
  ctx.fillStyle = g;
  ctx.fill();
  ctx.restore();
}

// Largest scale ≤ maxPx that fits a (sw×sh)-pixel sprite in (w×h) with padding,
// snapped to whole DEVICE pixels so the art stays crisp on any DPR.
function fitScale(ctx, sw, sh, w, h, pad, maxPx = 99) {
  const k = ctxScale(ctx);
  const dev = Math.max(1, Math.floor(Math.min(((w - 2 * pad) * k) / sw, ((h - 2 * pad) * k) / sh)));
  return Math.min(dev / k, maxPx);
}

/** Shop preview for any DECOR id (objects, trees and bushes, the 4 effects), centred in w×h. */
export function drawDecorIcon(ctx, id, w, h) {
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  if (isPlant(id)) {
    // the tree or bush on a grass patch: whole device pixels where it fits,
    // else (big trees in small icons) scaled down smoothly
    const a = plantArt(id, iconLook(id));
    if (a) {
      const k = ctxScale(ctx), below = 2;
      const fit = Math.min(((w - 4) * k) / (a.w + 6), ((h - 4) * k) / (a.h + below));
      const dev = fit >= 1 ? Math.floor(fit) : fit;
      const s = Math.min(dev / k, 4);
      ctx.imageSmoothingEnabled = dev < 1;
      const x = Math.round((w - a.w * s) / 2);
      const gy = Math.round((h - (a.h + below) * s) / 2 + a.h * s);
      iconGround(ctx, w / 2, gy, ((a.tree ? Math.min(a.w, 34) : a.w) / 2 + 3) * s, Math.max(s, 1.5 / k));
      ctx.drawImage(a.canvas, x, gy - a.h * s, a.w * s, a.h * s);
    }
  } else if (id === 'lightpole') {
    drawLightsIcon(ctx, w, h);
  } else if (OBJECTS.has(id)) {
    const d = spriteDims(id);
    if (d) {
      // sprite + a little grass patch (3 px wider each side, 2 rows below the ground line)
      const below = Math.max(d.ground, 2);
      const s = fitScale(ctx, d.w + 6, d.h - d.ground + below, w, h, 3, 4);
      const x = Math.round((w - d.w * s) / 2);
      const gy = Math.round((h - (d.h - d.ground + below) * s) / 2 + (d.h - d.ground) * s);
      iconGround(ctx, w / 2, gy, (d.w / 2 + 3) * s, s);
      blit(ctx, id, 0, x, gy - (d.h - d.ground) * s, s);
      if (id === 'lantern') {
        const top = gy - (d.h - d.ground) * s;
        drawLanternLight(ctx, x + LANTERN_LAMP[0] * s, top + LANTERN_LAMP[1] * s, gy, s, 0.6, 0.9);
      }
    }
  } else if (id === 'butterflies') {
    iconBackdrop(ctx, w, h, '#58795e', '#3a5a45');
    iconGrass(ctx, w, h);
    const s = fitScale(ctx, 20, 16, w, h, 6, 3);
    blit(ctx, 'butterfly_yellow', 0, w / 2 - 9 * s, h / 2 - 6 * s, s);
    blit(ctx, 'butterfly_blue', 0, w / 2 + 2 * s, h / 2 - 1 * s, s);
  } else if (id === 'petals') {
    iconBackdrop(ctx, w, h, '#9fc0cb', '#8fb3c4');
    const s = fitScale(ctx, 16, 14, w, h, 6, 3);
    const pts = [[-6, -5, 0], [1, -6, 2], [-2, -1, 1], [4, 0, 0], [-7, 3, 2], [1, 4, 1]];
    for (const [dx, dy, f] of pts) blit(ctx, 'petal', f, w / 2 + dx * s, h / 2 + dy * s, s);
  } else if (id === 'fireflies') {
    iconBackdrop(ctx, w, h, '#2a4334', '#1c2d22');
    const u = Math.max(1, Math.round(Math.min(w, h) / 30));
    const pts = [[0.3, 0.38, 1], [0.62, 0.3, 0.7], [0.48, 0.62, 0.9], [0.76, 0.66, 0.6], [0.2, 0.7, 0.55]];
    for (const [fx, fy, a] of pts) drawFirefly(ctx, w * fx, h * fy, a, u);
  } else if (id === 'sunbeams') {
    iconBackdrop(ctx, w, h, '#a7c6cf', '#8fb3c4');
    ctx.save();
    roundRect(ctx, 1, 1, w - 2, h - 2, Math.min(7, w / 6));
    ctx.clip();
    const beams = [[-0.1, 0.16, 0.55], [0.22, 0.12, 0.45], [0.48, 0.18, 0.5]];
    for (const [fx, fw, a] of beams) drawBeam(ctx, w * fx, w * fw, -2, h + 2, 0.7, a, '#fff6dc');
    drawGlow(ctx, '#fff4cf', 3, 3, w * 0.35, w * 0.35, 0.7);
    ctx.restore();
  }
  ctx.restore();
}

// Light pole icon: two little poles with a lit string of bulbs sagging between
// them, on a 24 × 20 pixel grid snapped to whole device pixels.
function drawLightsIcon(ctx, w, h) {
  const GW = 24, GH = 20, k = ctxScale(ctx);
  const s = Math.max(1, Math.floor(Math.min(w / GW, h / GH) * k)) / k;
  const ox = Math.round((w - GW * s) / 2), oy = Math.round((h - GH * s) / 2);
  const px = (x, y, c) => { ctx.fillStyle = c; ctx.fillRect(ox + x * s, oy + y * s, s, s); };
  iconGround(ctx, w / 2, oy + 18 * s, 11.5 * s, s);
  for (const x of [3, 19]) {
    px(x, 3, '#523e29'); px(x + 1, 3, '#523e29');
    for (let y = 4; y < 18; y++) { px(x, y, '#c0a172'); px(x + 1, y, '#795e3b'); }
    px(x, 5, '#8a918b'); px(x + 1, 5, '#4f5852');
  }
  const wireY = x => 5.5 + 4 * 4.2 * ((x - 4.5) / 15) * (1 - (x - 4.5) / 15);
  for (let x = 5; x <= 19; x++) px(x, Math.round(wireY(x) - 0.5), '#2f2a26');
  for (const x of [7, 10, 13, 16]) {
    const y = Math.round(wireY(x) - 0.5) + 1;
    px(x, y, '#ffe7a8');
    drawGlow(ctx, '#ffd88f', ox + (x + 0.5) * s, oy + (y + 0.5) * s, 3.2 * s, 3.2 * s, 0.75);
  }
}

// Flat pixel grass patch centred on (cx, gy) for object icons: a lit top edge,
// the turf, and a darker underside, with stepped (rounded) ends.
function iconGround(ctx, cx, gy, half, s) {
  const rows = [[-1, 2, '#3f604a'], [0, 0, '#2e4a3a'], [1, 2, '#243b2d']];
  ctx.save();
  for (const [dy, inset, col] of rows) {
    const hw = Math.round(half - inset * s);
    ctx.fillStyle = col;
    ctx.fillRect(Math.round(cx - hw), Math.round(gy + dy * s), hw * 2, Math.ceil(s));
  }
  ctx.restore();
}

function iconGrass(ctx, w, h) {
  ctx.save();
  ctx.fillStyle = '#2e4a3a';
  const u = Math.max(1, Math.round(Math.min(w, h) / 32));
  ctx.fillRect(2, h - 2 - 3 * u, w - 4, 3 * u);
  ctx.fillStyle = '#4b6e54';
  for (let x = 4; x < w - 4; x += 3 * u) ctx.fillRect(x, h - 2 - (4 + ((x * 7) % 3)) * u, u, (2 + ((x * 7) % 3)) * u);
  ctx.restore();
}

/* ------------------------------------------------------------------ egg icon */

/** Shop preview of an egg, centred in w×h. */
export function drawEggIcon(ctx, tier, w, h) {
  if (!TIERS.includes(tier)) tier = 'normal';
  const d = spriteDims('egg_' + tier);
  if (!d) return;
  ctx.save();
  const s = fitScale(ctx, d.w, d.h, w, h, 3);
  const x = (w - d.w * s) / 2, y = (h - d.h * s) / 2;
  blit(ctx, 'egg_' + tier, 0, x, y, s);
  ctx.restore();
}

/* ------------------------------------------------------------------ rare colour variants */

/**
 * Pure exact-colour palette swap (exported for tests). `data` = RGBA bytes
 * (mutated in place), `map` = { '#rrggbb': '#rrggbb' }. Opaque-or-not, every
 * pixel whose RGB is a key gets the value's RGB; alpha and every other colour
 * stay as they are.
 */
export function paletteSwapPixels(data, map) {
  const lut = new Map();
  for (const [from, to] of Object.entries(map || {})) {
    const a = parseHex(from), b = parseHex(to);
    lut.set((a[0] << 16) | (a[1] << 8) | a[2], b);
  }
  if (!lut.size) return data;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] === 0) continue;
    const to = lut.get((data[i] << 16) | (data[i + 1] << 8) | data[i + 2]);
    if (to) { data[i] = to[0]; data[i + 1] = to[1]; data[i + 2] = to[2]; }
  }
  return data;
}

const recolorCache = new WeakMap();

/**
 * Canvas the size of `img` with the `variant`'s palette swap applied (see
 * variants.js). Cached per (img, variant). Returns `img` unchanged for no
 * variant / no map, an unloaded image or a tainted canvas.
 */
export function recolor(img, variant) {
  if (!img || !variant || !variant.map) return img;
  let m = recolorCache.get(img);
  if (!m) { m = new Map(); recolorCache.set(img, m); }
  if (m.has(variant)) return m.get(variant);
  const w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
  if (!w || !h) return img;                       // not loaded yet — don't cache
  const c = makeCanvas(w, h);
  if (!c) return img;
  let out = img;
  try {
    const g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(img, 0, 0);
    const id = g.getImageData(0, 0, w, h);
    paletteSwapPixels(id.data, variant.map);
    g.putImageData(id, 0, 0);
    out = c;
  } catch (e) { out = img; }                        // tainted / unsupported
  m.set(variant, out);
  return out;
}

/* ------------------------------------------------------------------ effect icons: firefly, light beam */

function drawFirefly(ctx, x, y, a, u = 1) {
  drawGlow(ctx, '#e4f49a', x, y, 9 * u, 9 * u, 0.55 * a);
  ctx.save();
  ctx.globalAlpha = clamp(0.25 + 0.75 * a, 0, 1);
  ctx.fillStyle = '#f6fbc4';
  ctx.fillRect(Math.round(x - u), Math.round(y - u), 2 * u, 2 * u);
  ctx.restore();
}

// One diagonal light beam: top edge at y0 from x0 to x0+w, slanting right by
// `slope` px per px of height, fading out towards the bottom.
function drawBeam(ctx, x0, w, y0, y1, slope, alpha, color) {
  if (alpha <= 0.002) return;
  const [r, g, b] = parseHex(color);
  const dy = y1 - y0, dx = dy * slope;
  const grad = ctx.createLinearGradient(0, y0, 0, y1);
  grad.addColorStop(0, `rgba(${r},${g},${b},1)`);
  grad.addColorStop(0.55, `rgba(${r},${g},${b},0.45)`);
  grad.addColorStop(1, `rgba(${r},${g},${b},0)`);
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  ctx.globalAlpha = clamp(alpha, 0, 1);
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.lineTo(x0 + w, y0);
  ctx.lineTo(x0 + w + dx, y1);
  ctx.lineTo(x0 + dx, y1);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}
