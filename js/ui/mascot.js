// Tori ("bird" in Japanese), the app's mascot: a blue parrot drawn as flat SVG
// shapes, animated by css/mascot.css. Tori never speaks (no speech bubbles),
// only moves.
//
//   mascot({anim})     → html string; anim 'idle' | 'wave' | 'cheer'
//   greetOnce()        → he pops up in the corner, waves and leaves (once per app start)
//
// The groups named m-* are the moving parts; css/mascot.css holds their pivot
// points, so change a pivot there when you move a shape here.

const INK = '#1F2A37';
const BODY = '#27A7F0';
const WING = '#0D79C9';      // --c-primary
const DEEP = '#095A96';      // --c-primary-edge
const SOFT = '#BDE7FF';
const BEAK = '#FFB21E';
const BEAK_HI = '#FFD25E';
const BEAK_LO = '#EE8A00';
const FOOT = '#FF9420';

// One wing in its two drawings, for the right-hand side (the left one is the mirror image).
// css/mascot.css shows one of them: folded at rest, spread while waving or cheering.
// Folded, the flight feathers run down and inwards, like a perched parrot's.
const WING_SVG = `<g class="m-folded">
  <path fill="${WING}" d="M166 102C187 112 199 134 199 155C199 171 196 181 191 189C193 194 189 199 184 197C184 204 179 209 172 208C170 214 162 218 154 216C151 215 151 212 154 210C158 205 160 198 160 190C150 164 150 126 166 102Z"/>
  <path fill="${DEEP}" d="M197.5 170C196 178 194 184 191 189C193 194 189 199 184 197C184 204 179 209 172 208C170 214 162 218 154 216C151 215 151 212 154 210C158 205 160 198 160 190C166 192 172 189 174 184C178 188 185 185 186 179C190 181 196 177 197.5 170Z"/>
</g>
<g class="m-wing">
  <path fill="${WING}" d="M170 121C186 124 198 144 202 163C205 177 210 187 218 194C220 196 219 199 216 199C210 200 204 198 199 195C200 200 202 203 204 205C206 208 204 210 201 209C194 209 188 205 185 201C185 204 184 207 183 209C182 212 179 212 177 209C167 200 159 182 157 163C155 143 159 123 170 121Z"/>
  <path fill="${DEEP}" d="M203.5 171C206 181 210.5 188 218 194C220 196 219 199 216 199C210 200 204 198 199 195C200 200 202 203 204 205C206 208 204 210 201 209C194 209 188 205 185 201C185 204 184 207 183 209C182 212 179 212 177 209C171 204 166 196 163 187C169 191 176 189 179 183C183 188 192 187 195 180C198 180 202 176 203.5 171Z"/>
</g>`;

const FOOT_SVG = x => `<path d="M${x} 194V212M${x} 212l-12 6M${x} 212v8M${x} 212l12 6"/>`;

const SPARK = (x, y, r, fill) => `<g transform="translate(${x} ${y})"><path class="m-spark" fill="${fill}" d="M0 ${-r}Q${r * .22} ${-r * .22} ${r} 0Q${r * .22} ${r * .22} 0 ${r}Q${-r * .22} ${r * .22} ${-r} 0Q${-r * .22} ${-r * .22} 0 ${-r}Z"/></g>`;

const SVG = `<svg viewBox="0 0 240 260" aria-hidden="true" focusable="false">
<g transform="translate(0 28)">
  <ellipse class="m-shadow" cx="120" cy="222" rx="60" ry="7" fill="#1F2A37" opacity=".09"/>
  <g class="m-jump">
    <g class="m-tail">
      <path fill="${DEEP}" d="M100 172C74 178 46 193 31 213C29 217 32 220 36 219C58 216 86 207 108 195Z"/>
      <path fill="${WING}" d="M106 180C90 190 71 205 62 217C60 221 63 223 67 222C86 217 106 207 122 196Z"/>
    </g>
    <g fill="none" stroke="${FOOT}" stroke-width="9" stroke-linecap="round" stroke-linejoin="round">${FOOT_SVG(99)}${FOOT_SVG(141)}</g>
    <g class="m-lean">
      <g class="m-breathe">
        <!-- the wings come first: they sit behind the body -->
        <g class="m-wing-l"><g transform="matrix(-1 0 0 1 240 0)">${WING_SVG}</g></g>
        <g class="m-wing-r">${WING_SVG}</g>
        <g class="m-crest">
          <path fill="${DEEP}" d="M114 52C106 30 115 8 143 1C147 0 148 4 145 6C136 14 135 30 142 48Z"/>
          <path fill="${WING}" d="M103 52C91 38 90 20 101 8C104 5 108 7 107 11C106 24 114 34 128 43Z"/>
          <path fill="${BODY}" d="M128 48C131 30 146 20 164 22C168 22 168 27 165 28C155 33 151 42 153 55Z"/>
        </g>
        <path fill="${BODY}" d="M120 36C160 36 184 68 184 112C184 122 184.5 130 184.5 140C184.5 178 159 204 120 204C81 204 55.5 178 55.5 140C55.5 130 56 122 56 112C56 68 80 36 120 36Z"/>
        <path fill="${SOFT}" d="M120 137C145 137 162 151 162 169C162 188 144 198 120 198C96 198 78 188 78 169C78 151 95 137 120 137Z"/>
        <path fill="none" stroke="#8DD0FA" stroke-width="4.5" stroke-linecap="round" d="M103 164q7 8 14 0M123 164q7 8 14 0M113 179q7 8 14 0"/>

        <g class="m-face">
          <path fill="${SOFT}" d="M95 60C106 60 114 64 120 71C126 64 134 60 145 60C162 60 174 74 174 91C174 109 161 120 145 120C134 120 126 116 120 110C114 116 106 120 95 120C79 120 66 109 66 91C66 74 78 60 95 60Z"/>
          <g class="m-eyes-open">
            <g class="m-eyes">
              <ellipse cx="95" cy="89" rx="20" ry="23" fill="#fff"/>
              <ellipse cx="145" cy="89" rx="20" ry="23" fill="#fff"/>
              <ellipse cx="98" cy="91" rx="12" ry="14.5" fill="${INK}"/>
              <ellipse cx="142" cy="91" rx="12" ry="14.5" fill="${INK}"/>
              <circle cx="102" cy="84.5" r="4.8" fill="#fff"/>
              <circle cx="146" cy="84.5" r="4.8" fill="#fff"/>
              <circle cx="94.5" cy="98" r="2.1" fill="#fff"/>
              <circle cx="138.5" cy="98" r="2.1" fill="#fff"/>
            </g>
            <!-- a blink swaps the whole eyes for these closed lids; nothing is squashed -->
            <path class="m-eyes-blink" fill="none" stroke="${INK}" stroke-width="6.5" stroke-linecap="round" d="M80 89Q94 103 108 89M132 89Q146 103 160 89"/>
          </g>
          <path class="m-eyes-happy" fill="none" stroke="${INK}" stroke-width="7.5" stroke-linecap="round" d="M80 95Q94 74 108 95M132 95Q146 74 160 95"/>

          <g class="m-mouth-closed">
            <path fill="${BEAK_LO}" d="M107 124C110 139 121 146 132 142C137 138 136 133 130 130Z"/>
          </g>
          <g class="m-mouth-open">
            <path fill="#7C2B16" d="M104 118C101 140 111 155 125 155C137 154 143 142 140 126Z"/>
            <path fill="#FF7B78" d="M112 149C114 140 127 138 134 146C132 151.5 129 154 125 154C119.5 154 115 152.5 112 149Z"/>
            <path fill="${BEAK_LO}" d="M105 137C107 151 115 158 126 157.5C134 156.5 139 151 141 142C136 148.5 131 151.5 124.5 151.5C116 151.5 109 146 105 137Z"/>
          </g>
          <g class="m-beak">
            <path fill="${BEAK}" d="M99 116C100 104 112 97 125 98C141 99 152 109 151 123C150.5 132 146 139 139 142C136 143 134 141 134 138C134 133 130 130 123 130C112 130 101 126 99 116Z"/>
            <path fill="${BEAK_HI}" d="M108 110C112 103.5 122 101.5 131 104C135 106 134 110 130 110C123 109.5 116 110.5 111 114C107.5 116 105.5 113.5 108 110Z"/>
          </g>
        </g>
      </g>
    </g>
  </g>
  <g class="m-sparks">
    ${SPARK(20, 40, 13, '#FFC629')}${SPARK(214, 22, 10, '#FF7A1A')}${SPARK(228, 160, 11, '#FFC629')}${SPARK(10, 152, 9, '#FF7A1A')}${SPARK(62, 4, 8, '#27A7F0')}
  </g>
</g>
</svg>`;

export function mascot({ anim = 'idle', className = '' } = {}) {
  return `<div class="mascot${className ? ` ${className}` : ''}" data-anim="${anim}" aria-hidden="true">${SVG}</div>`;
}

let greeted = false;
export function greetOnce(host = document.body) {
  if (greeted || !host) return null;
  greeted = true;
  const box = document.createElement('div');
  box.className = 'mascot-greet';
  box.innerHTML = mascot({ anim: 'wave' });
  host.appendChild(box);
  const gone = () => { clearTimeout(timer); box.remove(); };
  box.addEventListener('animationend', e => { if (e.animationName === 'mGreetOut') gone(); });
  const timer = setTimeout(gone, 5000);  // if animations never run (hidden page, reduced motion)
  return box;
}
