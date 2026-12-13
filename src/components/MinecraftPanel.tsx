import { minecraftIcon } from "../utils/minecraftIcon";
import { uploadFile } from "../utils/uploadFile";
import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  PackageOpen, UploadCloud,
  Activity,
  ArrowLeft,
  ArrowUpRight,
  Box,
  Check,
  CheckCircle2,
  ChevronRight,
  Clock3,
  Copy,
  Download,
  FileCode2,
  Gamepad2,
  HardDrive,
  LayoutDashboard,
  Loader2,
  Play,
  Plug,
  Power,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Send,
  Settings2,
  Shield,
  Terminal,
  Users,
  X,
  AlertTriangle,
} from "lucide-react";
import { getApiUrl, getAuthHeaders } from "../utils/api";
import "./MinecraftPanel.css";
const api = "/api/admin/minecraft";
export async function mcRequest(url: string, method = "GET", body?: unknown) {
  const response = await fetch(getApiUrl(api + url), {
    method,
    headers: getAuthHeaders({ "Content-Type": "application/json" }),
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(15000),
  });
  const data = await response
    .json()
    .catch(() => ({ error: "Sunucu geçerli bir yanıt göndermedi." }));
  if (!response.ok) throw new Error(data.error || "İşlem tamamlanamadı.");
  return data;
}
type Tab =
  | "overview"
  | "console"
  | "players"
  | "settings"
  | "files"
  | "mods"
  | "plugins"
  | "backups"
  | "schedule"
  | "history"
  | "connection"
  | "worlds";
const tabs = [
  ["overview", "Genel bakış", LayoutDashboard],
  ["console", "Konsol", Terminal],
  ["players", "Oyuncular", Users],
  ["settings", "Ayarlar", Settings2],
  ["worlds", "Dünyalar", Box],
  ["files", "Dosyalar", FileCode2],
  ["mods", "Mod paketleri", PackageOpen],
  ["plugins", "Eklentiler", Plug],
  ["backups", "Yedekler", HardDrive],
  ["schedule", "Zamanlama", Clock3],
  ["history", "İşlem geçmişi", Shield],
  ["connection", "Bağlantı", Activity],
] as const;
const stateLabels: Record<string, string> = {
  active: "Çevrim içi",
  inactive: "Çevrim dışı",
  failed: "Başlatılamadı",
  activating: "Başlatılıyor",
  deactivating: "Kapanıyor",
  unavailable: "Bağlantı bekleniyor",
  reloading: "Yenileniyor",
};
const formatSize = (bytes?: number | null) =>
  bytes == null
    ? "—"
    : bytes >= 1024 ** 3
      ? `${(bytes / 1024 ** 3).toFixed(1)} GB`
      : bytes >= 1024**2 ? `${(bytes / 1024 ** 2).toFixed(1)} MB`
      : bytes >= 1024 ? `${Math.ceil(bytes / 1024)} KB` : `${bytes} B`;
const date = (value: string) =>
  new Date(value).toLocaleString("tr-TR", {
    timeZone: "Europe/Istanbul",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
const quickCommands = [
  { label: "Dünyayı kaydet", command: "save-all flush" },
  { label: "Gündüz", command: "time set day" },
  { label: "Açık hava", command: "weather clear" },
  { label: "Eşyaları ölümde koru", command: "gamerule keepInventory true" },
];

export default function MinecraftPanel() {
  const [tab, setTab] = useState<Tab>("overview");
  const [status, setStatus] = useState<any>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [panelError, setPanelError] = useState("");
  const [command, setCommand] = useState("");
  const [output, setOutput] = useState<
    { command: string; text: string; time: string }[]
  >([]);
  const [logs, setLogs] = useState("");
  const [logFilter, setLogFilter] = useState("");
  const [follow, setFollow] = useState(true);
  const [worldFile,setWorldFile]=useState<File|null>(null);
  const [worldProgress,setWorldProgress]=useState<number|null>(null);
  const [icon,setIcon]=useState<{file:File;preview:string}|null>(null);
  const [savedIcon,setSavedIcon]=useState<string|null>(null);
  useEffect(()=>{if(tab==='settings')void mcRequest('/icon').then(data=>setSavedIcon(data.dataUrl)).catch(()=>{});},[tab]);
  const [worldCommand, setWorldCommand] = useState("time set day");
  const [playerName, setPlayerName] = useState("");
  const [playerAction, setPlayerAction] = useState("whitelistAdd");
  const [editor, setEditor] = useState<any>(null);
  const [dirty, setDirty] = useState(false);
  const [confirm, setConfirm] = useState<{
    title: string;
    detail: string;
    run: () => Promise<void>;
    destructive?: boolean;
    phrase?: string;
  } | null>(null);
  const [confirmation, setConfirmation] = useState("");
  const logEnd = useRef<HTMLDivElement>(null);
  const live = useRef(true);
  const generation = useRef(0);
  const formDirty = useRef(false);
  const lastJob = useRef("");
  const dialog = useRef<HTMLDivElement>(null);
  const previousFocus = useRef<HTMLElement | null>(null);
  const [pack,setPack]=useState<File|null>(null);
  const [packProgress,setPackProgress]=useState<number|null>(null);
  const [modSearch,setModSearch]=useState("");
  const [warningsOnly,setWarningsOnly]=useState(false);
  const online = status?.state === "active";
  const stopped = ["inactive", "failed"].includes(status?.state);
  const working =
    busy ||
    Boolean(status?.busy) ||
    status?.job?.state === "running" ||
    ["activating", "deactivating"].includes(status?.state);
  const refreshStatus = useCallback(async () => {
    try {
      const next = await mcRequest("/status");
      if (live.current) {
        setStatus(next);
        setError("");
      }
    } catch (e: any) {
      if (live.current) setError(e.message);
    }
  }, []);
  useEffect(() => {
    live.current = true;
    let timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      if (!document.hidden) await refreshStatus();
      if (live.current) timer = setTimeout(poll, 5000);
    };
    void poll();
    return () => {
      live.current = false;
      clearTimeout(timer);
    };
  }, [refreshStatus]);
  useEffect(() => {
    const job = status?.job;
    if (job?.endedAt && job.endedAt !== lastJob.current) {
      lastJob.current = job.endedAt;
      if (job.state === "error") setPanelError(job.message);
      else setNotice(job.message);
      if (tab === "backups" || tab === "mods") void load(tab);
    }
  }, [status?.job?.endedAt]);
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(""), 6500);
    return () => clearTimeout(timer);
  }, [notice]);
  useEffect(() => {
    if (!confirm) return;
    previousFocus.current = document.activeElement as HTMLElement;
    const timer = setTimeout(
      () => dialog.current?.querySelector<HTMLElement>("button,input")?.focus(),
      0,
    );
    const keydown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !busy) setConfirm(null);
      if (e.key === "Tab") {
        const nodes = dialog.current?.querySelectorAll<HTMLElement>(
          "button:not(:disabled),input",
        );
        if (!nodes?.length) return;
        if (e.shiftKey && document.activeElement === nodes[0]) {
          e.preventDefault();
          nodes[nodes.length - 1].focus();
        } else if (
          !e.shiftKey &&
          document.activeElement === nodes[nodes.length - 1]
        ) {
          e.preventDefault();
          nodes[0].focus();
        }
      }
    };
    document.addEventListener("keydown", keydown);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("keydown", keydown);
      previousFocus.current?.focus();
    };
  }, [Boolean(confirm), busy]);
  const load = async (selected: Tab) => {
    const id = ++generation.current;
    setPanelError("");
    setData(null);
    setLoading(true);
    try {
      const endpoint: Partial<Record<Tab, string>> = {
        worlds: "/worlds",
        players: "/players",
        settings: "/settings",
        files: "/files",
        mods: "/mods",
        plugins: "/plugins",
        backups: "/backups",
        schedule: "/schedule",
        history: "/history",
      };
      if (endpoint[selected]) {
        const result = await mcRequest(endpoint[selected]!);
        if (id === generation.current && live.current)
          setData(
            selected === "settings"
              ? { ...result, originalValues: { ...result.values } }
              : result,
          );
      }
    } catch (e: any) {
      if (id === generation.current && live.current) setPanelError(e.message);
    } finally {
      if (id === generation.current && live.current) setLoading(false);
    }
  };
  useEffect(() => {
    void load(tab);
  }, [tab]);
  useEffect(() => {
    if (tab !== "console" && tab !== "overview") return;
    let cancelled = false,
      timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      if (!document.hidden) {
        try {
          const result = await mcRequest("/logs");
          if (!cancelled) setLogs(result.text);
        } catch (e: any) {
          if (!cancelled) setLogs(`Kayıtlar alınamadı: ${e.message}`);
        }
      }
      if (!cancelled) timer = setTimeout(poll, 4000);
    };
    void poll();
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [tab]);
  useEffect(() => {
    if (follow) logEnd.current?.scrollIntoView({ block: "nearest" });
  }, [logs, output, follow]);
  useEffect(() => {
    formDirty.current = dirty;
  }, [dirty]);
  useEffect(() => {
    const beforeUnload = (e: BeforeUnloadEvent) => {
      if (formDirty.current) {
        e.preventDefault();
        e.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", beforeUnload);
    return () => window.removeEventListener("beforeunload", beforeUnload);
  }, []);
  const action = async (fn: () => Promise<any>, reload = false) => {
    if (busy) return;
    setBusy(true);
    setPanelError("");
    try {
      const result = await fn();
      if (!live.current) return;
      setNotice(result.message || result.output || "İşlem tamamlandı.");
      if (reload) {
        setDirty(false);
        await load(tab);
      }
      await refreshStatus();
    } catch (e: any) {
      if (live.current) setPanelError(e.message);
    } finally {
      if (live.current) setBusy(false);
    }
  };
  const ask = (
    title: string,
    detail: string,
    run: () => Promise<void>,
    destructive = false,
    phrase?: string,
  ) => {
    setConfirmation("");
    setConfirm({ title, detail, run, destructive, phrase });
  };
  const navigate = (next: Tab) => {
    if (next === tab) return;
    const move = async () => {
      generation.current++;
      setData(null);
      setLoading(true);
      setDirty(false);
      setEditor(null);
      setTab(next);
    };
    if (dirty)
      ask(
        "Kaydedilmemiş değişiklikler",
        "Bölümden ayrılırsan değişiklikler kaybolacak.",
        move,
        true,
      );
    else void move();
  };
  const power = (kind: string) => {
    const execute = () =>
      action(() => mcRequest("/power", "POST", { action: kind }));
    if (kind === "start") void execute();
    else
      ask(
        kind === "stop"
          ? "Sunucu durdurulsun mu?"
          : "Sunucu yeniden başlatılsın mı?",
        `${status?.online?.length ?? "Bağlı"} oyuncu sunucudan ayrılacak. Sunucu dünyayı kaydederek kapanacak.`,
        execute,
        true,
      );
  };
  const sendCommand = async (value: string) => {
    await action(async () => {
      const result = await mcRequest("/command", "POST", { command: value });
      setOutput((old) => [
        ...old.slice(-49),
        {
          command: value,
          text: result.output || "(Boş yanıt)",
          time: new Date().toLocaleTimeString("tr-TR", {
            timeZone: "Europe/Istanbul",
          }),
        },
      ]);
      setCommand("");
      return { message: "Komut çalıştırıldı. Yanıt konsolda." };
    });
  };
  const download = (name: string) =>
    action(async () => {
      const response = await fetch(
        getApiUrl(api + "/backups/download?name=" + encodeURIComponent(name)),
        { headers: getAuthHeaders() },
      );
      if (!response.ok) {
        const body = await response.json();
        throw new Error(body.error || "İndirme başarısız.");
      }
      const url = URL.createObjectURL(await response.blob()),
        a = document.createElement("a");
      a.href = url;
      a.download = name;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
      return {
        message:
          "Yedek indirildi. Bu dosya sunucu parolaları içerebilir; özel olarak saklayın.",
      };
    });
  const choosePack = (file?:File) => {
    setPanelError("");
    setPack(null);
    if (!file) return;
    if (!/\.(mrpack|zip)$/i.test(file.name) || !file.size || file.size>300*1024**2) {
      setPanelError("Dolu bir ZIP veya MRPACK dosyası seçin. Sınır 300 MB.");
      return;
    }
    setPack(file);
  };
  const installPack = () => {
    if (!pack || !stopped || working) return;
    ask("Mod paketini kur", pack.name+" için tam yedek alınacak. Mevcut mods klasörünün tamamı değişecek. Pakette olmayan modlar (sesli sohbet dahil) kaldırılacak. Yalnızca kaynağına güvendiğin paketleri kur.", async()=>{
      const form=new FormData();
      form.append("file",pack);
      form.append("confirm","MODLARI DEĞİŞTİR");
      await action(async()=>{
        setPackProgress(0);
        try {
          const result=await uploadFile(api+"/mods/import",form,getAuthHeaders(),setPackProgress,api+"/staged-mods");
          setPack(null);
          return result;
        } finally {setPackProgress(null);}
      });
    },true,"MODLARI DEĞİŞTİR");
  };
  const consoleView = (compact = false) => (
    <div className="mc-console">
      <div className="mc-console-head">
        <span>
          <span className="mc-live-dot" />{" "}
          {compact ? "Son sunucu kayıtları" : "Canlı konsol"}
        </span>
        <label>
          <input
            type="checkbox"
            checked={follow}
            onChange={(e) => setFollow(e.target.checked)}
          />{" "}
          Otomatik kaydır
        </label>
      </div>
      {!compact && (
        <div className="mc-log-search">
          <Search size={15} />
          <input
            aria-label="Konsol kayıtlarında ara"
            placeholder="Kayıtlarda ara…"
            value={logFilter}
            onChange={(e) => setLogFilter(e.target.value)}
          />
        </div>
      )}
      {!compact && <div className="mc-tools">
        <button className="mc-button" aria-pressed={warningsOnly} onClick={()=>setWarningsOnly(!warningsOnly)}><AlertTriangle size={15}/> Uyarılar ve hatalar</button>
        <button className="mc-button" disabled={!logs} onClick={()=>{
          const url=URL.createObjectURL(new Blob([logs||""],{type:"text/plain;charset=utf-8"}));
          const a=document.createElement("a");a.href=url;a.download="kapscraft-"+Date.now()+".log";a.click();
          setTimeout(()=>URL.revokeObjectURL(url),1000);
        }}><Download size={15}/> Kayıtları indir</button>
      </div>}
      <div
        className={`mc-log ${compact ? "mc-log-compact" : ""}`}
        role="log"
        aria-label="Sunucu kayıtları"
        tabIndex={0}
      >
        {(logs || "Sunucu kayıtları bekleniyor…")
          .split("\n")
          .filter(line=>compact || !warningsOnly || /WARN|ERROR|FATAL|Exception/i.test(line))
          .filter(
            (l) =>
              !logFilter || l.toLowerCase().includes(logFilter.toLowerCase()),
          )
          .slice(compact ? -12 : -300)
          .map((line, i) => (
            <div
              key={i}
              className={
                /ERROR|Exception/i.test(line)
                  ? "mc-log-error"
                  : /WARN/i.test(line)
                    ? "mc-log-warn"
                    : ""
              }
            >
              {line || "\u00a0"}
            </div>
          ))}
        {!compact &&
          output.map((entry, i) => (
            <div key={i} className="mc-command-output">
              <div>
                {entry.time} &gt; {entry.command}
              </div>
              {entry.text}
            </div>
          ))}
        <div ref={logEnd} />
      </div>
      {!compact && (
        <form
          className="mc-command-form"
          onSubmit={(e) => {
            e.preventDefault();
            if (command.trim())
              ask("Konsol komutunu çalıştır", command, () =>
                sendCommand(command),
              );
          }}
        >
          <Terminal size={17} />
          <input
            aria-label="Minecraft konsol komutu"
            value={command}
            onChange={(e) => setCommand(e.target.value)}
            maxLength={1400}
            placeholder="Bir komut yaz… ör. list"
            disabled={!status?.rcon?.ready || working}
          />
          <button
            className="mc-button mc-primary"
            disabled={!command.trim() || !status?.rcon?.ready || working}
          >
            <Send size={16} />
            <span className="mc-sr-only">Gönder</span>
          </button>
        </form>
      )}
      {compact && (
        <button className="mc-text-button" onClick={() => navigate("console")}>
          Konsolu aç <ArrowUpRight size={14} />
        </button>
      )}
    </div>
  );
  const empty = (text: string) => (
    <div className="mc-empty">
      <Box size={30} />
      <p>{text}</p>
    </div>
  );
  const stoppedTip = (
    <div className="mc-info">
      <Shield size={16} />
      <span>
        Değişiklik yapmak için sunucuyu durdur. Kaydettikten sonra tekrar
        başlat.
      </span>
    </div>
  );
  return (
    <div className="mc-panel">
      <header className="mc-header">
        <div className="mc-brand">
          <div className="mc-brand-icon">
            <Box size={25} />
          </div>
          <div>
            <div className="mc-eyebrow">KAPSAPP  /  MINECRAFT</div>
            <h2>
              Sunucu yönetimi
            </h2>
          </div>
        </div>
        <button
          className="mc-button mc-icon-button"
          onClick={() => {
            void refreshStatus();
            if (!dirty) void load(tab);
          }}
          aria-label="Minecraft panelini yenile"
        >
          <RefreshCw size={17} />
        </button>
      </header>
      <div className="mc-hero">
        <svg className="mc-land" viewBox="0 0 960 240" preserveAspectRatio="xMidYMid slice" aria-hidden="true" shapeRendering="crispEdges">
          <rect x="578" y="39" width="54" height="54" fill="#ffdfa0"/>
          <path fill="#fff2de" opacity=".48" d="M390 65h48V55h45v10h23v9H390zM640 32h29V22h48v10h38v9H640z"/>
          <path fill="#6278ac" d="M0 130h400v-15h40V95h25V80h21v15h22v17h19v18h64v-12h37V99h22V82h24V65h28v21h32v20h65v24h161v110H0z"/>
          <path fill="#365882" d="M0 110h333V90h30v18h29v17h60v15h50v19h93v-12h47v-15h41v-16h44V98h117v26h116v116H0z"/>
          <path fill="#1b4355" d="M0 140h400v18h40v16h63v15h70v12h66v-19h50v-27h90v-19h181v104H0z"/>
          <path fill="#477fa2" d="M448 205h243v15h-41v20H388v-19h60z"/>
          <path fill="#91bad3" d="M510 209h42v3h-42zm51 11h62v3h-62zm-75 11h44v3h-44z"/>
          {[354,406,454,687,746,831].map((x,i)=><g key={x} transform={`translate(${x} ${[106,133,155,130,98,94][i]}) scale(${[1,.8,.6,.72,1,.75][i]})`}>
            <path fill="#0b283b" d="M-5 0H5v15h10v14h9v12h-8v9h15v12H6v24H-6V62h-25V50h15v-9h-8V29h9V15h10z"/>
            <path fill="#328584" d="M-5 0H5v6H-5zm-10 15H4v6h-19zm-9 14h23v6h-23zm-7 21H0v6h-31z"/>
          </g>)}
        </svg>
        <div className="mc-hero-content">
          <span className={`mc-status ${online ? "mc-status-on" : ""}`}>
            <span className="mc-live-dot" />
            {status
              ? stateLabels[status.state] || status.state
              : "Durum alınıyor…"}
          </span>
          <h3>KapsCraft</h3>
          <div className="mc-endpoints">
            {([["Java",status?.address && status.address!=="kapsapp.online" ? status.address : "kapsapp.online:25565"],["Bedrock","82.153.241.189:19132"]] as const).map(([edition,address])=>
              <button key={edition} aria-label={edition==="Java"?"Sunucu adresini kopyala":"Bedrock adresini kopyala"} onClick={()=>void action(async()=>{
                await navigator.clipboard.writeText(address);
                return {message:edition+" adresi kopyalandı."};
              })}><b>{edition}</b><code>{address}</code><Copy size={14}/></button>)}
          </div>
        </div>
        <div className="mc-power">
          <button
            className="mc-button mc-primary"
            disabled={!stopped || working}
            onClick={() => power("start")}
          >
            <Play size={17} /> Başlat
          </button>
          <button
            className="mc-button"
            disabled={!online || working}
            onClick={() => power("restart")}
          >
            <RotateCcw size={17} /> Yeniden başlat
          </button>
          <button
            className="mc-button mc-danger"
            disabled={!online || working}
            onClick={() => power("stop")}
          >
            <Power size={17} /> Durdur
          </button>
        </div>
      </div>
      {error && (
        <div className="mc-alert" role="alert">
          <AlertTriangle size={18} />
          <span>{error}</span>
          <button onClick={() => void refreshStatus()}>Tekrar dene</button>
        </div>
      )}
      {notice && (
        <div className="mc-notice" role="status">
          <CheckCircle2 size={18} />
          <span>{notice}</span>
          <button aria-label="Bildirimi kapat" onClick={() => setNotice("")}>
            <X size={16} />
          </button>
        </div>
      )}
      {(status?.job?.state === "running" || status?.busy) && (
        <div className="mc-info" role="status">
          <Loader2 size={17} className="mc-spin" />
          <span>
            {status.busy || status.job.action} · İşlem devam ediyor. Bu sayfadan
            ayrılabilirsin.
          </span>
        </div>
      )}
      {status &&
        (!status.checks.service ||
          !status.checks.directory ||
          (online && !status.rcon.ready)) && (
          <div className="mc-info">
            <Plug size={17} />
            <span>
              {!status.checks.service || !status.checks.directory
                ? "Sunucu bağlantısı hazır değil."
                : "Sunucu çalışıyor; konsol bağlantısı hazır değil."}
            </span>
            <button onClick={() => navigate("connection")}>
              Bağlantıyı kontrol et <ChevronRight size={14} />
            </button>
          </div>
        )}
      <nav className="mc-tabs" aria-label="Minecraft yönetim bölümleri">
        {tabs.map(([key, title, Icon]) => (
          <button
            key={key}
            aria-current={tab === key ? "page" : undefined}
            className={tab === key ? "is-active" : ""}
            onClick={() => navigate(key)}
          >
            <Icon size={16} />
            {title}
          </button>
        ))}
      </nav>
      <main
        className="mc-main"
        aria-label={tabs.find((t) => t[0] === tab)?.[1]}
        aria-busy={loading || busy}
      >
        {panelError && (
          <div className="mc-alert" role="alert">
            <AlertTriangle size={18} />
            <span>{panelError}</span>
            <button
              onClick={() => {
                setPanelError("");
                void load(tab);
              }}
            >
              Yenile
            </button>
          </div>
        )}
        {tab === "overview" && (
          <>
            <div className="mc-section-heading">
              <div>
                <div className="mc-eyebrow">SUNUCU MERKEZİ</div>
                <h3>Her şey bir bakışta</h3>
              </div>
              <span className="mc-muted">
                {status
                  ? `Son kontrol ${new Date(status.time).toLocaleTimeString("tr-TR", { timeZone: "Europe/Istanbul" })}`
                  : "Bağlanıyor…"}
              </span>
            </div>
            <div className="mc-stats">
              <div className="mc-stat">
                <Users />
                <span>Oyuncular</span>
                <strong>
                  {status?.online === null || !status
                    ? "—"
                    : status.online.length}
                  <small> / {status?.maxPlayers ?? "—"}</small>
                </strong>
                <p>
                  {online ? "Sunucudaki aktif oyuncular" : "Sunucu çevrim dışı"}
                </p>
              </div>
              <div className="mc-stat">
                <Activity />
                <span>Bellek kullanımı</span>
                <strong>{formatSize(status?.memory)}</strong>
                <div className="mc-meter">
                  <i
                    style={{
                      width: status?.memoryMax
                        ? `${Math.min(100, (status.memory / status.memoryMax) * 100)}%`
                        : "0%",
                    }}
                  />
                </div>
                <p>
                  {status?.memoryMax
                    ? `${formatSize(status.memoryMax)} servis limiti`
                    : "Servis belleği ölçümü"}
                </p>
              </div>
              <div className="mc-stat">
                <Shield />
                <span>Konsol bağlantısı</span>
                <strong>{status?.rcon?.ready ? "Hazır" : "Bekliyor"}</strong>
                <p>
                  {status?.rcon?.ready
                    ? "Yerel ve doğrulanmış RCON"
                    : "Bağlantı bölümünü kontrol et"}
                </p>
              </div>
            </div>
            <div className="mc-overview-grid">
              {consoleView(true)}
              <div className="mc-card">
                <h4>
                  Hızlı işlemler <span className="mc-badge">CANLI</span>
                </h4>
                <p className="mc-muted">Dünyanın akışını anında değiştir.</p>
                <div className="mc-quick-actions">
                  {quickCommands.map((q) => (
                    <button
                      key={q.command}
                      disabled={!status?.rcon?.ready || working}
                      onClick={() =>
                        ask(
                          q.label,
                          `Sunucuda çalıştırılacak: ${q.command}`,
                          () => sendCommand(q.command),
                        )
                      }
                    >
                      {q.label}
                      <ArrowUpRight size={15} />
                    </button>
                  ))}
                </div>
              </div>
            </div>
            <div className="mc-card">
              <h4>
                Çevrim içi oyuncular{" "}
                <span className="mc-badge">
                  {status?.online?.length ?? "—"}
                </span>
              </h4>
              {status?.online?.length ? (
                <div className="mc-player-chips">
                  {status.online.map((name: string) => (
                    <button
                      key={name}
                      onClick={() => {
                        setPlayerName(name);
                        navigate("players");
                      }}
                    >
                      <span>{name.slice(0, 2).toUpperCase()}</span>
                      {name}
                      <ChevronRight size={14} />
                    </button>
                  ))}
                </div>
              ) : (
                <p className="mc-muted">
                  {status?.rcon?.ready
                    ? "Şu an sunucuda oyuncu yok. Yeni bir macera için hazır."
                    : "Oyuncu listesi RCON bağlantısı kurulduğunda görünecek."}
                </p>
              )}
            </div>
          </>
        )}
        {tab === "console" && (
          <>
            <div className="mc-section-heading">
              <div>
                <h3>Sunucuyla doğrudan konuş.</h3>
                <p>
                  Kayıtlar 4 saniyede bir yenilenir. Komutlar Minecraft
                  konsoluna gönderilir.
                </p>
              </div>
            </div>
            {consoleView()}
            <div className="mc-info">
              <Shield size={16} />
              Komutlar tam yönetici yetkisiyle çalışır. Sonuçları konsoldan
              kontrol et.
            </div>
          </>
        )}
        {loading && (
          <div className="mc-empty" role="status">
            <Loader2 className="mc-spin" />
            Veriler yükleniyor…
          </div>
        )}
        {!loading && tab === "players" && data && (
          <>
            <div className="mc-section-heading">
              <div>
                <h3>Oyuncu merkezi</h3>
                <p>Erişim, operatör yetkileri ve moderasyon.</p>
              </div>
            </div>
            <form
              className="mc-card mc-player-form"
              onSubmit={(e) => {
                e.preventDefault();
                ask(
                  "Oyuncu işlemini onayla",
                  `${playerName} · ${playerAction}`,
                  () =>
                    action(
                      () =>
                        mcRequest("/players", "POST", {
                          name: playerName,
                          action: playerAction,
                        }),
                      true,
                    ),
                  true,
                );
              }}
            >
              <label>
                Oyuncu adı
                <input
                  value={playerName}
                  onChange={(e) => setPlayerName(e.target.value)}
                  maxLength={16}
                  pattern="[a-zA-Z0-9_]{1,16}"
                  placeholder="Minecraft kullanıcı adı"
                  required
                />
              </label>
              <label>
                İşlem
                <select
                  value={playerAction}
                  onChange={(e) => setPlayerAction(e.target.value)}
                >
                  {[
                    ["whitelistAdd", "Beyaz listeye ekle"],
                    ["whitelistRemove", "Beyaz listeden çıkar"],
                    ["op", "Operatör yap"],
                    ["deop", "Operatörlüğü kaldır"],
                    ["kick", "Sunucudan çıkar"],
                    ["ban", "Yasakla"],
                    ["pardon", "Yasağı kaldır"],
                  ].map(([v, l]) => (
                    <option key={v} value={v}>
                      {l}
                    </option>
                  ))}
                </select>
              </label>
              <button
                className="mc-button mc-primary"
                disabled={!status?.rcon?.ready || working}
              >
                Uygula <Check size={16} />
              </button>
            </form>
            {[
              ["whitelist", "Beyaz liste"],
              ["ops", "Operatörler"],
              ["banned", "Yasaklı oyuncular"],
              ["known", "Bilinen oyuncular"],
            ].map(([key, title]) => (
              <div className="mc-card" key={key}>
                <h4>
                  {title}{" "}
                  <span className="mc-badge">{data[key]?.length || 0}</span>
                </h4>
                {data[key]?.length ? (
                  <div className="mc-player-chips">
                    {data[key].map((p: any) => (
                      <button
                        key={p.uuid || p.name}
                        onClick={() => setPlayerName(p.name)}
                      >
                        <span>{p.name?.slice(0, 2).toUpperCase()}</span>
                        {p.name}
                        {p.level && <small>Seviye {p.level}</small>}
                      </button>
                    ))}
                  </div>
                ) : (
                  <p className="mc-muted">Bu listede oyuncu yok.</p>
                )}
              </div>
            ))}
          </>
        )}
        {!loading && tab === "settings" && data && (
          <>
            <div className="mc-section-heading">
              <div>
                <h3>Dünyanı şekillendir.</h3>
                <p>
                  Sunucu ayarları ·{" "}
                  {dirty ? "Kaydedilmemiş değişiklikler" : "Güncel"}
                </p>
              </div>
              <button
                className="mc-button mc-primary"
                disabled={!dirty || !stopped || working}
                onClick={() =>
                  void action(
                    () =>
                      mcRequest("/settings", "PUT", {
                        values: Object.fromEntries(
                          Object.entries(data.values).filter(
                            ([key, value]) =>
                              value !== data.originalValues[key],
                          ),
                        ),
                        revision: data.revision,
                      }),
                    true,
                  )
                }
              >
                <Save size={16} /> Kaydet
              </button>
            </div>
            <div className="mc-card" style={{marginBottom:16}}>
              <h4>Minecraft sunucu listesi görseli</h4><p className="mc-muted">Görsel ortadan kare kırpılarak 64×64 PNG hazırlanır. Minecraft listesinde görünmesi için kaydettikten sonra sunucuyu yeniden başlat.</p>
              {(icon?.preview||savedIcon)&&<img src={icon?.preview||savedIcon!} width={64} height={64} alt="Sunucu listesi görsel önizlemesi" style={{borderRadius:12,margin:'12px 0',imageRendering:'pixelated'}}/>}
              <label className="mc-muted">Görsel seç<input style={{maxWidth:"100%",display:"block",margin:"10px 0"}} type="file" aria-label="Sunucu görseli seç" accept="image/*" disabled={working} onChange={e=>{const file=e.target.files?.[0];if(file)void minecraftIcon(file).then(setIcon).catch(error=>setPanelError(error.message));e.target.value='';}}/></label>
              <button type="button" className="mc-button mc-primary" disabled={!icon||working} onClick={()=>void action(async()=>{const form=new FormData();form.append('file',icon!.file);const response=await fetch(getApiUrl(api+'/icon'),{method:'POST',headers:getAuthHeaders(),body:form});const result=await response.json();if(!response.ok)throw new Error(result.error);setSavedIcon(icon!.preview);setIcon(null);return result;})}>Görseli kaydet</button>
            </div>
            {stoppedTip}
            <div className="mc-settings-grid">
              {Object.entries(data.schema).map(([key, rule]: [string, any]) => (
                <label className="mc-setting" key={key}>
                  <span>
                    {rule.label}
                    <small>{key}</small>
                  </span>
                  {rule.type === "boolean" ? (
                    <input
                      className="mc-toggle"
                      type="checkbox"
                      role="switch"
                      checked={data.values[key] === "true"}
                      disabled={!stopped || working}
                      onChange={(e) => {
                        setDirty(true);
                        setData({
                          ...data,
                          values: {
                            ...data.values,
                            [key]: String(e.target.checked),
                          },
                        });
                      }}
                    />
                  ) : rule.type === "select" ? (
                    <select
                      value={data.values[key]}
                      disabled={!stopped || working}
                      onChange={(e) => {
                        setDirty(true);
                        setData({
                          ...data,
                          values: { ...data.values, [key]: e.target.value },
                        });
                      }}
                    >
                      {!rule.options.includes(data.values[key]) && (
                        <option value={data.values[key]}>
                          Mevcut: {data.values[key] || "belirtilmemiş"}
                        </option>
                      )}
                      {rule.options.map((option: string) => (
                        <option key={option}>{option}</option>
                      ))}
                    </select>
                  ) : (
                    <input
                      type={rule.type}
                      min={rule.min}
                      max={rule.max}
                      maxLength={200}
                      value={data.values[key]}
                      disabled={!stopped || working}
                      onChange={(e) => {
                        setDirty(true);
                        setData({
                          ...data,
                          values: { ...data.values, [key]: e.target.value },
                        });
                      }}
                    />
                  )}
                </label>
              ))}
            </div>
          </>
        )}
        {!loading && tab === "files" && data && (
          <>
            <div className="mc-section-heading">
              <div>
                <h3>Dosya çalışma alanı</h3>
                <p>
                  Sunucu yapılandırmalarını düzenle. Her kayıtta önceki sürüm
                  saklanır.
                </p>
              </div>
            </div>
            {stoppedTip}
            {editor ? (
              <div className="mc-card">
                <div className="mc-editor-head">
                  <button
                    className="mc-text-button"
                    onClick={() => {
                      if (dirty)
                        ask(
                          "Dosyadan çıkılsın mı?",
                          "Kaydedilmemiş değişiklikler kaybolacak.",
                          async () => {
                            setEditor(null);
                            setDirty(false);
                          },
                          true,
                        );
                      else setEditor(null);
                    }}
                  >
                    <ArrowLeft size={15} />
                    Dosyalar
                  </button>
                  <code>{editor.name}</code>
                  <button
                    className="mc-button mc-primary"
                    disabled={!dirty || !stopped || working}
                    onClick={() =>
                      void action(async () => {
                        const result = await mcRequest("/file", "PUT", editor);
                        setEditor(
                          await mcRequest(
                            "/file?name=" + encodeURIComponent(editor.name),
                          ),
                        );
                        setDirty(false);
                        return result;
                      })
                    }
                  >
                    <Save size={16} />
                    Kaydet
                  </button>
                </div>
                <textarea
                  className="mc-editor"
                  spellCheck={false}
                  aria-label={`${editor.name} içeriği`}
                  value={editor.content}
                  disabled={!stopped || working}
                  onChange={(e) => {
                    setEditor({ ...editor, content: e.target.value });
                    setDirty(true);
                  }}
                />
                <p className="mc-muted">
                  YAML girintilerini koru. Yapılandırma doğrulaması sunucu
                  yazılımına bağlıdır.
                </p>
              </div>
            ) : data.length ? (
              <div className="mc-card">
                {data.map((file: any) => (
                  <button
                    className="mc-file-row"
                    key={file.name}
                    disabled={busy}
                    onClick={() =>
                      void action(async () => {
                        setEditor(
                          await mcRequest(
                            "/file?name=" + encodeURIComponent(file.name),
                          ),
                        );
                        return { message: "Dosya açıldı." };
                      })
                    }
                  >
                    <FileCode2 size={20} />
                    <span>{file.name}</span>
                    <small>{(file.size / 1024).toFixed(1)} KB</small>
                    <ChevronRight size={16} />
                  </button>
                ))}
              </div>
            ) : (
              empty(
                "Düzenlenebilir yapılandırma dosyası bulunamadı. Vanilla sunucularında bu normaldir.",
              )
            )}
            <div className="mc-info">
              <Shield size={16} />
              server.properties için Ayarlar bölümünü kullan. Parola ve
              çalıştırılabilir dosyalar bu editöre açık değildir.
            </div>
          </>
        )}
        {!loading && tab === "worlds" && data && (
          <>
            <div className="mc-section-heading">
              <div>
                <h3>Macera alanların.</h3>
                <p>
                  Aktif dünya: {data.current} · {data.levelType}
                </p>
              </div>
            </div>
            <div className="mc-card" style={{marginBottom:16}}>
              <h4>Dünyayı ZIP dosyasıyla değiştir</h4>
              <p className="mc-muted">Sunucuyla uyumlu Java Edition dünyası seç. ZIP kökünde veya tek dünya klasöründe level.dat bulunmalı. En fazla 300 MB. Sunucu durdurulur, tam güvenlik yedeği alınır ve yeni dünya yerleştirilir. İşlem sonunda sunucu kapalı kalır.</p>
              <p className="mc-muted">Oyuncuların bağlantısı kesilir. Yeni ZIP’te olmayan Nether/End eski dünyadan taşınmaz; yeni dünyaya göre oluşturulur. Bedrock dünyaları doğrudan desteklenmez.</p>
              <input style={{maxWidth:"100%"}} type="file" aria-label="Dünya ZIP dosyası" accept=".zip,application/zip" disabled={working} onChange={e=>{setWorldFile(e.target.files?.[0]||null);e.target.value='';}}/>
              {worldFile&&<p className="mc-muted">{worldFile.name} · {(worldFile.size/1024/1024).toFixed(1)} MB</p>}
              <button type="button" className="mc-button mc-primary" disabled={!worldFile||working} onClick={()=>ask('Dünyayı değiştir','Sunucu durdurulacak, mevcut dünyalar yedeklenecek ve seçtiğin dünya uygulanacak. Oyuncuların bağlantısı kesilecek. Sonrasında Başlat düğmesini kullanmalısın.',async()=>{if(!worldFile)return;const form=new FormData();form.append('file',worldFile);form.append('confirm','DÜNYAYI DEĞİŞTİR');await action(async()=>{setWorldProgress(0);try{return await uploadFile(api+'/worlds/import',form,getAuthHeaders(),setWorldProgress,api+'/staged-world');}finally{setWorldProgress(null);setWorldFile(null);}},true);},true,'DÜNYAYI DEĞİŞTİR')}>Yedekle ve dünyayı değiştir</button>
              {worldProgress!==null&&<p role="status">Dünya ZIP yükleniyor: %{worldProgress}</p>}
            </div>
            <div className="mc-plugin-grid">
              {data.worlds.map((world: any) => (
                <div className="mc-card" key={world.name}>
                  <div className="mc-plugin-symbol">
                    <Box size={24} />
                  </div>
                  <h4>
                    {world.name}{" "}
                    {world.active && <span className="mc-badge">AKTİF</span>}
                  </h4>
                  <p className="mc-muted">
                    {world.dimensions
                      .map(
                        (d: string) =>
                          ({
                            region: "Üst dünya",
                            "DIM-1": "Nether",
                            DIM1: "End",
                            dimensions: "Özel boyutlar",
                          })[d] || d,
                      )
                      .join(" · ") || "Dünya klasörü"}
                  </p>
                </div>
              ))}
            </div>
            <form
              className="mc-card mc-player-form"
              onSubmit={(e) => {
                e.preventDefault();
                ask("Dünya ayarını uygula", worldCommand, () =>
                  sendCommand(worldCommand),
                );
              }}
            >
              <label>
                Canlı dünya kontrolü
                <select
                  value={worldCommand}
                  onChange={(e) => setWorldCommand(e.target.value)}
                >
                  {[
                    ["time set day", "Saati gündüz yap"],
                    ["time set night", "Saati gece yap"],
                    ["weather clear", "Havayı aç"],
                    ["weather rain", "Yağmur başlat"],
                    ["weather thunder", "Fırtına başlat"],
                    ["difficulty peaceful", "Zorluk: Barışçıl"],
                    ["difficulty easy", "Zorluk: Kolay"],
                    ["difficulty normal", "Zorluk: Normal"],
                    ["difficulty hard", "Zorluk: Zor"],
                    ["gamerule keepInventory true", "Ölünce eşyalar korunsun"],
                    ["gamerule keepInventory false", "Ölünce eşyalar düşsün"],
                    [
                      "gamerule doDaylightCycle false",
                      "Gündüz/gece döngüsünü durdur",
                    ],
                    [
                      "gamerule doDaylightCycle true",
                      "Gündüz/gece döngüsünü başlat",
                    ],
                    [
                      "gamerule mobGriefing false",
                      "Yaratıkların blok hasarını kapat",
                    ],
                    [
                      "gamerule mobGriefing true",
                      "Yaratıkların blok hasarını aç",
                    ],
                    ["save-all flush", "Tüm dünyaları diske kaydet"],
                    ["seed", "Dünya seed bilgisini göster"],
                    ["datapack list", "Veri paketlerini listele"],
                  ].map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
              <button
                className="mc-button mc-primary"
                disabled={!status?.rcon?.ready || working}
              >
                Uygula <Check size={16} />
              </button>
            </form>
            {output.length > 0 && (
              <div className="mc-card">
                <h4>Son komut yanıtı</h4>
                <pre
                  style={{
                    whiteSpace: "pre-wrap",
                    overflowWrap: "anywhere",
                    fontSize: 12,
                    color: "#cce6b7",
                  }}
                >
                  {output[output.length - 1].text}
                </pre>
              </div>
            )}
            <div className="mc-info">
              <Shield size={16} />
              Dünya ZIP aktarımı önce tam güvenlik yedeği oluşturur. Aktarım
              sonunda sunucu kapalı kalır; Başlat düğmesiyle açabilirsin.
              Sunucuyla aynı veya uyumlu Minecraft sürümünde bir dünya kullan.
            </div>
          </>
        )}
        {tab==="mods" && !loading && <div className="mc-pack-grid">
          <section className="mc-card">
            <div className="mc-eyebrow">MOD PAKETLERİ</div>
            <h4>Sunucuya paket kur</h4>
            <label className="mc-drop" onDragOver={e=>e.preventDefault()} onDrop={e=>{
              e.preventDefault();if(!working) choosePack(e.dataTransfer.files[0]);
            }}>
              <UploadCloud size={32}/>
              <strong>{pack?.name || "Dosya seç veya buraya bırak"}</strong>
              <span>{pack?formatSize(pack.size):"ZIP veya MRPACK · En fazla 300 MB"}</span>
              <input type="file" disabled={working} accept=".zip,.mrpack" aria-label="Mod paketi seç" onChange={e=>{choosePack(e.target.files?.[0]);e.target.value="";}}/>
            </label>
            {packProgress!==null && <p>Yükleniyor %{packProgress} <progress value={packProgress} max={100}/></p>}
            <p className="mc-muted">ZIP içinde mods/ klasörü veya doğrudan mod JAR dosyaları bulunmalı. MRPACK için Modrinth üzerinden sunucuya uygun modlar indirilir.</p>
            <p className="mc-muted">Minecraft sürümü, Fabric / Forge gibi mod yükleyicileri ve yapılandırma dosyaları değişmez. Paketin bunlarla uyumunu kontrol et. Kurulum tüm mods klasörünü değiştirir.</p>
            {!stopped && <p className="mc-info">Kurulum için önce üstteki Durdur düğmesini kullan.</p>}
            <div className="mc-tools">
              <button className="mc-button mc-primary" disabled={!pack||working||!stopped} onClick={installPack}>Yedekle ve kur</button>
              {pack && <button className="mc-button" disabled={working} onClick={()=>setPack(null)}>Seçimi kaldır</button>}
              <button className="mc-button" onClick={()=>navigate("backups")}>Yedeklere git</button>
            </div>
          </section>
          <section className="mc-card"><h4>Kurulu modlar <span className="mc-badge">{Array.isArray(data)?data.length:"—"}</span></h4>
            <input placeholder="Mod ara…" aria-label="Kurulu modlarda ara" value={modSearch} onChange={e=>setModSearch(e.target.value)}/>
            {Array.isArray(data) && <div className="mc-mod-list">
              {data.filter((name:string)=>name.toLowerCase().includes(modSearch.toLowerCase())).map((name:string)=><div key={name}><Box size={16}/>{name}</div>)}
              {!data.length && <p className="mc-muted">mods klasöründe JAR dosyası yok.</p>}
            </div>}
          </section>
        </div>}
        {!loading && tab === "plugins" && data && (
          <>
            <div className="mc-section-heading">
              <div>
                <h3>Eklenti kütüphanesi</h3>
                <p>
                  Yüklü JAR dosyalarını yönet. Değişiklikler sonraki başlatmada
                  uygulanır.
                </p>
              </div>
              <span className="mc-badge">{data.length} EKLENTİ</span>
            </div>
            {stoppedTip}
            {data.length ? (
              <div className="mc-plugin-grid">
                {data.map((plugin: any) => (
                  <div className="mc-card mc-plugin" key={plugin.name}>
                    <div className="mc-plugin-symbol">
                      <Plug size={23} />
                    </div>
                    <h4>{plugin.name.replace(/\.jar(\.disabled)?$/, "")}</h4>
                    <p>
                      {formatSize(plugin.size)}{" "}
                      <span className="mc-badge">
                        {plugin.enabled ? "Etkin" : "Devre dışı"}
                      </span>
                    </p>
                    <button
                      className="mc-button"
                      disabled={!stopped || working}
                      onClick={() =>
                        ask("Eklenti durumunu değiştir", plugin.name, () =>
                          action(
                            () =>
                              mcRequest("/plugins/toggle", "POST", {
                                name: plugin.name,
                              }),
                            true,
                          ),
                        )
                      }
                    >
                      {plugin.enabled ? "Devre dışı bırak" : "Etkinleştir"}
                    </button>
                  </div>
                ))}
              </div>
            ) : (
              empty(
                "Yüklü eklenti bulunamadı. Eklentiler Paper / Spigot gibi uyumlu sunucu yazılımlarında çalışır.",
              )
            )}
            <div className="mc-card">
              <h4>Yeni eklenti ve yazılım</h4>
              <p className="mc-muted">
                Eklentileri güvenilir kaynaktan indirip VDS’de plugins klasörüne
                yükle. Sunucu yazılımı ve sürüm yükseltmeleri dünya uyumluluğu
                gerektirir; önce tam yedek al.
              </p>
              <a
                href="https://papermc.io/downloads"
                target="_blank"
                rel="noreferrer"
                className="mc-text-button"
              >
                Paper resmi indirmeleri <ArrowUpRight size={15} />
              </a>
            </div>
          </>
        )}
        {!loading && tab === "backups" && data && (
          <>
            <div className="mc-section-heading">
              <div>
                <h3>Her maceranın bir güvencesi.</h3>
                <p>
                  Dünya, oyuncu verileri, ayarlar ve eklentiler birlikte
                  yedeklenir.
                </p>
              </div>
              <button
                className="mc-button mc-primary"
                disabled={!stopped || working}
                onClick={() => void action(() => mcRequest("/backups", "POST"))}
              >
                <HardDrive size={16} />
                Yedek oluştur
              </button>
            </div>
            {stoppedTip}
            <div className="mc-info">
              <Shield size={17} />
              Geri yükleme öncesinde mevcut sunucunun ayrıca güvenlik yedeği
              alınır. Sunucu otomatik başlatılmaz.
            </div>
            {data.length ? (
              <div className="mc-card">
                {data.map((backup: any) => (
                  <div className="mc-backup-row" key={backup.name}>
                    <div className="mc-backup-icon">
                      <HardDrive size={19} />
                    </div>
                    <div>
                      <strong>{date(backup.createdAt)}</strong>
                      <small>{formatSize(backup.size)}</small>
                      <code>{backup.name}</code>
                    </div>
                    <button
                      className="mc-button mc-icon-button"
                      aria-label={`${date(backup.createdAt)} yedeğini indir`}
                      disabled={working}
                      onClick={() => void download(backup.name)}
                    >
                      <Download size={16} />
                    </button>
                    <button
                      className="mc-button"
                      disabled={!stopped || working}
                      onClick={() =>
                        ask(
                          "Dünya geri yüklensin mi?",
                          `${date(backup.createdAt)} tarihindeki sunucu durumuna dönülecek. Yeni ilerlemeler mevcut dünya üzerinden kaldırılacak. Onaylamak için GERİ YÜKLE yaz.`,
                          () =>
                            action(() =>
                              mcRequest("/backups/restore", "POST", {
                                name: backup.name,
                                confirm: "GERİ YÜKLE",
                              }),
                            ),
                          true,
                          "GERİ YÜKLE",
                        )
                      }
                    >
                      <RotateCcw size={15} />
                      <span>Geri yükle</span>
                    </button>
                  </div>
                ))}
              </div>
            ) : (
              empty(
                "Henüz yedek yok. İlk yedeğini oluşturarak dünyanı güvenceye al.",
              )
            )}
            <p className="mc-muted">
              Yedekler parolalar içerebilir. Yalnızca güvendiğin yerde sakla.
              Eski yedekler otomatik silinmez.
            </p>
          </>
        )}
        {!loading && tab === "schedule" && data && (
          <>
            <div className="mc-section-heading">
              <div>
                <h3>Sunucun kendi ritminde.</h3>
                <p>Her gün aynı saatte çalışan bir sunucu işlemi.</p>
              </div>
            </div>
            <form
              className="mc-card mc-schedule"
              onSubmit={(e) => {
                e.preventDefault();
                ask(
                  "Zamanlamayı kaydet",
                  `Her gün ${data.time}, İstanbul saati · ${data.action === "restart" ? "Yeniden başlatma oyuncuları sunucudan çıkarır." : "Yedekleme yalnızca sunucu kapalıysa çalışır."}`,
                  () => action(() => mcRequest("/schedule", "PUT", data), true),
                );
              }}
            >
              <label className="mc-setting">
                <span>
                  Günlük otomasyon<small>Europe/Istanbul</small>
                </span>
                <input
                  className="mc-toggle"
                  type="checkbox"
                  role="switch"
                  checked={data.enabled}
                  onChange={(e) => {
                    setDirty(true);
                    setData({ ...data, enabled: e.target.checked });
                  }}
                />
              </label>
              <label>
                Çalışma saati
                <input
                  type="time"
                  required
                  value={data.time}
                  onChange={(e) => {
                    setDirty(true);
                    setData({ ...data, time: e.target.value });
                  }}
                />
              </label>
              <label>
                Yapılacak işlem
                <select
                  value={data.action}
                  onChange={(e) => {
                    setDirty(true);
                    setData({ ...data, action: e.target.value });
                  }}
                >
                  <option value="backup">
                    Tam yedek al (sunucu kapalı olmalı)
                  </option>
                  <option value="restart">Sunucuyu yeniden başlat</option>
                </select>
              </label>
              <div className="mc-info">
                <Clock3 size={17} />
                KapsApp çalışır durumda olmalı. Kaçırılan işlemler sonradan
                çalıştırılmaz. Sonuçlar işlem geçmişine kaydedilir.
              </div>
              <button
                className="mc-button mc-primary"
                disabled={working || !dirty}
              >
                <Save size={16} />
                Zamanlamayı kaydet
              </button>
            </form>
          </>
        )}
        {!loading && tab === "history" && data && (
          <>
            <div className="mc-section-heading">
              <div>
                <h3>İşlem geçmişi</h3>
                <p>
                  Son 100 yönetim kaydı. Başlatılan işlem ve sonuç kayıtları
                  ayrı gösterilir.
                </p>
              </div>
            </div>
            {data.length ? (
              <div className="mc-card mc-history">
                {data.map((entry: any, i: number) => (
                  <div key={i}>
                    <span className="mc-history-dot" />
                    <div>
                      <strong>{entry.action}</strong>
                      <p>{entry.detail}</p>
                      <small>
                        {entry.actor} · {date(entry.time)}
                      </small>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              empty("Henüz yönetim işlemi kaydedilmedi.")
            )}
          </>
        )}
        {tab === "connection" && (
          <>
            <div className="mc-section-heading">
              <div>
                <h3>Bağlantı ve kurulum</h3>
                <p>KapsCraft, KapsApp ile aynı VDS’de çalışır.</p>
              </div>
            </div>
            <div className="mc-card">
              <h4>Bağlantı kontrol listesi</h4>
              {[
                ["Minecraft servisi", status?.checks?.service],
                ["Sunucu dosyaları", status?.checks?.directory],
                ["RCON yapılandırması", status?.rcon?.configured],
                ["Canlı konsol bağlantısı", status?.rcon?.ready],
              ].map(([label, ok]) => (
                <div className="mc-check-row" key={String(label)}>
                  {ok ? (
                    <CheckCircle2 size={18} className="mc-success" />
                  ) : (
                    <Clock3 size={18} />
                  )}
                  <span>{label}</span>
                  <small>{ok ? "Hazır" : "Kontrol gerekli"}</small>
                </div>
              ))}
              {status?.rcon?.error && (
                <p className="mc-muted">{status.rcon.error}</p>
              )}
            </div>
            <div className="mc-card mc-setup">
              <h4>1. RCON’u etkinleştir</h4>
              <p>
                Sunucuyu durdur. VDS’de{" "}
                <code>/opt/minecraft/server.properties</code> dosyasına
                aşağıdaki değerleri ekle veya güncelle. Uzun, benzersiz bir
                parola seç.
              </p>
              <pre>
                {
                  "enable-rcon=true\nrcon.port=25575\nrcon.password=UZUN_BENZERSIZ_PAROLAN\nbroadcast-rcon-to-ops=false"
                }
              </pre>
              <h4>2. Yerel bağlantıyı koru</h4>
              <p>
                25575/TCP portunu güvenlik duvarında dış erişime kapat. Panel
                yalnızca 127.0.0.1 üzerinden bağlanır. Minecraft sürümüne bağlı
                olarak RCON tüm ağ arayüzlerini dinleyebilir.
              </p>
              <h4>3. Servisi başlat</h4>
              <p>
                KapsApp sürecinin Minecraft dosyalarında okuma/yazma, Minecraft
                servisini yönetme ve yedek oluşturma izni olmalı. Ayrıntılar
                depodaki <code>docs/MINECRAFT_PANEL.md</code> dosyasında.
              </p>
              <h4>4. Oyuncu adresini tanımla</h4>
              <p>
                KapsApp ortam değişkenlerinde <code>MC_PUBLIC_ADDRESS</code>{" "}
                değerini oyuncuların bağlandığı gerçek adres olarak ayarla. Alan
                adı kullanmak için DNS’in ayrıca yapılandırılması gerekir.
              </p>
              <p className="mc-muted">
                Varsayılan servis: {status?.service || "minecraft.service"} ·
                Klasör: /opt/minecraft
              </p>
            </div>
          </>
        )}
      </main>
      <footer className="mc-footer">
        <span>
          <Shield size={13} /> Emirgan / ROOT erişimi
        </span>
        <span>KAPSMC · JAVA + BEDROCK EDITION</span>
      </footer>
      {confirm && (
        <div
          className="mc-modal-backdrop"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget && !busy) setConfirm(null);
          }}
        >
          <div
            ref={dialog}
            className="mc-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="mc-confirm-title"
            aria-describedby="mc-confirm-detail"
          >
            <div className="mc-modal-icon">
              {confirm.destructive ? (
                <AlertTriangle size={25} />
              ) : (
                <Shield size={25} />
              )}
            </div>
            <h3 id="mc-confirm-title">{confirm.title}</h3>
            <p id="mc-confirm-detail">{confirm.detail}</p>
            {confirm.phrase && (
              <input
                aria-label={`Onay için ${confirm.phrase} yaz`}
                value={confirmation}
                onChange={(e) => setConfirmation(e.target.value)}
                placeholder={confirm.phrase}
                autoComplete="off"
              />
            )}
            <div className="mc-modal-actions">
              <button
                className="mc-button"
                disabled={busy}
                onClick={() => setConfirm(null)}
              >
                Vazgeç
              </button>
              <button
                className={`mc-button ${confirm.destructive ? "mc-danger" : "mc-primary"}`}
                disabled={
                  busy ||
                  Boolean(confirm.phrase && confirmation !== confirm.phrase)
                }
                onClick={async () => {
                  const run = confirm.run;
                  setConfirm(null);
                  await run();
                }}
              >
                Onayla <Check size={16} />
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
