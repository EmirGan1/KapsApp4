import React, {
  Children,
  isValidElement,
  useEffect,
  useRef,
  useState,
} from "react";
import { ChevronDown, LayoutGrid, Search, Star, X } from "lucide-react";
import "./PageMenu.css";

type Page = React.ReactElement<{
  label: string;
  to: string;
  active: boolean;
  badge?: number;
  dotBadge?: boolean;
}>;
const fold = (s: string) =>
  s
    .toLocaleLowerCase("tr")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replaceAll("ı", "i");
const groups = [
  [
    "Günlük",
    "/",
    "/ajanda",
    "/duyurular",
    "/bildirimler",
    "/hava-durumu",
    "/gezi-planlama",
  ],
  [
    "Dersler ve IB",
    "/dersler",
    "/dersler/kaps-german",
    "/ib-m27-sinavlari",
    "/kapsapp-ai",
    "/ai-checker",
    "/ib-hesaplayici",
    "/ayvalik-cas",
  ],
  [
    "Sosyal",
    "/sohbetler",
    "/genel-sohbet",
    "/sesli-sohbet",
    "/akis",
    "/arkadaslar",
    "/harita",
  ],
  [
    "Oyunlar",
    "/oyunlar",
    "/oyunlar?oyun=kapinator",
    "/kapsmc",
    "/yilbasi-cekilisi",
  ],
  ["Hesap", "/emirgan", "/profil", "/ayarlar"],
];
function category(url: string) {
  return groups.find((g) => g.includes(url))?.[0] ?? "Dersler ve IB";
}
function saved(key: string) {
  try {
    const a = JSON.parse(localStorage.getItem(key) ?? "null");
    if (Array.isArray(a))
      return a.filter((x) => typeof x === "string") as string[];
  } catch {}
  return ["/", "/dersler", "/oyunlar"];
}
export default function PageMenu({
  children,
  collapsed = false,
  userId,
  tablet = false,
}: {
  children: React.ReactNode;
  collapsed?: boolean;
  userId: number;
  tablet?: boolean;
}) {
  const key = "kaps-pages-v1-" + userId;
  const dialog = useRef<HTMLDialogElement>(null);
  const [query, search] = useState("");
  const [pins, setPins] = useState(() => saved(key));
  const [show, setShow] = useState(false);
  useEffect(() => {
    const sync = () => setPins(saved(key));
    window.addEventListener("kaps:pins", sync);
    return () => window.removeEventListener("kaps:pins", sync);
  }, [key]);
  const [closed, setClosed] = useState<string[]>([]);
  const pages = Children.toArray(children).filter((x): x is Page =>
    isValidElement(x),
  );
  const term = collapsed ? "" : fold(query.trim());
  const matches = pages.filter(({ props: p }) =>
    fold(p.label + " " + p.to + " " + category(p.to)).includes(term),
  );
  const star = (url: string) => {
    const next = pins.includes(url)
      ? pins.filter((x) => x !== url)
      : [...pins, url];
    setPins(next);
    try {
      localStorage.setItem(key, JSON.stringify(next));
      window.dispatchEvent(new Event("kaps:pins"));
    } catch {}
  };
  const nav = (
    <nav
      aria-label="Sayfalar"
      className={"pg-menu " + (collapsed ? "pg-mini" : "")}
      onClick={(e) => {
        if ((e.target as Element).closest("a")) {
          search("");
          dialog.current?.close();
        }
      }}
    >
      {!collapsed && (
        <label className="pg-search">
          <Search size={16} />
          <input
            placeholder="Sayfa bul…"
            aria-label="Sayfa bul"
            value={query}
            onChange={(e) => search(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape" && query) {
                e.preventDefault();
                search("");
              }
              if (e.key === "Enter") {
                e.preventDefault();
                e.currentTarget
                  .closest("nav")
                  ?.querySelector<HTMLAnchorElement>("a")
                  ?.click();
              }
            }}
          />
          {query && (
            <button
              type="button"
              aria-label="Aramayı temizle"
              onClick={() => search("")}
            >
              <X size={16} />
            </button>
          )}
        </label>
      )}
      {!matches.length && <p className="pg-zero">Sayfa bulunamadı.</p>}
      <div className="pg-groups">
        {(term
          ? ["Sonuçlar"]
          : ["Sabitlenenler", ...groups.map((g) => g[0])]
        ).map((section) => {
          const pinned = section === "Sabitlenenler";
          const items = term
            ? matches
            : matches.filter(({ props: p }) =>
                pinned
                  ? pins.includes(p.to)
                  : !pins.includes(p.to) && category(p.to) === section,
              );
          if (!items.length) return null;
          if (!term)
            items.sort((a, b) => {
              const order = pinned
                ? pins
                : groups.find((g) => g[0] === section)!;
              return order.indexOf(a.props.to) - order.indexOf(b.props.to);
            });
          const hidden = !collapsed && !term && closed.includes(section);
          const notify = items.some(({ props: p }) => p.badge || p.dotBadge);
          return (
            <section key={section}>
              {!collapsed && (
                <button
                  type="button"
                  className="pg-heading"
                  aria-expanded={!hidden}
                  disabled={!!term}
                  onClick={() =>
                    setClosed(
                      hidden
                        ? closed.filter((x) => x !== section)
                        : [...closed, section],
                    )
                  }
                >
                  {pinned && <Star size={13} fill="currentColor" />}
                  {section}
                  {hidden && notify && <i />}
                  {!term && <ChevronDown size={15} />}
                </button>
              )}
              {!hidden &&
                items.map((page) => (
                  <div key={page.props.to} className="pg-row">
                    {page}
                    {!collapsed && (
                      <button
                        type="button"
                        className="pg-star"
                        aria-label={
                          page.props.label +
                          (pins.includes(page.props.to)
                            ? " sabitlemesini kaldır"
                            : " sayfasını sabitle")
                        }
                        aria-pressed={pins.includes(page.props.to)}
                        onClick={() => star(page.props.to)}
                      >
                        <Star
                          size={15}
                          fill={
                            pins.includes(page.props.to)
                              ? "currentColor"
                              : "none"
                          }
                        />
                      </button>
                    )}
                  </div>
                ))}
            </section>
          );
        })}
      </div>
    </nav>
  );
  if (!tablet) return nav;
  return (
    <div className="hidden md:block lg:hidden">
      <button
        type="button"
        className="pg-open"
        onClick={() => {
          setPins(saved(key));
          setShow(true);
          dialog.current?.showModal();
        }}
      >
        <LayoutGrid size={17} /> Sayfalar
      </button>
      <dialog
        ref={dialog}
        className="pg-dialog"
        aria-label="Sayfa seç"
        onClose={() => {
          search("");
          setShow(false);
        }}
        onClick={(e) => {
          if (e.target === dialog.current) dialog.current.close();
        }}
      >
        <div>
          <header>
            Sayfalar
            <button
              type="button"
              aria-label="Kapat"
              onClick={() => dialog.current?.close()}
            >
              <X size={19} />
            </button>
          </header>
          {show && nav}
        </div>
      </dialog>
    </div>
  );
}
