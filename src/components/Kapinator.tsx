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
  responseFor,
  questions,
  choices,
  decide,
  samples,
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
};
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
  const [history, setHistory] = useState<Turn[]>([]);
  const [step, setStep] = useState<Step>();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const root = useRef<HTMLDivElement>(null);
  const guest =
    localStorage.getItem("lan_is_demo") === "true" ||
    /^(demo|mock)-/.test(localStorage.getItem("lan_token") || "");
  useEffect(() => {
    if (guest || mode !== "home" || busy) return;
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
  }, [mode, guest, busy]);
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
  };
  const move = (trial: boolean, turns: Turn[]) =>
    run(async () => {
      const result: Step = trial
        ? decide(samples, turns)
        : await request("play", { history: turns });
      setStep(result);
      setHistory(turns);
      setMode(trial ? "trial" : "real");
    });
  const register = () => {
    setName(state?.mine ?? "");
    setConsent(false);
    setValues(state?.answers ?? []);
    setPos(0);
    setMode("signup");
    setMessage("");
    setError("");
  };
  const profile = mode === "profile";
  const playing = mode === "trial" || mode === "real";
  const n = profile ? pos : step?.index;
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
              : profile && pos === questions.length
                ? "Profilin hazır."
                : step?.guess
                  ? step.guess.length === 1
                    ? "Bence bu kişi…"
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
                  {state ? state.total + " kişi kayıtlı" : "Deneme modu"}
                </>
              ) : playing ? (
                (mode === "trial" ? "DENEME" : "KAPINATÖR") +
                " · " +
                history.length +
                " yanıt"
              ) : profile ? (
                "TANITIM · " + pos + " / " + questions.length
              ) : (
                "KAPINATÖR"
              )}
            </div>
            {(profile || playing) && (
              <progress
                max={profile ? questions.length : 14}
                value={profile ? pos : history.length}
              />
            )}
            <h1 aria-live="polite">{text}</h1>
            {message && <p role="status">{message}</p>}
            {mode === "home" && (
              <>
                <p>
                  {ready
                    ? "Kendini tanıtan bir arkadaşını düşün. Soruları onun adına yanıtla, kim olduğunu bulayım."
                    : state
                      ? "Gerçek oyun iki farklı hesabın katılımıyla açılır. Şimdilik örnek kişilerle dene."
                      : "Örnek kişilerle hemen oynayabilirsin. Gerçek oyun için bağlı bir hesap gerekiyor."}
                </p>
                {ready && (
                  <button
                    className="kp-primary"
                    disabled={busy}
                    onClick={() => move(false, [])}
                  >
                    Arkadaşımı tahmin et <ChevronRight />
                  </button>
                )}
                {state?.open && (
                  <button
                    disabled={busy}
                    className={ready ? "" : "kp-primary"}
                    onClick={register}
                  >
                    {state.mine
                      ? "Tanıtımımı düzenle"
                      : "Kendini Kapinatör’e tanıt"}{" "}
                    <ChevronRight />
                  </button>
                )}
                {state && !state.open && <p>Yeni tanıtımlar şu an kapalı.</p>}
                <details open={!ready}>
                  <summary>Deneme modu · 4 örnek kişi</summary>
                  <p>
                    Birini seç ve aşağıdaki ipuçlarına göre yanıtla. Emin
                    değilsen “Bilmiyorum” de.
                  </p>
                  <div className="kp-samples">
                    {samples.map((p) => (
                      <details key={p.name}>
                        <summary>{p.name}</summary>
                        <ul>
                          {questions.map((q, i) => (
                            <li key={q}>
                              {q} <b>{choices[p.answers[i]]}</b>
                            </li>
                          ))}
                        </ul>
                      </details>
                    ))}
                  </div>
                  <button disabled={busy} onClick={() => move(true, [])}>
                    Deneme oyna <ChevronRight />
                  </button>
                </details>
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
                  {questions.length} kısa soru soracağım. Kendin için cevap ver.
                  En az 8 soruda bir tercih belirt. Adres, telefon veya soyadını
                  yazma.
                </p>
                <label className="kp-check">
                  <input
                    type="checkbox"
                    required
                    checked={consent}
                    onChange={(e) => setConsent(e.target.checked)}
                  />
                  Adımın diğer oyunculara tahmin olarak gösterilmesini ve
                  yanıtlarımın oyun için saklanmasını kabul ediyorum. Kaydımı
                  silebilirim.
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
                      setState(await request("profile", undefined, "DELETE"));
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
              n < questions.length && (
                <>
                  <p>
                    {profile
                      ? "Bu soru senin için."
                      : step?.remaining +
                        " olası kişi · Aklındaki kişiyi düşün."}
                  </p>
                  {mode === "trial" && (
                    <details>
                      <summary>Örnek kişilerin bu soruya yanıtları</summary>
                      {samples.map((p) => (
                        <p key={p.name}>
                          {p.name} · {choices[responseFor(p, n)]}
                        </p>
                      ))}
                    </details>
                  )}
                  <div className="kp-answers">
                    {[4, 0, 3, 1, 2].map((value) => (
                      <button
                        key={value}
                        disabled={busy}
                        aria-pressed={profile && values[pos] === value}
                        onClick={() => {
                          if (profile) {
                            const next = [...values];
                            next[pos] = value;
                            setValues(next);
                            setPos(pos + 1);
                          } else
                            void move(mode === "trial", [
                              ...history,
                              { index: n, value },
                            ]);
                        }}
                      >
                        {choices[value]}
                      </button>
                    ))}
                  </div>
                </>
              )}
            {profile && pos === questions.length && (
              <>
                <p>
                  {name} · {values.filter((v) => v !== 2).length} belirgin
                  yanıt.{" "}
                  {values.filter((v) => v !== 2).length < 8
                    ? "Kaydetmek için en az 8 belirgin yanıt ver."
                    : ""}
                </p>
                <button
                  className="kp-primary"
                  disabled={
                    busy || !consent || values.filter((v) => v !== 2).length < 8
                  }
                  onClick={() =>
                    run(async () => {
                      setState(
                        await request("profile", {
                          name,
                          answers: values,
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
                      onClick={() => setMode("win")}
                    >
                      Doğru bildin
                    </button>
                    <button onClick={() => setMode("miss")}>Bilemedin</button>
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
                onClick={() => move(mode === "trial", history.slice(0, -1))}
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
