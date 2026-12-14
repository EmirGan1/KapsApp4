import React, { useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  ChevronRight,
  RefreshCw,
  Undo2,
  Users,
  Settings2,
  Sparkles,
  Trash2,
} from "lucide-react";
import { getApiUrl, getAuthHeaders } from "../utils/api";
import {
  gameQuestions,
  questions,
  choices,
  decide,
  initialProfileOrder,
  normalizeProfileAnswers,
  nextProfileQuestions,
  PROFILE_LIMIT,
  MAX_GAME_TURNS,
  newEvidence,
  type Rejection,
  type Person,
  type Step,
  type Turn,
} from "../shared/kapinator";
import art from "../assets/ugurDrawAssets.json";
import "./Kapinator.css";

type Status = {
  owner: boolean;
  open: boolean;
  total: number;
  mine: string | null;
  answers: number[] | null;
  pending?: Turn[];
};
// Trial data is browser-local and never sent to the production API.
const DEMO_KEY = "kapinator-demo-profiles-v3";
const DEMO_ACTIVE_KEY = "kapinator-demo-active-v3";
const DEMO_PENDING = "kapinator-demo-pending-v3";
function localPending(): Record<string, Turn[]> {
  try { return Object.assign(Object.create(null), JSON.parse(localStorage.getItem(DEMO_PENDING) || "{}")); } catch { return Object.create(null); }
}
function queueLocal(person: Person, turns: Turn[]) {
  const pending = localPending(), list = pending[person.name] || [];
  const added = newEvidence(person,turns).filter(t => !list.some(x => x.index === t.index));
  pending[person.name] = [...list,...added];
  localStorage.setItem(DEMO_PENDING,JSON.stringify(pending));
  return added.length;
}
function reviewLocal(name: string, index: number, accept: boolean) {
  const pending = localPending(), list = pending[name] || [], item = list.find(x => x.index === index);
  if (!item) return;
  if (accept) localStorage.setItem(DEMO_KEY,JSON.stringify(demoPeople().map(p => {
    if (p.name === name && p.answers[index] === -1) p.answers[index] = item.value;
    return p;
  })));
  pending[name] = list.filter(x => x.index !== index);
  localStorage.setItem(DEMO_PENDING,JSON.stringify(pending));
}
function removeLocalPending(name: string) {
  const pending = localPending();
  delete pending[name];
  localStorage.setItem(DEMO_PENDING,JSON.stringify(pending));
}
function demoPeople(): Person[] {
  try {
    const raw = JSON.parse(localStorage.getItem(DEMO_KEY) || "[]");
    return Array.isArray(raw)
      ? raw.filter(p => p && typeof p.name === "string" && Array.isArray(p.answers))
          .map(p => ({ name: p.name, answers: normalizeProfileAnswers(p.answers) }))
      : [];
  } catch { return []; }
}
function demoStatus(): Status {
  const people = demoPeople();
  const mine = people.find(p => p.name === localStorage.getItem(DEMO_ACTIVE_KEY));
  return { owner: false, open: true, total: people.length, mine: mine?.name ?? null, answers: mine?.answers ?? null, pending: mine ? localPending()[mine.name] || [] : [] };
}
function saveDemoProfile(name: string, answers: number[], editing: string | null) {
  const people = demoPeople();
  const clean = name.normalize("NFC").trim().replace(/ +/g, " ");
  if (!/^[\p{L}\p{N}][\p{L}\p{M}\p{N} ._-]{1,23}$/u.test(clean)) throw Error("2–24 karakterlik bir takma ad seç.");
  const others = people.filter(p => p.name !== editing);
  if (others.some(p => p.name.toLocaleLowerCase("tr") === clean.toLocaleLowerCase("tr")))
    throw Error("Bu deneme adı kullanımda.");
  if (others.length >= 100) throw Error("Bu tarayıcıda en fazla 100 deneme profili tutulabilir.");
  const previous = people.find(p => p.name === editing);
  const merged = answers.map((v,i) => v === -1 ? previous?.answers[i] ?? -1 : v);
  if (editing && editing !== clean) removeLocalPending(editing);
  localStorage.setItem(DEMO_KEY, JSON.stringify([...others, { name: clean, answers: merged }]));
  localStorage.setItem(DEMO_ACTIVE_KEY, clean);
  return demoStatus();
}
async function request(
  path: string,
  body?: object,
  method = body ? "POST" : "GET",
) {
  const response = await fetch(getApiUrl("/api/kapinator/" + path), {
    method,
    headers: getAuthHeaders({ "Content-Type": "application/json" }),
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(12000),
  });
  const result = await response.json().catch(() => null);
  if (!response.ok || !result)
    throw Error(result?.error || "Bağlantı kurulamadı. Tekrar dene.");
  return result;
}
function Ugur({ happy }: { happy: boolean }) {
  const [x, y, w, h] = art.head.box;
  const layer = (box: number[], src: string) => (
    <image x={box[0]} y={box[1]} width={box[2]} height={box[3]} href={src} />
  );
  return (
    <svg
      className="kp-face"
      role="img"
      aria-label="Uğur"
      viewBox={[x, y, w, h].join(" ")}
    >
      {layer(art.head.box, art.head.src)}
      {layer(
        art.mouth.box,
        art.mouth.frames[happy ? art.mouth.frames.length - 1 : 0],
      )}
      {layer(art.eye.box, art.eye.frames[happy ? 4 : 0])}
    </svg>
  );
}
export default function Kapinator({ onBack }: { onBack: () => void }) {
  const [mode, setMode] = useState<
    "home" | "signup" | "profile" | "trial" | "real" | "remove" | "win" | "miss"
  >("home");
  const [state, setState] = useState<Status>();
  const [name, setName] = useState("");
  const [consent, setConsent] = useState(false);
  const [values, setValues] = useState<number[]>([]);
  const [pos, setPos] = useState(0);
  const [order, setOrder] = useState<number[]>([]);
  const [trialMode, setTrialMode] = useState(false);
  const [editingDemo, setEditingDemo] = useState<string | null>(null);
  const [history, setHistory] = useState<Turn[]>([]);
  const [rejected, setRejected] = useState<Rejection[]>([]);
  const [step, setStep] = useState<Step>();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const root = useRef<HTMLDivElement>(null);
  const gameSeed = useRef(0);
  const guest =
    localStorage.getItem("lan_is_demo") === "true" ||
    /^(demo|mock)-/.test(localStorage.getItem("lan_token") || "");
  const localMode = guest || trialMode;
  useEffect(() => {
    if (mode !== "home" || busy) return;
    if (localMode) {
      setState(demoStatus());
      const sync = () => setState(demoStatus());
      window.addEventListener("storage", sync);
      return () => window.removeEventListener("storage", sync);
    }
    setState(undefined);
    let live = true;
    const poll = async () => {
      try {
        const data = await request("status");
        if (live) setState(data);
      } catch {
        if (live) setState(undefined);
      }
    };
    void poll();
    const t = setInterval(() => {
      if (!document.hidden && root.current?.getClientRects().length)
        void poll();
    }, 10000);
    return () => {
      live = false;
      clearInterval(t);
    };
  }, [mode, localMode, busy]);
  useEffect(() => {
    root.current?.scrollTo(0, 0);
  }, [mode]);
  const run = async (fn: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await fn();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Tekrar dene.");
    } finally {
      setBusy(false);
    }
  };
  const home = () => {
    setMode("home");
    setMessage("");
    setError("");
    setStep(undefined);
    setHistory([]);
    setRejected([]);
  };
  const move = (trial: boolean, turns: Turn[], excluded: Rejection[] = rejected) =>
    run(async () => {
      const result: Step = trial
        ? decide(demoPeople(), turns, excluded, gameSeed.current)
        : await request("play", { history: turns, rejected: excluded, seed:gameSeed.current });
      setRejected(excluded);
      setStep(result);
      setHistory(turns);
      setMode(trial ? "trial" : "real");
    });
  const confirmGuess = () => run(async () => {
    const target = step?.guess?.[0];
    if (!target) return;
    let queued = 0;
    if (mode === "trial") {
      const person = demoPeople().find(p => p.name === target);
      if (person) queued = queueLocal(person,history);
    } else queued = (await request("confirm", {name:target,confirmed:true,history,rejected,seed:gameSeed.current})).queued;
    setMode("win");
    setMessage(queued ? "Yeni yanıtları profil sahibinin onayına gönderdim." : "Tahminin için teşekkürler!");
  });
  const register = (fresh = false) => {
    const prior = normalizeProfileAnswers(fresh ? [] : state?.answers);
    setName(fresh ? "" : state?.mine ?? "");
    setEditingDemo(fresh ? null : state?.mine ?? null);
    setConsent(false);
    setValues(prior);
    setOrder(initialProfileOrder(prior));
    setPos(0);
    setMode("signup");
    setMessage("");
    setError("");
  };
  const profile = mode === "profile";
  const playing = mode === "trial" || mode === "real";
  const n = profile ? order[pos] : step?.index;
  const answeredCount = order.filter(i => values[i] >= 0 && values[i] !== 2).length;
  const answerProfile = (index: number, value: number) => {
    const next = [...values];
    next[index] = value;
    if (pos + 1 === order.length && order.length < PROFILE_LIMIT) {
      void run(async () => {
        const indices: number[] = localMode
          ? nextProfileQuestions(demoPeople().filter(p => p.name !== editingDemo), next, order)
          : (await request("profile/questions", { answers: next, selected: order })).indices;
        if (!Array.isArray(indices) || !indices.length ||
          indices.some(i => !Number.isInteger(i) || i < 0 || i >= questions.length || order.includes(i)) ||
          new Set(indices).size !== indices.length || order.length + indices.length > PROFILE_LIMIT)
          throw Error("Yeni sorular hazırlanamadı. Tekrar dene.");
        setOrder([...order, ...indices]);
        setValues(next);
        setPos(pos + 1);
      });
    } else {
      setValues(next);
      setPos(pos + 1);
    }
  };
  const ready = (state?.total ?? 0) >= 2;
  const text =
    mode === "home"
      ? "Aklından birini tut."
      : mode === "signup"
        ? "Seni nasıl tanıyayım?"
        : mode === "remove"
          ? "Kaydını silelim mi?"
          : mode === "win"
            ? "Bildim!"
            : mode === "miss"
              ? "Beni şaşırttın!"
              : profile && pos === PROFILE_LIMIT
                ? "Profilin hazır."
                : step?.guess
                  ? step.guess.length === 1
                    ? "Doğru bildim mi?"
                    : step.guess.length
                      ? "Birkaç kişi arasında kaldım."
                      : "Biraz daha ipucu lazım."
                  : gameQuestions[n ?? 0];
  return (
    <div className="kp" ref={root}>
      <div className="kp-wrap">
        <header>
          <button disabled={busy} onClick={mode === "home" ? onBack : home}>
            <ArrowLeft size={17} />
            {mode === "home" ? "Oyun Merkezi" : "Ana menü"}
          </button>
          <b>
            <Sparkles size={18} /> Kapinatör
          </b>
        </header>
        <main>
          <aside>
            <div className="kp-orbit">
              <Ugur
                happy={
                  mode === "home" || mode === "win" || !!step?.guess?.length
                }
              />
            </div>
            <div>
              <small>TAHMİNCİN</small>
              <strong>Uğur</strong>
            </div>
          </aside>
          <section>
            <div className="kp-tag">
              {mode === "home" ? (
                <>
                  <Users size={15} />
                  {localMode ? "Deneme · " + (state?.total ?? 0) + " yerel profil" : state ? state.total + " kişi kayıtlı" : "Bağlanıyor…"}
                </>
              ) : playing ? (
                (mode === "trial" ? "DENEME" : "KAPINATÖR") +
                " · " +
                history.length +
                " yanıt"
              ) : profile ? (
                "TANITIM · " + pos + " / " + PROFILE_LIMIT
              ) : (
                "KAPINATÖR"
              )}
            </div>
            {(profile || playing) && (
              <progress
                max={profile ? PROFILE_LIMIT : MAX_GAME_TURNS}
                value={profile ? pos : history.length}
              />
            )}
            <h1 aria-live="polite">{text}</h1>
            {message && <p role="status">{message}</p>}
            {mode === "home" && (
              <>
                <p>
                  {localMode
                    ? "Deneme profilleri yalnızca bu tarayıcıda saklanır. Gerçek kişiler kendi tanıtımlarını tamamlayınca tahmin yapabilirim."
                    : ready
                      ? "Kendini tanıtan bir arkadaşını düşün. Soruları onun adına yanıtla, kim olduğunu bulayım."
                      : "Oyun, en az iki gerçek oyuncu kendini tanıttığında açılır."}
                </p>
                {ready && (
                  <button
                    className="kp-primary"
                    disabled={busy}
                    onClick={() => {
                      gameSeed.current = Math.floor(Math.random() * 4294967296);
                      void move(localMode, [], []);
                    }}
                  >
                    Arkadaşımı tahmin et <ChevronRight />
                  </button>
                )}
                {localMode && !!state?.total && (
                  <label> Kendi deneme profilin
                    <select value={state?.mine || ""} onChange={e => {
                      localStorage.setItem(DEMO_ACTIVE_KEY,e.target.value);
                      setState(demoStatus());
                    }}>
                      <option value="" disabled>Profil seç</option>
                      {demoPeople().map(p => <option key={p.name} value={p.name}>{p.name}</option>)}
                    </select>
                  </label>
                )}
                {!!state?.pending?.length && (
                  <details>
                    <summary>Yeni yanıt önerileri ({state.pending.length})</summary>
                    <p>Diğer oyuncuların önerilerini yalnızca doğruysa onayla. Mevcut yanıtların değişmez.</p>
                    {state.pending.map(t => <div key={t.index}>
                      <p>{questions[t.index]} — {choices[t.value]}</p>
                      <button disabled={busy} onClick={() => run(async () => {
                        if (localMode && state.mine) { reviewLocal(state.mine,t.index,true); setState(demoStatus()); }
                        else setState(await request("review",{index:t.index,accept:true}));
                      })}>Onayla</button>
                      <button disabled={busy} onClick={() => run(async () => {
                        if (localMode && state.mine) { reviewLocal(state.mine,t.index,false); setState(demoStatus()); }
                        else setState(await request("review",{index:t.index,accept:false}));
                      })}>Reddet</button>
                    </div>)}
                  </details>
                )}
                {state?.open && (
                  <button
                    disabled={busy}
                    className={ready ? "" : "kp-primary"}
                    onClick={() => register()}
                  >
                    {state.mine
                      ? "Tanıtımımı düzenle"
                      : "Kendini Kapinatör’e tanıt"}{" "}
                    <ChevronRight />
                  </button>
                )}
                {state && !state.open && <p>Yeni tanıtımlar şu an kapalı.</p>}
                {localMode && state?.mine && (
                  <button disabled={busy} onClick={() => register(true)}>
                    Başka bir deneme profili ekle <ChevronRight />
                  </button>
                )}
                {!guest && (
                  <button disabled={busy} className="kp-quiet" onClick={() => {
                    setState(undefined);
                    setTrialMode(!trialMode);
                    setError("");
                    setMessage("");
                  }}>
                    {trialMode ? "Gerçek oyuna dön" : "Deneme moduna geç"}
                  </button>
                )}
                {localMode && !!state?.total && (
                  <button className="kp-quiet" disabled={busy} onClick={() => {
                    if (!window.confirm("Bu tarayıcıdaki tüm Kapinatör deneme profilleri silinsin mi?")) return;
                    localStorage.removeItem(DEMO_KEY);
                    localStorage.removeItem(DEMO_ACTIVE_KEY);
                    localStorage.removeItem(DEMO_PENDING);
                    setState(demoStatus());
                  }}>
                    <Trash2 size={16} /> Yerel deneme kayıtlarını temizle
                  </button>
                )}
                {state?.mine && (
                  <button
                    className="kp-quiet"
                    onClick={() => setMode("remove")}
                  >
                    <Trash2 size={16} /> {state.mine} kaydımı sil
                  </button>
                )}
                {state?.owner && (
                  <button
                    disabled={busy}
                    className="kp-quiet"
                    onClick={() =>
                      run(async () => {
                        setState(
                          await request("settings", { open: !state.open }),
                        );
                        setMessage(
                          state.open ? "Tanıtım kapatıldı." : "Tanıtım açıldı.",
                        );
                      })
                    }
                  >
                    <Settings2 size={17} /> Emirgan · Tanıtımı{" "}
                    {state.open ? "kapat" : "aç"}
                  </button>
                )}
              </>
            )}
            {mode === "signup" && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  setMode("profile");
                }}
              >
                <label>
                  Adın veya takma adın
                  <input
                    autoComplete="off"
                    required
                    minLength={2}
                    maxLength={24}
                    pattern={String.raw`[\p{L}\p{N}][\p{L}\p{M}\p{N} ._\-]{1,23}`}
                    title="Harf veya rakamla başla. Boşluk, nokta, alt çizgi ve kısa çizgi kullanabilirsin."
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Örn. Deniz"
                  />
                </label>
                <p>
                  {PROFILE_LIMIT} kısa soru soracağım. Son soruları önceki yanıtlarına göre seçerim. Kendin için cevap ver.
                  En az 8 soruda belirgin yanıt ver. Bilmediğin veya paylaşmak istemediğin soruları geç. Adres, telefon veya soyadını
                  yazma.
                </p>
                <label className="kp-check">
                  <input
                    type="checkbox"
                    required
                    checked={consent}
                    onChange={(e) => setConsent(e.target.checked)}
                  />
                  {localMode
                    ? "Kendi takma adımın ve yanıtlarımın bu tarayıcıda saklanmasını kabul ediyorum. Yeni önerileri kendim onaylayabilirim."
                    : "Takma adımın ve yanıtlarımın tahmin oyunu için saklanmasını kabul ediyorum. Diğer oyuncuların önerileri ancak ben onaylarsam profilime eklenir. Kaydımı silebilirim."}
                </label>
                <button
                  disabled={!consent || name.trim().length < 2}
                  className="kp-primary"
                >
                  Sorulara geç <ChevronRight />
                </button>
              </form>
            )}
            {mode === "remove" && (
              <>
                <p>
                  Adın ve yanıtların kalıcı olarak silinecek. Kayıt sayısı
                  ikinin altına düşerse gerçek oyun beklemeye geçer.
                </p>
                <button
                  disabled={busy}
                  onClick={() =>
                    run(async () => {
                      if (localMode) {
                        localStorage.setItem(DEMO_KEY, JSON.stringify(demoPeople().filter(p => p.name !== state?.mine)));
                        localStorage.removeItem(DEMO_ACTIVE_KEY);
                        if (state?.mine) removeLocalPending(state.mine);
                        setState(demoStatus());
                      } else setState(await request("profile", undefined, "DELETE"));
                      setName("");
                      setValues([]);
                      home();
                      setMessage("Kaydın silindi.");
                    })
                  }
                >
                  Evet, kaydımı sil
                </button>
              </>
            )}
            {(profile || playing) &&
              n !== undefined &&
              n < gameQuestions.length && (
                <>
                  <p>
                    {profile
                      ? "Bu soru senin için."
                      : step?.remaining +
                        " olası kişi · Aklındaki kişiyi düşün."}
                  </p>
                  <div className="kp-answers">
                    {[4, 0, 3, 1, 2].map((value) => (
                      <button
                        key={value}
                        disabled={busy}
                        aria-pressed={profile && values[n] === value}
                        onClick={() => {
                          if (profile) {
                            answerProfile(n, value);
                          } else
                            void move(mode === "trial", [
                              ...history,
                              { index: n, value },
                            ]);
                        }}
                      >
                        {profile && value === 2 ? "Bilmiyorum / paylaşmak istemiyorum" : choices[value]}
                      </button>
                    ))}
                  </div>
                </>
              )}
            {profile && pos === PROFILE_LIMIT && (
              <>
                <p>
                  {name} · {answeredCount} belirgin
                  yanıt.{" "}
                  {answeredCount < 8
                    ? "Kaydetmek için en az 8 belirgin yanıt ver."
                    : ""}
                </p>
                <button
                  className="kp-primary"
                  disabled={
                    busy || !consent || answeredCount < 8
                  }
                  onClick={() =>
                    run(async () => {
                      const submitted = questions.map((_,i) => order.includes(i) ? values[i] : -1);
                      if (localMode) setState(saveDemoProfile(name, submitted, editingDemo));
                      else setState(
                        await request("profile", {
                          name,
                          answers: submitted,
                          consent,
                        }),
                      );
                      home();
                      setMessage(
                        "Kaydın hazır. Artık seni de tahmin edebilirim.",
                      );
                    })
                  }
                >
                  Tanıtımımı kaydet
                </button>
                <button
                  onClick={() => {
                    setPos(0);
                    setMode("signup");
                    setError("");
                  }}
                >
                  Adı ve yanıtları gözden geçir
                </button>
              </>
            )}
            {playing && step?.guess && (
              <>
                {!!step.guess.length && (
                  <>
                    <h2>{step.guess.join(" veya ")}</h2>
                    <button
                      className="kp-primary"
                      disabled={busy}
                      onClick={confirmGuess}
                    >
                      Evet, doğru bildin
                    </button>
                    <button disabled={busy} onClick={() => move(mode === "trial",history,[...rejected,{name:step.guess![0],at:history.length}])}>Hayır, sorulara devam et</button>
                  </>
                )}
                {!step.guess.length && (
                  <p>
                    Yanıtlar adayları ayırmaya yetmedi. Geri dönüp bir yanıtını
                    değiştirebilir veya başka biriyle deneyebilirsin.
                  </p>
                )}
              </>
            )}
            {playing && !!history.length && (
              <button
                disabled={busy}
                className="kp-quiet"
                onClick={() => move(mode === "trial", history.slice(0, -1), rejected.filter(r => r.at < history.length - 1))}
              >
                <Undo2 size={16} /> Son yanıtı değiştir
              </button>
            )}
            {profile && (
              <button
                className="kp-quiet"
                disabled={busy}
                onClick={() => {
                  setError("");
                  if (pos) setPos(pos - 1);
                  else setMode("signup");
                }}
              >
                <Undo2 size={16} /> Geri
              </button>
            )}
            {(mode === "win" || mode === "miss") && (
              <button className="kp-primary" onClick={home}>
                <RefreshCw size={17} /> Yeniden oyna
              </button>
            )}
            {busy && <p role="status">Bir saniye…</p>}
            {error && <p role="alert">{error}</p>}
          </section>
        </main>
      </div>
    </div>
  );
}
