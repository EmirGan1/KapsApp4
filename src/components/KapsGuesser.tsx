import {
  routeCoordinates,
  stepMetres,
  destinations,
  clickHeading,
  type Travel,
} from "./guesserNavigation";
import { useState, useEffect, useRef } from "react";
import { useLocation } from "react-router-dom";
import type { Socket } from "socket.io-client";
import {
  Compass,
  Globe2,
  MapPinned,
  Trophy,
  RotateCcw,
  ArrowLeft,
  ChevronUp,
  ChevronDown,
  Users,
  Copy,
  Timer,
} from "lucide-react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import "mapillary-js/dist/mapillary.css";
import { getApiUrl, getAuthHeaders } from "../utils/api";
import { InvitePlayer } from "./ActivityInvites";
import "./guesser.css";

type Pin = [number, number];
type Player = {
  id: number;
  name: string;
  total: number;
  ready: boolean;
  guess?: Pin;
  km?: number;
  points?: number;
  left?: boolean;
  delta?: number;
};
type Game = {
  publicId?: string;
  loading?: boolean;
  code: string;
  players: Player[];
  host: number;
  me: number;
  solo: boolean;
  ranked: boolean;
  move: boolean;
  seconds: number;
  capacity: number;
  region: string;
  round: number;
  rounds: number;
  phase: "lobby" | "play" | "result" | "end";
  until: number;
  now: number;
  answer?: Pin;
  image: string;
  token: string;
};
type Stats = { rating: number; games: number; username: string };
type OpenRoom = Pick<
  Game,
  "capacity" | "ranked" | "move" | "region" | "rounds" | "seconds"
> & { publicId: string; count: number; hostName: string };
type Home = {
  rooms?: OpenRoom[];
  counts: Record<string, number>;
  leaders: Stats[];
  stats?: Stats;
  active?: string;
  configured: boolean;
  canConfigure: boolean;
};
const tier = (n: number) =>
  n >= 1400
    ? "Efsane"
    : n >= 1250
      ? "Usta"
      : n >= 1150
        ? "Elmas"
        : n >= 1050
          ? "Altın"
          : n >= 950
            ? "Gümüş"
            : "Bronz";
const regionName = (r: string) =>
  r === "Kuzey" || r === "Güney" ? r + " Amerika" : r;
async function api(op: string, data: object = {}) {
  const response = await fetch(getApiUrl("/api/guesser"), {
    method: "POST",
    headers: getAuthHeaders({ "Content-Type": "application/json" }),
    body: JSON.stringify({ op, ...data }),
    signal: AbortSignal.timeout(10000),
  });
  const value = await response.json().catch(() => null);
  if (!response.ok || !value)
    throw Error(value?.error || "Oturumunu ve bağlantını kontrol et.");
  return value;
}
function Street({ game: g, onLoad }: { game: Game; onLoad: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [retry, reset] = useState(0),
    [status, set] = useState("Sokak yükleniyor…");
  const [moving, busy] = useState(false);
  const [step, speed] = useState(() => {
    const value = Number(sessionStorage.getItem("kg-step"));
    return [1, 5, 10].includes(value) ? value : 5;
  });
  const stride = useRef(step);
  const navigate =
    useRef<(direction: Travel | "home" | "ahead" | "behind") => void>(null);
  const gesture = useRef<{
    x: number;
    y: number;
    id: number;
    time: number;
  } | null>(null);
  useEffect(() => {
    const geo = routeCoordinates(g.token);
    let disposed = false,
      viewer: import("mapillary-js").Viewer | undefined,
      locked = false;
    let notice: ReturnType<typeof setTimeout>;
    set("Sokak yükleniyor…");
    busy(false);
    const timeout = setTimeout(
      () => set("Görüntü gecikti. Başlangıca dönerek tekrar dene."),
      18000,
    );
    const hint = (message: string) => {
      if (disposed) return;
      clearTimeout(notice);
      set(message);
      notice = setTimeout(() => set(""), 2500);
    };
    import("mapillary-js")
      .then(async ({ Viewer, GraphDataProvider, TransitionMode }) => {
        if (disposed) return;
        class Routes extends GraphDataProvider {
          routes = new Map<
            string,
            Promise<import("mapillary-js").SequenceContract>
          >();
          override getSequence(id: string) {
            const cached = this.routes.get(id);
            if (cached) return cached;
            if (this.routes.size >= 6)
              this.routes.delete(this.routes.keys().next().value!);
            const route = super.getSequence(id).catch((e) => {
              this.routes.delete(id);
              throw e;
            });
            this.routes.set(id, route);
            return route;
          }
        }
        const provider = new Routes({ accessToken: g.token });
        const v = (viewer = new Viewer({
          container: ref.current!,
          dataProvider: provider,
          transitionMode: TransitionMode.Instantaneous,
          component: {
            cover: false,
            direction: false,
            sequence: false,
            keyboard: false,
            attribution: true,
          },
        }));
        let latestImage = "";
        const prepare = (frame: import("mapillary-js").Image) => {
          if (
            !g.move ||
            !frame?.sequenceId ||
            disposed ||
            frame.id === latestImage
          )
            return;
          latestImage = frame.id;
          void provider
            .getSequence(frame.sequenceId)
            .then((route) => {
              if (!disposed && latestImage === frame.id)
                return geo.warm(route.image_ids, frame.id);
            })
            .catch(() => {});
        };
        if (g.move) v.on("image", (event) => prepare(event.image));
        const initial = await v.moveTo(g.image);
        if (disposed) return;
        prepare(initial);
        clearTimeout(timeout);
        set("");
        onLoad();
        if (!g.move) return;
        navigate.current = async (travel) => {
          if (disposed || locked) return;
          locked = true;
          busy(true);
          clearTimeout(notice);
          set("");
          try {
            if (travel === "home") {
              prepare(await v.moveTo(g.image));
              return;
            }
            const frame = await v.getImage();
            const route = frame.sequenceId
              ? await provider.getSequence(frame.sequenceId).catch(() => null)
              : null;
            if (disposed) return;
            let direction: Travel;
            if (travel === "ahead" || travel === "behind")
              direction =
                ((await v.getBearing()) + (travel === "behind" ? 180 : 0)) %
                360;
            else if (typeof travel === "number") {
              const [bearing, fov] = await Promise.all([
                v.getBearing(),
                v.getFieldOfView(),
              ]);
              const box = ref.current?.getBoundingClientRect();
              if (!box) return;
              direction = clickHeading(
                bearing,
                fov,
                travel - box.left,
                box.width,
                box.height,
              );
            } else direction = travel;
            const targets = destinations(
              frame,
              route?.image_ids ?? [],
              direction,
              stride.current,
              geo.points,
            );
            if (!targets.length) {
              hint("Bu yönde bağlantı yok. Diğer yönü dene.");
              return;
            }
            for (const id of targets) {
              if (disposed) return;
              try {
                prepare(await v.moveTo(id));
                return;
              } catch {
                /* Try a closer available frame. */
              }
            }
            hint("Sokak yüklenemedi. Tekrar dene.");
          } catch {
            hint("Geçiş yapılamadı. Tekrar dene.");
          } finally {
            locked = false;
            if (!disposed) busy(false);
          }
        };
      })
      .catch(() => {
        if (disposed) return;
        clearTimeout(timeout);
        if (!retry) {
          reset(1);
          return;
        }
        set("Görüntü açılamadı. WebGL ve bağlantını kontrol et.");
      });
    const key = (e: KeyboardEvent) => {
      if (
        !g.move ||
        e.altKey ||
        e.ctrlKey ||
        e.metaKey ||
        (e.target as HTMLElement)?.closest(
          "input,select,textarea,.kg-dock,[contenteditable=true]",
        )
      )
        return;
      if (["ArrowUp", "ArrowDown", "w", "s"].includes(e.key)) {
        e.preventDefault();
        navigate.current?.(
          e.key === "ArrowUp" || e.key === "w" ? "ahead" : "behind",
        );
      }
    };
    window.addEventListener("keydown", key);
    return () => {
      disposed = true;
      geo.dispose();
      clearTimeout(timeout);
      clearTimeout(notice);
      navigate.current = null;
      window.removeEventListener("keydown", key);
      viewer?.remove();
    };
  }, [g.image, g.move, retry]);
  return (
    <>
      <div
        className="kg-street"
        ref={ref}
        onPointerDownCapture={(e) => {
          gesture.current =
            g.move &&
            e.isPrimary &&
            e.button === 0 &&
            !(e.target as HTMLElement).closest(
              "button,a,input,.mapillary-zoom-container,.mapillary-bearing-container,.mapillary-attribution-container",
            )
              ? {
                  x: e.clientX,
                  y: e.clientY,
                  id: e.pointerId,
                  time: e.timeStamp,
                }
              : null;
        }}
        onPointerMoveCapture={(e) => {
          const start = gesture.current;
          if (start && Math.hypot(start.x - e.clientX, start.y - e.clientY) > 8)
            gesture.current = null;
        }}
        onPointerCancelCapture={() => (gesture.current = null)}
        onPointerUpCapture={(e) => {
          const start = gesture.current;
          gesture.current = null;
          if (
            start &&
            e.pointerId === start.id &&
            e.timeStamp - start.time < 450 &&
            Math.hypot(start.x - e.clientX, start.y - e.clientY) <= 8
          )
            navigate.current?.(e.clientX);
        }}
      />
      {g.move && (
        <div className="kg-ground" aria-label="Sokak yönleri">
          <button
            type="button"
            aria-label="Baktığın yöne ilerle"
            title="Baktığın yöne ilerle"
            disabled={moving || !!status}
            onClick={() => navigate.current?.("ahead")}
          >
            <ChevronUp size={36} strokeWidth={3} />
          </button>
          <button
            type="button"
            aria-label="Baktığın yönün tersine ilerle"
            title="Geri git"
            disabled={moving || !!status}
            onClick={() => navigate.current?.("behind")}
          >
            <ChevronDown size={36} strokeWidth={3} />
          </button>
        </div>
      )}
      {status && (
        <div className="kg-message" role="status">
          {status}
        </div>
      )}
      <div className="kg-return">
        <button
          aria-label="Başlangıca dön"
          title="Başlangıca dön"
          disabled={moving}
          onClick={() =>
            navigate.current ? navigate.current("home") : reset((n) => n + 1)
          }
        >
          <RotateCcw size={17} />
        </button>
        {g.move && (
          <>
            <button
              disabled={moving}
              aria-label="Geri ilerle"
              onClick={() => navigate.current?.("prev")}
            >
              ←
            </button>
            <button
              disabled={moving}
              aria-label="İleri git"
              onClick={() => navigate.current?.("next")}
            >
              →
            </button>
            <select
              aria-label="Adım uzunluğu"
              value={step}
              onChange={(e) => {
                stride.current = +e.target.value;
                speed(stride.current);
                sessionStorage.setItem("kg-step", e.target.value);
              }}
            >
              {[1, 5, 10].map((n) => (
                <option value={n} key={n}>
                  ≈ {stepMetres[n]} m
                </option>
              ))}
            </select>
            {moving && <span role="status">Geçiliyor…</span>}
          </>
        )}
      </div>
    </>
  );
}
function Atlas({
  pin,
  select,
  game,
}: {
  pin?: Pin;
  select?: (p: Pin) => void;
  game: Game;
}) {
  const el = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);
  const retryLayer = useRef<() => void>(null);
  const selectNow = useRef(select);
  selectNow.current = select;
  const map = useRef<L.Map>(null),
    marker = useRef<L.CircleMarker>(null);
  useEffect(() => {
    const m = (map.current = L.map(el.current!, {
      minZoom: 1,
      maxZoom: 18,
      worldCopyJump: true,
    }).setView([20, 0], 1));
    m.attributionControl.setPrefix(false);
    m.attributionControl.addAttribution(
      '<a href="https://openfreemap.org" target="_blank" rel="noopener">OpenFreeMap</a> · <a href="https://openmaptiles.org" target="_blank" rel="noopener">© OpenMapTiles</a> · <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">© OpenStreetMap</a>',
    );
    let destroyed = false,
      started = false,
      removeLayer: (() => void) | undefined;
    const load = () => {
      if (destroyed || !el.current?.clientWidth || !el.current.clientHeight)
        return;
      started = true;
      removeLayer?.();
      import("./guesserLayer")
        .then(({ englishLayer }) => {
          if (!destroyed)
            removeLayer = englishLayer(m, () => {
              if (!destroyed) setFailed(true);
            });
        })
        .catch(() => {
          if (!destroyed) setFailed(true);
        });
    };
    retryLayer.current = load;
    load();
    if (select)
      m.on("click", (e) => {
        const p = e.latlng.wrap();
        selectNow.current?.([p.lat, p.lng]);
      });
    if (game.answer) {
      const target = game.answer;
      const bounds = L.latLngBounds([target]);
      for (const p of game.players)
        if (p.guess) {
          const point: Pin = [
            p.guess[0],
            p.guess[1] + 360 * Math.round((target[1] - p.guess[1]) / 360),
          ];
          const color = p.id === game.me ? "#5b21b6" : "#155e75";
          L.polyline([point, target], { color, dashArray: "5 6" }).addTo(m);
          const label = document.createElement("strong");
          label.textContent = p.name;
          L.circleMarker(point, { color, fillOpacity: 1, radius: 6 })
            .addTo(m)
            .bindTooltip(label);
          bounds.extend(point);
        }
      L.circleMarker(target, {
        color: "#17251d",
        fillColor: "#bafa48",
        fillOpacity: 1,
        radius: 9,
      })
        .addTo(m)
        .bindTooltip("Gerçek konum", { permanent: true, direction: "top" });
      m.fitBounds(bounds, { padding: [42, 42], maxZoom: 14 });
    }
    const observer = new ResizeObserver(() => {
      if (el.current?.clientHeight && el.current.clientWidth)
        m.invalidateSize({ animate: false });
      if (!started) load();
    });
    observer.observe(el.current!);
    return () => {
      observer.disconnect();
      destroyed = true;
      removeLayer?.();
      retryLayer.current = null;
      m.remove();
      map.current = null;
      marker.current = null;
    };
  }, []);
  useEffect(() => {
    if (pin && map.current) {
      marker.current?.remove();
      marker.current = L.circleMarker(pin, {
        interactive: false,
        color: "white",
        weight: 3,
        fillColor: "#6d28d9",
        fillOpacity: 1,
        radius: 9,
      }).addTo(map.current);
    }
  }, [pin]);
  // The shared Leaflet stylesheet sets height:100% !important on its own container.
  return (
    <div className="kg-map">
      <div
        ref={el}
        className="kg-canvas"
        aria-label={game.answer ? "Tur sonucu haritası" : "Tahmin haritası"}
      />
      {failed && (
        <button
          className="kg-retry"
          onClick={() => {
            setFailed(false);
            retryLayer.current?.();
          }}
        >
          Haritayı yeniden yükle
        </button>
      )}
    </div>
  );
}
export default function KapsGuesser({
  onExit,
  socket,
}: {
  onExit: () => void;
  socket: Socket | null;
}) {
  const location = useLocation();
  const [home, setHome] = useState<Home>(),
    [game, setGame] = useState<Game>(),
    [error, err] = useState(""),
    [busy, setBusy] = useState(false);
  const [isPublic, visibility] = useState(false);
  const [mode, modeSet] = useState("Tek kişi"),
    [region, area] = useState("Dünya"),
    [rounds, count] = useState(5),
    [seconds, time] = useState(90),
    [capacity, size] = useState(4),
    [move, moving] = useState(true);
  const [code, type] = useState(""),
    [pin, select] = useState<Pin>(),
    [large, expand] = useState(false),
    [clock, tick] = useState(0),
    [copied, copy] = useState(false);
  const loaded = useRef(""),
    version = useRef(0),
    offset = useRef(0);
  const g = game,
    ranked = mode === "Dereceli",
    solo = mode === "Tek kişi";
  async function run(op: string, body: object = {}) {
    const v = ++version.current;
    if (op !== "state" && op !== "loaded") {
      setBusy(true);
      err("");
    }
    try {
      const x = await api(op, { code: g?.code, ...body });
      if (version.current !== v) return;
      if (op === "configure") {
        await run("home");
      } else if (op === "home") {
        setHome(x);
        setGame(undefined);
      } else if (op === "leave") {
        setGame(undefined);
        await run("home");
      } else {
        if (x.round !== g?.round || x.code !== g?.code) {
          loaded.current = "";
          select(undefined);
          expand(false);
          copy(false);
        }
        if (x.ownPin) select(x.ownPin);
        offset.current = x.now - Date.now();
        tick(x.now);
        setGame(x);
        err("");
      }
    } catch (e) {
      if (version.current === v) {
        err((e as Error).message);
        if (
          (op === "state" || op === "loaded") &&
          (e as Error).message === "Oda bulunamadı."
        )
          void run("home");
      }
    } finally {
      if (version.current === v) setBusy(false);
    }
  }
  useEffect(() => {
    const invite = new URLSearchParams(location.search).get("room");
    let cancelled = false;
    void run("home").then(() => {
      if (!cancelled && invite) void run("join", { code: invite });
    });
    return () => {
      cancelled = true;
      version.current++;
    };
  }, [location.search]);
  useEffect(() => {
    if (!g || g.phase === "end" || busy) return;
    let pending = false;
    const id = setInterval(
      () => {
        if (pending) return;
        pending = true;
        void run(g.loading && loaded.current === g.image ? "loaded" : "state", {
          round: g.round,
        }).finally(() => {
          pending = false;
        });
      },
      g.solo && g.phase === "play" && !g.loading && !error
        ? Math.max(750, g.until - offset.current - Date.now() + 50)
        : g.phase === "lobby"
          ? 2000
          : 1500,
    );
    const timer =
      g.phase === "lobby"
        ? undefined
        : setInterval(() => {
            const now = Date.now() + offset.current;
            tick((previous) =>
              Math.ceil((g.until - previous) / 1000) ===
              Math.ceil((g.until - now) / 1000)
                ? previous
                : now,
            );
          }, 250);
    return () => {
      clearInterval(id);
      clearInterval(timer);
    };
  }, [g, busy, error]);
  useEffect(() => {
    if (!home || g || home.active || busy) return;
    let disposed = false,
      pending = false;
    const refresh = async () => {
      if (document.hidden || pending) return;
      pending = true;
      try {
        const data = await api("rooms");
        if (!disposed)
          setHome((prev) => (prev ? { ...prev, rooms: data.rooms } : prev));
      } catch {
        /* Keep the last list until the next refresh. */
      } finally {
        pending = false;
      }
    };
    const interval = setInterval(refresh, 6000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      disposed = true;
      clearInterval(interval);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [!!home, home?.active, !!g, busy]);
  const me = g?.players.find((p) => p.id === g.me);
  const remaining = Math.max(0, Math.ceil(((g?.until || 0) - clock) / 1000));
  const scores = g && (
    <div className="kg-list">
      {[...g.players]
        .sort(
          (a, b) => Number(!!a.left) - Number(!!b.left) || b.total - a.total,
        )
        .map((p, i) => (
          <div key={p.id}>
            <b>
              {i + 1}. {p.name}
              {p.id === g.me ? " · Sen" : ""}
            </b>
            <span>
              {p.left
                ? "Ayrıldı"
                : g.phase === "lobby"
                  ? p.id === g.host
                    ? "Kurucu"
                    : "Hazır"
                  : p.km !== undefined
                    ? p.km.toLocaleString("tr", { maximumFractionDigits: 2 }) +
                      " km · +" +
                      p.points
                    : "Süre doldu"}
            </span>
            {g.phase !== "lobby" && (
              <strong>
                {p.total}{" "}
                {p.delta !== undefined &&
                  " (" + (p.delta > 0 ? "+" : "") + p.delta + " Elo)"}
              </strong>
            )}
          </div>
        ))}
    </div>
  );
  const exit = () => {
    if (g && g.phase !== "end") {
      if (
        g.ranked &&
        g.phase !== "lobby" &&
        !confirm("Ayrılırsan yenilmiş sayılırsın. Çıkmak istiyor musun?")
      )
        return;
      void run("leave");
    } else if (g) void run("home");
    else onExit();
  };
  return (
    <section className={"kg " + (g?.phase === "play" ? "kg-playing" : "")}>
      <header>
        <button onClick={exit} disabled={busy} aria-label="Geri">
          <ArrowLeft size={18} />
        </button>
        <b>
          <Compass /> Kaps<span>Guesser</span>
        </b>
        {g && g.phase !== "lobby" && (
          <strong>
            {g.round}/{g.rounds} · {me?.total} puan
          </strong>
        )}
        {g?.phase === "play" && (
          <em className={remaining <= 10 ? "urgent" : ""}>
            <Timer size={16} />
            {remaining}s
          </em>
        )}
      </header>
      {error && (
        <div role="alert" className="kg-error">
          {error}{" "}
          <button onClick={() => (g ? err("") : void run("home"))}>
            Tamam
          </button>
        </div>
      )}
      {!g && home && (
        <main>
          <article>
            <small>
              <Globe2 size={16} /> DÜNYA TURU
            </small>
            <h1>
              Burası <i>neresi?</i>
            </h1>
            <p>
              {ranked || move
                ? "İlerlemek için sokağa dokun, etrafa bakmak için sürükle. "
                : "Etrafa bakmak için sürükle. "}
              Haritada başlangıç noktanı işaretle. Tur başına en fazla 5.000
              puan kazanabilirsin.
            </p>
            {home.canConfigure ? (
              <details open={!home.configured}>
                <summary style={{ cursor: "pointer" }}>
                  Mapillary bağlantısı{" "}
                  {home.configured
                    ? "· Anahtarı değiştir"
                    : "· Kurulumu tamamla"}
                </summary>
                <p>
                  <a
                    href="https://www.mapillary.com/dashboard/developers"
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <u>KapsApp Geo → Access Token → Copy</u>
                  </a>{" "}
                  ile aldığın READ anahtarını yapıştır. Oyun bunu oyuncuların
                  tarayıcısına iletir. Client Secret kullanma.
                </p>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const form = e.currentTarget;
                    const clientToken = new FormData(form).get("clientToken");
                    form.reset();
                    void run("configure", { clientToken });
                  }}
                >
                  <input
                    required
                    type="password"
                    name="clientToken"
                    autoComplete="off"
                    placeholder="MLY|…"
                    aria-label="Mapillary Access Token"
                  />
                  <button disabled={busy}>Kaydet</button>
                </form>
              </details>
            ) : (
              !home.configured && (
                <p>
                  Oyun kurulumu henüz tamamlanmadı. Yönetici Mapillary
                  bağlantısını ayarladığında tekrar dene.
                </p>
              )
            )}
            {home.active ? (
              <button
                className="kg-main"
                disabled={busy}
                onClick={() => run("join", { code: home.active })}
              >
                Odana dön · {home.active}
              </button>
            ) : (
              <>
                <nav>
                  {["Tek kişi", "Çok oyunculu", "Dereceli"].map((m) => (
                    <button
                      key={m}
                      aria-pressed={mode === m}
                      onClick={() => modeSet(m)}
                    >
                      {m}
                    </button>
                  ))}
                </nav>
                <div className="kg-fields">
                  {ranked ? (
                    <p>
                      Dünya · 5 tur · 90 saniye · Serbest hareket. Maç sonucu
                      Elo puanını etkiler.
                    </p>
                  ) : (
                    <>
                      <label>
                        Bölge
                        <select
                          value={region}
                          onChange={(e) => area(e.target.value)}
                        >
                          {Object.keys(home.counts).map((r) => (
                            <option key={r} value={r}>
                              {regionName(r)}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label>
                        Tur sayısı
                        <select
                          value={rounds}
                          onChange={(e) => count(+e.target.value)}
                        >
                          {[1, 3, 5, 7, 10].map((n) => (
                            <option key={n}>{n}</option>
                          ))}
                        </select>
                      </label>
                      <label>
                        Tur süresi
                        <select
                          value={seconds}
                          onChange={(e) => time(+e.target.value)}
                        >
                          {[30, 60, 90, 120, 180, 300].map((n) => (
                            <option key={n} value={n}>
                              {n} saniye
                            </option>
                          ))}
                        </select>
                      </label>
                      <label>
                        Keşif
                        <select
                          value={Number(move)}
                          onChange={(e) => moving(!!+e.target.value)}
                        >
                          <option value="1">Sokakta ilerle</option>
                          <option value="0">Sabit konum</option>
                        </select>
                      </label>
                    </>
                  )}
                  {!solo && (
                    <label>
                      Oda görünürlüğü
                      <select
                        value={isPublic ? "open" : "private"}
                        onChange={(e) => visibility(e.target.value === "open")}
                      >
                        <option value="private">Özel · Davetle</option>
                        <option value="open">Herkese açık</option>
                      </select>
                    </label>
                  )}
                  {!solo && (
                    <label>
                      Oda kapasitesi
                      <select
                        value={capacity}
                        onChange={(e) => size(+e.target.value)}
                      >
                        {[2, 4, 6, 8, 12].map((n) => (
                          <option key={n} value={n}>
                            {n} kişi
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                </div>
                <button
                  className="kg-main"
                  disabled={busy || !home.configured}
                  onClick={() =>
                    run("create", {
                      isPublic: !solo && isPublic,
                      solo,
                      ranked,
                      region,
                      rounds,
                      seconds,
                      capacity,
                      move,
                    })
                  }
                >
                  {solo
                    ? "Keşfe başla"
                    : isPublic
                      ? "Açık oda oluştur"
                      : "Özel oda oluştur"}{" "}
                  →
                </button>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void run("join", { code });
                  }}
                >
                  <input
                    placeholder="Oda kodu"
                    aria-label="Oda kodu"
                    maxLength={8}
                    value={code}
                    onChange={(e) => type(e.target.value.trim().toUpperCase())}
                  />
                  <button disabled={busy || code.length !== 8}>Katıl</button>
                </form>
              </>
            )}
          </article>
          <aside>
            {!home.active && (
              <section className="kg-public">
                <small>
                  <Users size={17} /> AÇIK ODALAR · {home.rooms?.length ?? 0}
                </small>
                {!home.rooms?.length ? (
                  <p>
                    Şu an açık oda yok. Çok oyunculu veya dereceli modda herkese
                    açık bir oda oluşturabilirsin.
                  </p>
                ) : (
                  home.rooms.map((room) => (
                    <div key={room.publicId}>
                      <b>
                        {room.hostName} · {room.count}/{room.capacity}
                      </b>
                      <p>
                        {room.ranked ? "Dereceli" : "Normal"} ·{" "}
                        {regionName(room.region)} · {room.rounds} tur ·{" "}
                        {room.seconds} sn · {room.move ? "Serbest" : "Sabit"}
                      </p>
                      <button
                        disabled={busy || !home.configured}
                        onClick={() => run("join", { publicId: room.publicId })}
                      >
                        Odaya katıl
                      </button>
                    </div>
                  ))
                )}
              </section>
            )}
            <small>
              <Trophy size={17} /> DERECELİ LİG
            </small>
            <h2>
              {tier(home.stats?.rating ?? 1000)} · {home.stats?.rating ?? 1000}
            </h2>
            <p>{home.stats?.games || 0} maç</p>
            <div className="kg-list">
              {home.leaders.map((s, i) => (
                <div key={s.username}>
                  <b>
                    {i + 1}. {s.username}
                  </b>
                  <span>{tier(s.rating)}</span>
                  <strong>{s.rating}</strong>
                </div>
              ))}
            </div>
            {!home.leaders.length && (
              <p>İlk dereceli maçı tamamlayarak sıralamayı aç.</p>
            )}
          </aside>
        </main>
      )}
      {g?.phase === "lobby" && (
        <main>
          <article>
            <small>
              <Users size={17} /> {g.ranked ? "DERECELİ · " : ""}
              {g.publicId ? "HERKESE AÇIK" : "ÖZEL ODA"} · {g.players.length}/
              {g.capacity}
            </small>
            <h1>{g.code}</h1>
            <p>
              {regionName(g.region)} · {g.rounds} tur · {g.seconds} sn ·{" "}
              {g.move ? "Serbest" : "Sabit"}
            </p>
            <button
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(
                    window.location.origin +
                      "/oyunlar?oyun=kapsguesser&room=" +
                      g.code,
                  );
                  copy(true);
                } catch {
                  err("Kopyalanamadı. Oda kodunu paylaşabilirsin.");
                }
              }}
            >
              <Copy size={16} />
              {copied ? "Kopyalandı" : "Davet bağlantısını kopyala"}
            </button>
            <InvitePlayer
              activity="kapsguesser"
              socket={socket}
              userId={g.me}
              room={g.code}
            />
            {g.me === g.host ? (
              <button
                className="kg-main"
                disabled={busy || (!g.solo && g.players.length < 2)}
                onClick={() => run("start")}
              >
                Maçı başlat
              </button>
            ) : (
              <p>Oda kurucusu bekleniyor…</p>
            )}
          </article>
          <aside>{scores}</aside>
        </main>
      )}
      {g?.phase === "play" && (
        <>
          <Street
            key={g.image}
            game={g}
            onLoad={() => {
              loaded.current = g.image;
            }}
          />
          <div className={"kg-dock " + (large ? "open" : "")}>
            <button onClick={() => expand(!large)}>
              <MapPinned size={16} />
              {large ? "Küçült" : "Haritayı büyüt"}
            </button>
            <Atlas
              key={g.round}
              game={g}
              pin={pin}
              select={me?.ready ? undefined : select}
            />
            <button
              className="kg-main"
              disabled={
                busy || me?.ready || (!!pin && (g.loading || !remaining))
              }
              onClick={() =>
                pin
                  ? run("guess", { guess: pin, round: g.round })
                  : expand(true)
              }
            >
              {!pin && !me?.ready
                ? large
                  ? "Haritada bir noktaya dokun"
                  : "Haritada işaretle"
                : g.loading
                  ? "Tur hazırlanıyor…"
                  : me?.ready
                    ? "Bekleniyor · " +
                      g.players.filter((p) => p.ready).length +
                      "/" +
                      g.players.length
                    : "Tahmini gönder"}
            </button>
          </div>
        </>
      )}
      {g?.answer && (
        <main>
          <article>
            <small>{g.phase === "end" ? "MAÇ SONUCU" : "TUR SONUCU"}</small>
            <h2>
              {me?.km === undefined
                ? "Tahmin yok"
                : me.km.toLocaleString("tr", { maximumFractionDigits: 2 }) +
                  " km · +" +
                  me.points +
                  " puan"}
            </h2>
            <Atlas game={g} />
          </article>
          <aside>
            <small>PUAN TABLOSU</small>
            {scores}
            {g.phase === "end" ? (
              <button className="kg-main" onClick={() => run("home")}>
                Yeni oyun
              </button>
            ) : (
              <p>Sonraki tur · {remaining} sn</p>
            )}
          </aside>
        </main>
      )}
    </section>
  );
}
