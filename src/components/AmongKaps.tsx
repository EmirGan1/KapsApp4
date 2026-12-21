import React, { useState, useRef, useEffect } from 'react';
import { getApiUrl, getAuthHeaders } from '../utils/api';
import { nodes, paths, colors, limits, neighbors, patterns, instructions } from '../shared/among';
import './among.css';
const labels: Record<string, string> = {
  agents: 'Sızmacı',
  tasks: 'Kişi başına görev',
  speed: 'Hız ×',
  vision: 'Görüş alanı',
  cooldown: 'Saldırı aralığı (sn)',
  calls: 'Acil çağrı hakkı',
  meeting: 'Oylama (sn)',
  crisis: 'Kriz süresi (sn)',
};
function Owl({ skin = 0 }: { skin?: number }) {
  return (
    <svg viewBox="0 0 80 84" width="100%" className="akowl">
      <ellipse cx="40" cy="76" rx="29" ry="5" fill="#071327" opacity=".55" />
      <g className="akfloat">
        <path
          fill={colors[skin]}
          stroke="#11182a"
          strokeWidth="3"
          d="M9 8L27 18Q40 14 53 18L71 8L68 38Q79 76 40 74Q1 76 12 38Z"
        />
        <path d="M18 49Q40 59 62 49Q54 74 40 72Q26 72 18 49" fill="#fff" opacity=".5" />
        {[27, 53].map((x) => (
          <g key={x}>
            <circle cx={x} cy="35" r="14" fill="#15243d" />
            <circle cx={x + 2} cy="34" r="6" fill="#fff" />
            <circle cx={x + 4} cy="35" r="3" fill="#11182a" />
          </g>
        ))}
        <path d="M34 45L46 45L40 53Z" fill="#ffb239" />
        {skin % 3 === 0 ? (
          <path d="M13 18Q37 -10 65 18Z" fill="#fe6d62" />
        ) : skin % 3 === 1 ? (
          <path d="M25 17L21 2L40 10L57 2L55 17Z" fill="#ffe594" />
        ) : (
          <path d="M16 12L65 13L65 20L16 19Z" fill="#5668b6" />
        )}
      </g>
    </svg>
  );
}
export default function AmongKaps({ onExit }: { onExit: () => void }) {
  const [r, set] = useState<any>(null),
    [msg, notice] = useState(''),
    [code, join] = useState(() => new URLSearchParams(location.search).get('room') || ''),
    [chat, type] = useState(''),
    [seq, select] = useState<number[]>([]);
  const busy = useRef(false),
    state = useRef<any>(null);
  async function send(a = 'sync', n?: number, value?: unknown): Promise<boolean | undefined> {
    if (busy.current && a === 'sync') return;
    if (busy.current) {
      await new Promise((done) => setTimeout(done, 70));
      return send(a, n, value);
    }
    busy.current = true;
    try {
      const res = await fetch(getApiUrl('/api/among'), {
        method: 'POST',
        headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ a, n, value }),
        signal: AbortSignal.timeout(6000),
      });
      if (!res.ok) throw Error((await res.json().catch(() => null))?.error || 'Bağlantı kurulamadı');
      const data = await res.json();
      if (a === 'solve' || (state.current?.me?.puzzle.length && !data.me?.puzzle.length)) select([]);
      set(data);
      state.current = data;
      if (a !== 'sync') notice('');
      return true;
    } catch (e) {
      notice(e instanceof Error ? e.message : 'Tekrar dene');
      return false;
    } finally {
      busy.current = false;
    }
  }
  useEffect(() => {
    let stop = false,
      timer: number;
    async function update() {
      if (document.visibilityState !== 'hidden') await send();
      if (!stop) timer = window.setTimeout(update, state.current?.phase === 'play' ? 400 : 1300);
    }
    update();
    return () => {
      stop = true;
      clearTimeout(timer);
    };
  }, []);
  const m = r?.me,
    host = m?.id === r?.host,
    players: any[] = r?.people || [],
    play = r?.phase === 'play',
    lobby = r?.phase === 'lobby',
    vote = r?.phase === 'vote';
  const seconds = (time: number) => Math.max(0, Math.ceil((time - r.t) / 1000));
  const busyMove = m?.to >= 0;
  const near = players.filter((p) => p.at === m.at && p.to < 0 && p.id !== m.id);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(location.origin + '/oyunlar?oyun=amongkaps&room=' + r.code);
      notice('Davet bağlantısı kopyalandı');
    } catch {
      notice('Oda kodu ' + r.code);
    }
  };
  return (
    <section className="ak">
      <header>
        <button
          onClick={async () => {
            if (!m || (await send('leave'))) onExit();
          }}
        >
          ← {m ? 'Ayrıl' : 'Oyunlar'}
        </button>
        <b>
          AMONG <em>KAPS</em>
        </b>
        {m && <button onClick={copy}>⧉ {r.code}</button>}
      </header>
      {msg && <button onClick={() => notice('')}>{msg} ×</button>}
      {!m ? (
        <div className="akhome">
          <div>
            <small>YÜZEN İSTASYON / 01</small>
            <h1>
              Among <em>Kaps</em>
            </h1>
            <p>Görevleri tamamla. Sinyali kesen sızmacıyı bul. Kime güveneceğine iyi karar ver.</p>
            <div className="akrow">
              <button className="akmain" onClick={() => send('solo')}>
                Botlarla oyna
              </button>
              <button onClick={() => send('create')}>Oda kur</button>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                send('join', 0, code);
              }}
            >
              <input
                placeholder="Oda kodu"
                maxLength={6}
                value={code}
                onChange={(e) => join(e.target.value.toUpperCase())}
              />
              <button disabled={!r || !code}>Katıl</button>
            </form>
            <h3>Açık odalar</h3>
            {r?.rooms?.length ? (
              r.rooms.map((o: any) => (
                <button key={o.code} onClick={() => send('join', 0, o.code)}>
                  {o.name} · {o.count}/12 →
                </button>
              ))
            ) : (
              <p>{r ? 'Henüz açık oda yok.' : 'Bağlanıyor…'}</p>
            )}
          </div>
          <div className="akhero">
            <Owl skin={1} />
            <Owl skin={0} />
            <Owl skin={3} />
          </div>
        </div>
      ) : (
        <>
          {!play && (
            <div key={r.phase} className="akgrid akreveal">
              <article>
                <small>
                  {lobby
                    ? 'BEKLEME ODASI · ' + players.length + '/12'
                    : vote
                      ? 'TOPLANTI · ' + seconds(r.until) + ' sn'
                      : r.winner
                        ? 'MAÇ SONU'
                        : 'OYLAMA · ' + seconds(r.until)}
                </small>
                <h2>{lobby ? (host ? 'Ekibini kur' : 'Lider bekleniyor') : r.winner || r.message}</h2>
                {r.winner && <p>{r.message}</p>}
                {vote && (
                  <p>
                    {m.dead ? 'Elendin. Oylamayı izleyebilirsin.' : m.agent ? 'Sızmacısın.' : 'Ekiptensin.'}{' '}
                    {players.filter((p) => p.voted).length} oy verildi.
                  </p>
                )}
                {players.map((p) => (
                  <div className="akperson" key={p.id}>
                    <Owl skin={p.skin} />
                    <strong>
                      {p.id === r.host ? '♛ ' : ''}
                      {p.name}
                      {p.id === m.id ? ' (sen)' : ''}
                    </strong>
                    {lobby && host && p.id !== m.id && (
                      <>
                        {p.id > 0 && <button onClick={() => send('host', p.id)}>Lider yap</button>}
                        <button aria-label="Çıkar" onClick={() => send('kick', p.id)}>
                          ×
                        </button>
                      </>
                    )}
                    {!lobby &&
                      (p.dead ? (
                        'Elendi'
                      ) : vote ? (
                        <button disabled={m.dead || m.vote !== null} onClick={() => send('vote', p.id)}>
                          {m.vote === p.id ? 'Seçtin' : 'Oy ver'}
                          {p.voted ? ' ✓' : ''}
                        </button>
                      ) : null)}
                    {r.winner && (p.agent ? ' · Sızmacı' : ' · Ekip')}
                  </div>
                ))}
                {vote && !m.dead && (
                  <button disabled={m.vote !== null} onClick={() => send('vote', 0)}>
                    Pas geç
                  </button>
                )}
                {lobby && (
                  <>
                    <div className="akrow">
                      <h3>Görünüm</h3>
                      {colors.map((c, i) => (
                        <button
                          key={c}
                          aria-label={'Kostüm ' + (i + 1)}
                          style={{
                            background: c,
                            padding: 0,
                            width: 34,
                            borderColor:
                              players.find((p) => p.id === m.id)?.skin === i ? 'white' : 'transparent',
                          }}
                          onClick={() => send('skin', i)}
                        >
                          <Owl skin={i} />
                        </button>
                      ))}
                    </div>
                    {host && (
                      <div className="akrow">
                        <button disabled={players.length >= 12} onClick={() => send('add')}>
                          + Bot
                        </button>
                        <button onClick={() => send('public')}>
                          {r.public ? 'Açık oda · Gizle' : 'Özel oda · Herkese aç'}
                        </button>
                        <button className="akmain" onClick={() => send('start')}>
                          Başlat →
                        </button>
                      </div>
                    )}
                  </>
                )}
                {host && r.winner && (
                  <button className="akmain" onClick={() => send('again')}>
                    Lobiye dön
                  </button>
                )}
              </article>
              <article>
                {lobby && (
                  <>
                    <h3>Maç ayarları</h3>
                    {Object.entries(limits).map(([k, [lo, hi]]) => (
                      <label key={k}>
                        {labels[k]}
                        <input
                          type="range"
                          disabled={!host}
                          min={lo}
                          max={hi}
                          value={r.settings[k]}
                          onChange={(e) => send('setting', Number(e.target.value), k)}
                        />
                        {r.settings[k]}
                      </label>
                    ))}
                  </>
                )}
                {(lobby || vote) && (
                  <>
                    <h3>Oda sohbeti</h3>
                    <div className="aklog">
                      {r.chat.slice(-12).map((s: string, i: number) => (
                        <p key={i}>{s}</p>
                      ))}
                    </div>
                    {(!vote || !m.dead) && (
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          send('chat', 0, chat);
                          type('');
                        }}
                      >
                        <input
                          value={chat}
                          maxLength={150}
                          placeholder="Mesaj yaz"
                          onChange={(e) => type(e.target.value)}
                        />
                        <button>Gönder</button>
                      </form>
                    )}
                  </>
                )}
              </article>
            </div>
          )}
          {play && (
            <>
              <div className="akrow">
                <strong style={{ color: m.agent ? '#ff8b80' : '#70efd6' }}>
                  {m.dead ? 'Hayalet · ' : ''}
                  {m.agent ? 'Sızmacı' : 'Ekip'}
                </strong>
                <progress value={r.done} max={r.total} />
                {r.done}/{r.total}
                {r.issue >= 0 && (
                  <b className="akred">
                    {r.issue === 2
                      ? 'Elektrik kesildi'
                      : r.issue === 5
                        ? 'Görev ağı kesildi'
                        : 'Çekirdek · ' + seconds(r.until) + ' sn'}{' '}
                    → {nodes[r.issue][2]}
                  </b>
                )}
                {r.lock === 4 && 'Meydan girişi kilitli'}
              </div>
              <div className="akgrid akreveal">
                <article
                  className="akmap"
                  style={{ filter: r.issue === 2 && !m.agent && !m.dead ? 'brightness(.58)' : 'none' }}
                >
                  <svg viewBox="0 0 900 655" width="100%">
                    {paths.map(([a, b]) => (
                      <line
                        key={a + '-' + b}
                        x1={nodes[a][0]}
                        y1={nodes[a][1]}
                        x2={nodes[b][0]}
                        y2={nodes[b][1]}
                        stroke="#435c76"
                        strokeWidth="20"
                        strokeDasharray="8 4"
                      />
                    ))}
                    {nodes.map(([x, y, title, icon], i) => {
                      const can = !busyMove && neighbors(m.at).includes(i) && (m.dead || r.lock !== i);
                      return (
                        <g
                          key={i}
                          onClick={() => can && send('walk', i)}
                          style={{ cursor: can ? 'pointer' : 'default' }}
                        >
                          <rect
                            x={x - 108}
                            y={y - 70}
                            width="216"
                            height="155"
                            rx="33"
                            fill={i === m.at ? '#205567' : can ? '#293f63' : '#172943'}
                            stroke={
                              r.issue === i ? '#ff6f66' : i === m.at ? '#70efd6' : can ? '#839ebe' : '#334968'
                            }
                            strokeWidth="5"
                          />
                          <text
                            x={x}
                            y={y - 32}
                            textAnchor="middle"
                            fill={r.issue !== 5 && m.tasks.includes(i) ? '#ffcf6a' : 'white'}
                            fontSize="26"
                            fontWeight="700"
                          >
                            {icon} {title}
                            {r.issue !== 5 && m.tasks.includes(i) ? ' •' : ''}
                          </text>
                        </g>
                      );
                    })}
                    {players
                      .filter((p) => p.at >= 0)
                      .map((p) => {
                        const [x, y] = nodes[p.at],
                          dest = nodes[p.to] || nodes[p.at],
                          group = players.filter((q) => q.at === p.at && q.to === p.to),
                          i = group.indexOf(p),
                          size = group.length > 8 ? 32 : 45;
                        return (
                          <g
                            pointerEvents="none"
                            key={p.id}
                            style={{
                              transition: 'transform .38s linear',
                              transform:
                                'translate(' +
                                (x +
                                  (dest[0] - x) * p.progress +
                                  ((i % 4) - Math.min(3, group.length - 1) / 2) * 48) +
                                'px,' +
                                (y + (dest[1] - y) * p.progress + Math.floor(i / 4) * size) +
                                'px)',
                            }}
                          >
                            {p.body && p.id !== m.id ? (
                              <text fontSize="35" fill="#ff7068" x="-14" y="18">
                                ✖
                              </text>
                            ) : (
                              <svg
                                x={-size / 2}
                                y="-18"
                                width={size}
                                height={size}
                                opacity={p.dead ? 0.5 : 1}
                              >
                                <Owl skin={p.skin} />
                              </svg>
                            )}
                            {p.id === m.id && (
                              <circle
                                r={size / 2 + 3}
                                cy={size / 2 - 18}
                                stroke="white"
                                strokeWidth="3"
                                fill="none"
                              />
                            )}
                          </g>
                        );
                      })}
                  </svg>
                </article>
                <article>
                  <small>{busyMove ? 'YOLDA → ' + nodes[m.to][2] : nodes[m.at][2]}</small>
                  <p>
                    {m.dead
                      ? 'Elenmiş oyuncular oy veremez.'
                      : m.agent
                        ? 'Yalnız kalan ekibi avla. Köşeler arasında tünel kullan.'
                        : 'Sarı noktalı odalara git. Sinyal kaybını bildir.'}
                  </p>
                  <div className="akrow">
                    {neighbors(m.at).map((n) => (
                      <button
                        disabled={busyMove || (!m.dead && r.lock === n)}
                        key={n}
                        onClick={() => send('walk', n)}
                      >
                        → {nodes[n][2]}
                      </button>
                    ))}
                  </div>
                  {!busyMove && (
                    <>
                      <p>{near.map((x) => x.name + (x.body ? ' ✖' : x.agent ? ' ◆' : '')).join(' · ')}</p>
                      {!m.dead && (
                        <div className="akrow">
                          {near.some((p) => p.body) && (
                            <button className="akmain" onClick={() => send('report')}>
                              Bildir
                            </button>
                          )}
                          {r.issue === m.at && (
                            <button className="akmain" onClick={() => send('fix')}>
                              Onar
                            </button>
                          )}
                          {m.at === 4 && m.calls > 0 && (
                            <button disabled={r.issue >= 0} onClick={() => send('call')}>
                              Toplantı ({m.calls})
                            </button>
                          )}
                        </div>
                      )}
                      {!m.agent &&
                        m.tasks.includes(m.at) &&
                        r.issue !== 5 &&
                        (!m.puzzle.length ? (
                          <button className="akmain" onClick={() => send('task')}>
                            Görevi aç
                          </button>
                        ) : (
                          <>
                            <h3>{instructions[m.at]}</h3>
                            <div className="akrow">
                              {m.puzzle.map((n: number) => (
                                <button
                                  key={n}
                                  disabled={seq.includes(n)}
                                  onClick={() => {
                                    if (n !== patterns[m.at][seq.length]) {
                                      select([]);
                                      notice('Sıra yanlış, tekrar dene');
                                      return;
                                    }
                                    const v = [...seq, n];
                                    select(v);
                                    if (v.length === 6) send('solve', 0, v);
                                  }}
                                >
                                  {n}
                                </button>
                              ))}
                            </div>
                          </>
                        ))}
                      {m.agent && !m.dead && (
                        <>
                          {near
                            .filter((x) => !x.agent && !x.dead)
                            .map((x) => (
                              <button
                                className="akred"
                                key={x.id}
                                disabled={seconds(m.kill) > 0}
                                onClick={() => send('kill', x.id)}
                              >
                                Ele · {x.name} {seconds(m.kill) || ''}
                              </button>
                            ))}
                          <h3>Sabotaj {seconds(m.sabotage) || ''}</h3>
                          <div className="akrow">
                            {[2, 5, 7, -2].map((n, i) => (
                              <button
                                key={n}
                                disabled={r.issue >= 0 || seconds(m.sabotage) > 0}
                                onClick={() => send('sabotage', n)}
                              >
                                {['Elektrik', 'Telsiz', 'Çekirdek', 'Kapılar'][i]}
                              </button>
                            ))}
                          </div>
                          {[0, 2, 6, 8].includes(m.at) && (
                            <>
                              <h3>Tünel {seconds(m.jump) || ''}</h3>
                              {[0, 2, 6, 8]
                                .filter((n) => n !== m.at)
                                .map((n) => (
                                  <button
                                    key={n}
                                    disabled={seconds(m.jump) > 0}
                                    onClick={() => send('jump', n)}
                                  >
                                    {nodes[n][2]}
                                  </button>
                                ))}
                            </>
                          )}
                        </>
                      )}
                    </>
                  )}
                  {!m.agent && r.issue !== 5 && (
                    <p>Görevler · {m.tasks.map((i: number) => nodes[i][2]).join(', ') || 'Bitti'}</p>
                  )}
                </article>
              </div>
            </>
          )}
        </>
      )}
    </section>
  );
}
