// Summarise reports/bots.json: time to each prestige tier and the depth curve.
//   node tools/pacing.cjs [reports/bots.json]
const r = require(require('path').resolve(process.argv[2] || require('path').join(__dirname, '../reports/bots.json')));
const m = s => s == null ? '   -  ' : `${(s / 60).toFixed(0).padStart(4)}m`;
for (const [k, v] of Object.entries(r)) {
  if (!v.milestones) continue;
  const M = v.milestones;
  console.log(`\n== ${k}`);
  console.log(`first Warden ${m(M.firstWarden)} | layer 30 ${m(M.layer30)} | layer 60 ${m(M.layer60)} | layer 100? ${m(M.layer100)}`);
  for (const t of ['reset', 'ascend', 'breach']) {
    const ks = Object.keys(M).filter(x => new RegExp('^' + t + '\\d+$').test(x)).sort((a, b) => M[a] - M[b]);
    if (ks.length) console.log(`${t.padEnd(7)} x${ks.length}: ${ks.slice(0, 12).map(x => x.replace(t, '#') + m(M[x])).join(' ')}${ks.length > 12 ? ' ...' : ''}`);
  }
  const L = v.log, last = L[L.length - 1];
  if (last) console.log(`end: t=${last.t}m layer ${last.max} resets ${last.resets} asc ${last.asc} breach ${last.breach} | shards ${last.shards} ess ${last.ess} embers ${last.embers} marks ${last.marks}`);
  console.log('errors:', [...v.errors, ...v.pageErrors].length ? [...v.errors, ...v.pageErrors].slice(0, 3).join(' | ') : 'none');
}
