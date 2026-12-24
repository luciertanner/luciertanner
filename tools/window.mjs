// Draws the profile picture: a bare Windows 95 window. Inside it, one sentence is shown with a spelling
// mistake, a cursor fixes it, and the fix is merged into each project in turn while the bar fills.
// It plays twice and then rests on the finished frame.

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// A raised (or sunken) Windows 95 edge, one pixel line at a time.
function bevel(x, y, w, h, raised = true, fill = '#c0c0c0') {
  const [a, b, c, d] = raised ? ['#dfdfdf', '#fff', '#808080', '#000'] : ['#808080', '#000', '#dfdfdf', '#fff'];
  return `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}"/>`
    + `<rect x="${x}" y="${y}" width="${w - 1}" height="1" fill="${a}"/><rect x="${x}" y="${y}" width="1" height="${h - 1}" fill="${a}"/>`
    + `<rect x="${x + 1}" y="${y + 1}" width="${w - 3}" height="1" fill="${b}"/><rect x="${x + 1}" y="${y + 1}" width="1" height="${h - 3}" fill="${b}"/>`
    + `<rect x="${x + 1}" y="${y + h - 2}" width="${w - 2}" height="1" fill="${c}"/><rect x="${x + w - 2}" y="${y + 1}" width="1" height="${h - 2}" fill="${c}"/>`
    + `<rect x="${x}" y="${y + h - 1}" width="${w}" height="1" fill="${d}"/><rect x="${x + w - 1}" y="${y}" width="1" height="${h}" fill="${d}"/>`;
}

export const SENTENCE = "I fix other people's software.";
const A = 13, B = 14; // the two letters of "people's" that start out swapped
const PLAYS = 2;

/** How long each project stays on screen, in seconds: longer for the ones with more merges. */
export const seconds = (n, max) => +(0.6 + 1.4 * Math.sqrt(n / max)).toFixed(2);

/**
 * rows: [{ repo: "owner/name", name, n }] in the order they are shown. narrow: a tighter window for phones,
 * so its text is not shrunk as far.
 */
export function window95(rows, total, { narrow = false } = {}) {
  const WW = narrow ? 300 : 404, M = narrow ? 10 : 18, VW = WW + M * 2, IN = WW - 24;
  const P = narrow ? 9 : 12.4, SIZE = narrow ? 14.8 : 20, Y = narrow ? 53 : 55;
  const X0 = (WW - SENTENCE.length * P) / 2;
  const cx = (i) => +(X0 + (i + 0.5) * P).toFixed(1), edge = (i) => +(X0 + i * P).toFixed(1);

  const max = Math.max(...rows.map((r) => r.n)), FIX = 5.8, HOLD = 5;
  const DONE = +(FIX + rows.reduce((t, r) => t + seconds(r.n, max), 0)).toFixed(2), T = +(DONE + HOLD).toFixed(2);
  const pc = (t) => `${(t / T * 100).toFixed(3)}%`;

  let letters = '';
  [...SENTENCE].forEach((ch, i) => {
    if (ch === ' ') return;
    if (i === A || i === B) letters += `<text class="wrong w${i}" x="${cx(i)}" y="${Y}">${SENTENCE[i === A ? B : A]}</text><text class="right r${i}" x="${cx(i)}" y="${Y}">${ch}</text>`;
    else letters += `<text x="${cx(i)}" y="${Y}">${ch === "'" ? '&#39;' : ch}</text>`;
  });
  let wave = `M${edge(12)} ${Y + 6.5}`;
  for (let x = edge(12); x < edge(20) - 2; x += 4) wave += 'q1-1.8 2 0t2 0';

  const CH = Math.floor(IN / 10), PITCH = IN / CH;
  const chunks = Array.from({ length: CH }, (_, i) => `<rect x="${+(13 + i * PITCH).toFixed(2)}" y="79" width="${+(PITCH - 2).toFixed(2)}" height="10" fill="#000080"/>`).join('');
  let at = FIX, cum = 0, bar = `0%{transform:translateX(0)}${pc(FIX)}{transform:translateX(0)}`, status = '', slots = '';
  rows.forEach((r, i) => {
    const end = +(at + seconds(r.n, max)).toFixed(2); cum += r.n;
    bar += `${pc(end)}{transform:translateX(${+(Math.round(cum / total * CH) * PITCH).toFixed(2)}px)}`;
    slots += `.s${i}{animation-name:s${i}}@keyframes s${i}{0%{opacity:0}${pc(at)}{opacity:1}${pc(end)}{opacity:0}100%{opacity:0}}`;
    status += `<text class="t slot s${i}" x="12" y="103">${esc(r.repo)}</text><text class="t slot s${i}" x="${WW - 12}" y="103" text-anchor="end">${cum} of ${total}</text>`;
    at = end;
  });

  const play = `${T}s step-end ${PLAYS} both`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${VW} 118" width="${VW * 2}" height="236" role="img" aria-labelledby="t d">
<title id="t">${SENTENCE} ${total} changes merged into ${rows.length} projects.</title>
<desc id="d">A plain Windows 95 window. The sentence is shown with people's misspelled and underlined in red, a cursor fixes it, and a progress bar fills while the fix is merged into each project in turn: ${rows.map((r) => `${esc(r.name)} ${r.n}`).join(', ')}.</desc>
<style>
.t{font:11px 'MS Sans Serif','Microsoft Sans Serif',Tahoma,Geneva,Verdana,sans-serif;fill:#000}.bar{fill:#fff;font-weight:700}
.words text{font:700 ${SIZE}px ui-monospace,SFMono-Regular,'Cascadia Mono','Segoe UI Mono',Consolas,'Liberation Mono',Menlo,monospace;fill:#000;text-anchor:middle}
.wrong,.caret,.wave,.early,.slot,.mid{opacity:0}.cover{transform:translateX(${IN}px)}
.w${B}{animation:wb ${play}}.w${A}{animation:wa ${play}}.r${A}{animation:ra ${play}}.r${B}{animation:rb ${play}}
.caret{animation:caret ${play}}.wave{animation:wave ${play}}.early{animation:early ${play}}.mid{animation:mid ${play}}.late{animation:late ${play}}.cover{animation:fill ${play}}
.slot{animation:${play}}${slots}
@keyframes wb{0%{opacity:1}${pc(3.2)}{opacity:0}100%{opacity:0}}
@keyframes wa{0%{opacity:1}${pc(3.55)}{opacity:0}100%{opacity:0}}
@keyframes ra{0%{opacity:0}${pc(4.2)}{opacity:1}100%{opacity:1}}
@keyframes rb{0%{opacity:0}${pc(4.55)}{opacity:1}100%{opacity:1}}
@keyframes caret{0%{opacity:0;transform:translateX(${P * 2}px)}${pc(2.4)}{opacity:1;transform:translateX(${P * 2}px)}${pc(3.2)}{opacity:1;transform:translateX(${P}px)}${pc(3.55)}{opacity:1;transform:translateX(0)}${pc(4.2)}{opacity:1;transform:translateX(${P}px)}${pc(4.55)}{opacity:1;transform:translateX(${P * 2}px)}${pc(5.4)}{opacity:0;transform:translateX(${P * 2}px)}100%{opacity:0;transform:translateX(${P * 2}px)}}
@keyframes wave{0%{opacity:1}${pc(4.9)}{opacity:0}100%{opacity:0}}
@keyframes early{0%{opacity:1}${pc(FIX)}{opacity:0}100%{opacity:0}}
@keyframes mid{0%{opacity:0}${pc(FIX)}{opacity:1}${pc(DONE)}{opacity:0}100%{opacity:0}}
@keyframes late{0%{opacity:0}${pc(DONE)}{opacity:1}100%{opacity:1}}
@keyframes fill{${bar}100%{transform:translateX(${IN}px)}}
@media (prefers-reduced-motion:reduce){*{animation:none!important}}
</style>
<defs><clipPath id="in"><rect x="12" y="78" width="${IN}" height="12"/></clipPath></defs>
<g transform="translate(${M} 2)" shape-rendering="crispEdges">
${bevel(0, 0, WW, 113)}
<rect x="3" y="3" width="${WW - 6}" height="18" fill="#000080"/>
<g shape-rendering="auto"><text class="t bar early" x="7" y="16">Checking spelling...</text><text class="t bar mid" x="7" y="16">Merging...</text><text class="t bar late" x="7" y="16">Merged</text></g>
${bevel(WW - 21, 5, 16, 14)}<path d="M${WW - 16.5} 8.5L${WW - 9.5} 15.5M${WW - 9.5} 8.5L${WW - 16.5} 15.5" stroke="#000" stroke-width="1.6" shape-rendering="auto"/>
${bevel(10, 27, WW - 20, 43, false, '#fff')}
<g shape-rendering="auto"><g class="words">${letters}</g>
<path class="wave" d="${wave}" fill="none" stroke="#e00000" stroke-width="1.1"/>
<rect class="caret" x="${+(edge(A) - 0.75).toFixed(2)}" y="${Y - 17}" width="1.5" height="22" fill="#000"/></g>
${bevel(10, 76, IN + 4, 16, false)}
<g clip-path="url(#in)">${chunks}<rect class="cover" x="12" y="78" width="${IN + 2}" height="12" fill="#c0c0c0"/></g>
<g shape-rendering="auto"><text class="t early" x="12" y="103">1 spelling mistake found</text>${status}<text class="t late" x="12" y="103">Done. ${total} changes merged into ${rows.length} projects.</text></g>
</g>
</svg>
`;
}
