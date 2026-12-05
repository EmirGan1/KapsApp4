import React from 'react';
import { matchReport } from '../../../games/haxball/report';
import type { HaxMatchSnapshot } from '../../../games/haxball/types';
export default function HaxballMatchReport({ snapshot }: { snapshot: HaxMatchSnapshot }) {
  const report = matchReport(snapshot);
  return <section aria-label="Maç raporu" className="space-y-3">
    <h3 className="text-sm font-black text-white">Maç raporu</h3>
    <div className="grid grid-cols-2 gap-2">
      {([{ title: '🏆 MVP', list: report.mvps, metric: 'rating' }, { title: '⚽ Gol lideri', list: report.scorers, metric: 'goals' }, { title: '🎯 Asist lideri', list: report.assistants, metric: 'assists' }, { title: '✨ Pozisyon yaratan', list: report.creators, metric: 'chancesCreated' }] as const).map(award => <div key={award.title} className="min-w-0 rounded-xl border border-emerald-400/20 bg-emerald-400/5 p-3"><div className="text-[11px] text-emerald-300 font-bold">{award.title}</div><div className="mt-1 text-xs font-bold text-white break-words">{award.list.map(p => p.username).join(' / ') || 'Henüz yok'}</div><div className="mt-1 text-[10px] text-slate-400">{award.list.length ? `${award.list[0][award.metric]} ${award.metric === 'rating' ? 'MVP puanı' : ''}${award.list.length > 1 ? ' · Eşit liderler' : ''}` : 'Bu alanda istatistik oluşmadı'}</div></div>)}
    </div>
    <div className="overflow-x-auto rounded-lg border border-slate-700"><table className="w-full text-xs text-left whitespace-nowrap"><caption className="sr-only">Oyuncu istatistikleri</caption><thead className="bg-slate-900 text-slate-400"><tr>{['Oyuncu', 'Gol', 'Asist', 'Şut', 'İsabet', 'Pozisyon', 'Puan'].map(h => <th key={h} className="px-2 py-2">{h}</th>)}</tr></thead><tbody>{report.players.map(p => <tr key={p.id} className="border-t border-slate-800"><td className={`px-2 py-2 font-bold ${p.team === 'red' ? 'text-rose-300' : 'text-sky-300'}`}>{p.username}</td>{[p.goals, p.assists, p.shots, p.shotsOnTarget, p.chancesCreated, p.rating].map((v, i) => <td key={i} className="px-2 py-2 tabular-nums text-slate-200">{v}</td>)}</tr>)}</tbody></table></div>
    <details className="text-[10px] text-slate-400"><summary className="cursor-pointer">MVP ve ölçüm nasıl hesaplanıyor?</summary><p className="mt-2 leading-relaxed">Gol ×5, asist ×3, isabet ×1,5, pozisyon ×1, şut ×0,2 ve en fazla 1 puan top teması. Şut: hücum yarı sahasında rakip kaleye doğru vuruş. İsabet: vuruş anındaki hızla kale ağzına yönelen şut; sonraki blok ve sekmeler hesaba katılmaz. Pozisyon: takım arkadaşının pasının ardından gelen şut. Eşit puanlar ödülü paylaşır. Botlar da değerlendirilir.</p></details>
  </section>;
}
