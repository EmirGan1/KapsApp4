import { NEW_YEAR_DRAW_ENABLED } from "./shared/seasonalFeatures";
import { safeDecodeURI } from "./utils/safeUri";

export { safeDecodeURI };

// Centralized Route Configuration & SEO Metadata for KapsApp

export type AppTab = "minecraft" | "german" | "travel" | "ib-m27" | "dashboard" | "chats" | "announcements" | "agenda" | "global" | "feed" | "folders" | "friends" | "profile" | "notifications" | "subject" | "games" | "voice" | "map" | "admin" | "weather" | "snow-forecast" | "ib-calculator" | "ai-checker" | "kapsapp-ai" | "ayvalik-cas" | "new-year-draw" | "settings";

export interface RouteMeta {
  path: string;
  tab: AppTab;
  title: string;
  description: string;
  keywords?: string;
  canonical: string;
  requiresAuth?: boolean;
  adminOnly?: boolean;
  noindex?: boolean;
}

export const APP_ROUTES: Record<string, RouteMeta> = {
  minecraft: { path: '/kapsmc', tab: 'minecraft', title: 'KapsMC Sunucu | KapsApp', description: 'KapsMC sunucu durumu, bağlantı bilgileri ve çevrimiçi oyuncular.', canonical: 'https://kapsapp.online/kapsmc', requiresAuth: true, noindex: true },
  ibM27: {
    path: "/ib-m27-sinavlari",
    tab: "ib-m27",
    title: "IB M27 Resmi Sınav Takvimi (Nisan – Mayıs 2027) | KapsApp",
    description: "IB Diploma Programı Mayıs 2027 (M27) resmi sınav tarihleri, ilk sınava canlı geri sayım ve ders rollerinize göre kişiselleştirilmiş sınav ajandası.",
    canonical: "https://kapsapp.online/ib-m27-sinavlari",
  },
  home: {
    path: "/",
    tab: "dashboard",
    title: "KapsApp Online | Akademik ve Sosyal Platform",
    description: "KapsApp Online; öğrenciler ve topluluklar için mesajlaşma, sesli ve görüntülü sohbet, ders kaynakları, IB araçları, canlı harita ve çok oyunculu web oyunlarını bir araya getiren platformdur.",
    canonical: "https://kapsapp.online/",
  },
  newYearDraw: {
    path: "/yilbasi-cekilisi",
    tab: "new-year-draw",
    title: "Yılbaşı Çekilişi 2026 | KapsApp",
    description: "KapsApp Yılbaşı Çekilişi 2026 canlı kura sahnesi, senkronize geri sayım ve gizli eşleşme açıklaması.",
    canonical: "https://kapsapp.online/yilbasi-cekilisi",
  },
  ayvalikCas: {
    path: "/ayvalik-cas",
    tab: "ayvalik-cas",
    title: "Ayvalık CAS Gezisi — Tamamlandı | KapsApp",
    description: "Tamamlanan Ayvalık CAS Projesi 2026 gezi arşivi; program, anılar, sohbet ve medya galerisi.",
    canonical: "https://kapsapp.online/ayvalik-cas",
  },
  chats: {
    path: "/sohbetler",
    tab: "chats",
    title: "Sohbetler ve Mesajlar | KapsApp",
    description: "KapsApp özel mesajlaşma ve grup sohbetleri. Arkadaşlarınızla güvenli, hızlı ve anlık iletişim kurun.",
    canonical: "https://kapsapp.online/sohbetler",
  },
  globalChat: {
    path: "/genel-sohbet",
    tab: "global",
    title: "Genel Sohbet | KapsApp",
    description: "KapsApp öğrencileri için gerçek zamanlı genel sohbet ve yardımlaşma alanı. Tüm okul ve toplulukla anında iletişime geçin.",
    canonical: "https://kapsapp.online/genel-sohbet",
  },
  courses: {
    path: "/dersler",
    tab: "folders",
    title: "Dersler ve Not Paylaşımı | KapsApp",
    description: "IB müfredatına uygun ders materyalleri, çalışma klasörleri, PDF notları ve akademik paylaşım merkezi.",
    canonical: "https://kapsapp.online/dersler",
  },
  games: {
    path: "/oyunlar",
    tab: "games",
    title: "Oyunlar ve Eğlence | KapsApp",
    description: "KapsPool 8-Ball Bilardo, Party Mode turnuvaları, Klasik Okey, 101 Okey, Batak ve çok oyunculu masa oyunları.",
    canonical: "https://kapsapp.online/oyunlar",
  },
  weather: {
    path: "/hava-durumu",
    tab: "weather",
    title: "Hava Durumu ve Kampüs Rehberi | KapsApp",
    description: "İstanbul ve okul lokasyonu anlık hava durumu, saatlik tahminler, yağış uyarıları ve yapay zeka destekli giyim önerileri.",
    canonical: "https://kapsapp.online/hava-durumu",
  },
  snowForecast: {
    path: "/hava-durumu/kar-tahmini",
    tab: "snow-forecast",
    title: "Kar Tahmini & Çoklu Model Analizi | KapsApp",
    description: "Çoklu meteorolojik model destekli kar yağışı, kar birikimi, yerde tutma ve tahmini okul tatili olasılığı analizi.",
    canonical: "https://kapsapp.online/hava-durumu/kar-tahmini",
  },
  profile: {
    path: "/profil",
    tab: "profile",
    title: "Profil ve İstatistikler | KapsApp",
    description: "Kullanıcı profili, başarımlar, oyun çipleri, ekran süresi ve hesap ayarları.",
    canonical: "https://kapsapp.online/profil",
  },
  admin: {
    path: "/emirgan",
    tab: "admin",
    title: "Emirgan Yönetim Paneli | KapsApp",
    description: "KapsApp sistem yönetimi, kullanıcı yetkilendirme, cihaz banlama ve genel denetim merkezi.",
    canonical: "https://kapsapp.online/emirgan",
    adminOnly: true,
  },
  agenda: {
    path: "/ajanda",
    tab: "agenda",
    title: "Ajanda ve Takvim | KapsApp",
    description: "Ders programı, sınav tarihleri, ödev takibi, zil saatleri ve aylık yemek menüsü takvimi.",
    canonical: "https://kapsapp.online/ajanda",
  },
  announcements: {
    path: "/duyurular",
    tab: "announcements",
    title: "Duyurular | KapsApp",
    description: "KapsApp topluluk duyuruları, etkinlik bildirimleri ve önemli okul güncellemeleri.",
    canonical: "https://kapsapp.online/duyurular",
  },
  ibCalculator: {
    path: "/ib-hesaplayici",
    tab: "ib-calculator",
    title: "KapsCulator - IB Diploma ve Puan Hesaplayıcı | KapsApp",
    description: "KapsApp KapsCulator - IB Diploma puan hesaplama aracı. Turkish A, English B, TITC, Math AA, Physics ve Digital Society sınav, IA ve diploma simülatörü.",
    canonical: "https://kapsapp.online/ib-hesaplayici",
  },
  kapsAppAi: {
    path: "/kapsapp-ai",
    tab: "kapsapp-ai",
    title: "KapsAI | KapsApp",
    description: "KapsApp sunucusunda çalışan Llama 3.2 ile yapay zeka sohbeti.",
    canonical: "https://kapsapp.online/kapsapp-ai",
    requiresAuth: true,
    noindex: true,
  },
  aiChecker: {
    path: "/ai-checker",
    tab: "ai-checker",
    title: "AI Metin Dedektörü | KapsApp",
    description: "Sunucu belleğinde çalışan yerel Desklib modeliyle İngilizce metin analizi. Metinler kalıcı olarak kaydedilmez.",
    canonical: "https://kapsapp.online/ai-checker",
    noindex: true,
  },
  feed: {
    path: "/akis",
    tab: "feed",
    title: "Sosyal Akış | KapsApp",
    description: "Öğrenci paylaşımları, soru-cevap tartışmaları, fotoğraflar ve sosyal etkileşim akışı.",
    canonical: "https://kapsapp.online/akis",
  },
  map: {
    path: "/harita",
    tab: "map",
    title: "Canlı Harita | KapsApp",
    description: "Gizlilik korumalı jeodezik canlı konum haritası ile kampüsteki ve şehirdeki arkadaşlarınızı keşfedin.",
    canonical: "https://kapsapp.online/harita",
  },
  voice: {
    path: "/sesli-sohbet",
    tab: "voice",
    title: "Sesli & Görüntülü Sohbet | KapsApp",
    description: "Düşük gecikmeli WebRTC tabanlı grup sesli kanalları ve görüntülü ders çalışma odaları.",
    canonical: "https://kapsapp.online/sesli-sohbet",
  },
  friends: {
    path: "/arkadaslar",
    tab: "friends",
    title: "Arkadaşlar | KapsApp",
    description: "Arkadaş listesi, istek yönetimi ve çevrimiçi durum takibi.",
    canonical: "https://kapsapp.online/arkadaslar",
  },
  notifications: {
    path: "/bildirimler",
    tab: "notifications",
    title: "Bildirimler | KapsApp",
    description: "Kişisel mesajlar, oyun davetleri ve sistem bildirimleri merkezi.",
    canonical: "https://kapsapp.online/bildirimler",
  },
  settings: {
    path: "/ayarlar",
    tab: "settings",
    title: "Ayarlar ve Tercihler | KapsApp",
    description: "KapsApp tema seçimi (Karanlık, Açık, Pembe, Lacivert), bildirimler, gizlilik ve hesap tercihleri.",
    canonical: "https://kapsapp.online/ayarlar",
  },
};

if (!NEW_YEAR_DRAW_ENABLED) delete APP_ROUTES.newYearDraw;

// Map URL pathname to internal Tab name
export function getTabFromPathname(pathname: string): {
  tab: AppTab;
  subject?: string;
  userId?: number;
} {
  if (/^\/gezi-planlama(?:\/|$)/.test(pathname)) return { tab: "travel" };
  if (pathname === "/dersler/kaps-german") return { tab: "german" };
  const cleanPath = pathname.replace(/\/+$/, "") || "/";

  // IB M27 Exam Schedule aliases
  if (
    cleanPath === "/ib-m27-sinavlari" ||
    cleanPath === "/ib-m27" ||
    cleanPath === "/m27" ||
    cleanPath === "/ib-sinavlari"
  ) {
    return { tab: "ib-m27" };
  }

  // Dynamic course folder route: /dersler/:courseId
  if (cleanPath.startsWith("/dersler/")) {
    const rawCourse = cleanPath.slice("/dersler/".length);
    const subject = safeDecodeURI(rawCourse);
    return { tab: "subject", subject };
  }

  if (/^\/gonderi\/\d+\/?$/.test(cleanPath)) return { tab: "feed" };

  // Dynamic user profile route: /profil/:userId
  if (cleanPath.startsWith("/profil/")) {
    const rawId = cleanPath.slice("/profil/".length);
    const userId = Number(rawId);
    if (!isNaN(userId) && userId > 0) {
      return { tab: "profile", userId };
    }
    return { tab: "profile" };
  }

  // Root path -> Dashboard (Ana Sayfa)
  if (cleanPath === "/" || cleanPath === "") {
    return { tab: "dashboard" };
  }

  // Settings path /ayarlar and /settings
  if (cleanPath === "/ayarlar" || cleanPath === "/settings") {
    return { tab: "settings" };
  }

  // Alternate admin path /admin
  if (cleanPath === "/admin" || cleanPath === "/emirgan") {
    return { tab: "admin" };
  }

  // Chats path /sohbetler and legacy /chats
  if (cleanPath === "/sohbetler" || cleanPath === "/chats") {
    return { tab: "chats" };
  }

  // KapIB calculator aliases
  if (cleanPath === "/ib-hesaplayici" || cleanPath === "/kapib" || cleanPath === "/ib-puan-hesaplayici" || cleanPath === "/ib") {
    return { tab: "ib-calculator" };
  }

  // Yılbaşı Çekilişi 2026 aliases
  if (cleanPath === "/yilbasi-cekilisi" || cleanPath === "/yilbasi" || cleanPath === "/cekilis" || cleanPath === "/new-year-draw") {
    return { tab: NEW_YEAR_DRAW_ENABLED ? "new-year-draw" : "dashboard" };
  }

  // Ayvalık CAS Gezi Paneli aliases (archived)
  if (cleanPath === "/ayvalik-cas" || cleanPath === "/ayvalik" || cleanPath === "/cas-ayvalik") {
    return { tab: "ayvalik-cas" };
  }

  // Snow Forecast aliases
  if (cleanPath === "/hava-durumu/kar-tahmini" || cleanPath === "/kar-tahmini" || cleanPath === "/snow-forecast") {
    return { tab: "snow-forecast" };
  }

  // Exact matches
  for (const key of Object.keys(APP_ROUTES)) {
    const meta = APP_ROUTES[key];
    if (meta.path === cleanPath) {
      return { tab: meta.tab };
    }
  }

  // Fallback to dashboard (home)
  return { tab: "dashboard" };
}

// Map internal Tab name to primary URL path
export function getPathFromTab(
  tab: AppTab,
  subject?: string | null,
  userId?: number | null,
  currentUserId?: number
): string {
  if (tab === "subject" && subject) {
    return `/dersler/${encodeURIComponent(subject)}`;
  }
  if (tab === "profile" && userId && currentUserId && userId !== currentUserId) {
    return `/profil/${userId}`;
  }

  switch (tab) {
    case "minecraft": return "/kapsmc";
    case "ib-m27": return "/ib-m27-sinavlari";
    case "travel": return "/gezi-planlama";
    case "german": return "/dersler/kaps-german";
    case "dashboard": return "/";
    case "new-year-draw": return NEW_YEAR_DRAW_ENABLED ? "/yilbasi-cekilisi" : "/";
    case "ayvalik-cas": return "/ayvalik-cas";
    case "chats": return "/sohbetler";
    case "global": return "/genel-sohbet";
    case "folders": return "/dersler";
    case "games": return "/oyunlar";
    case "weather": return "/hava-durumu";
    case "snow-forecast": return "/hava-durumu/kar-tahmini";
    case "profile": return "/profil";
    case "admin": return "/emirgan";
    case "agenda": return "/ajanda";
    case "announcements": return "/duyurular";
    case "ib-calculator": return "/ib-hesaplayici";
    case "kapsapp-ai": return APP_ROUTES.kapsAppAi.path;
    case "ai-checker": return "/ai-checker";
    case "feed": return "/akis";
    case "map": return "/harita";
    case "voice": return "/sesli-sohbet";
    case "friends": return "/arkadaslar";
    case "notifications": return "/bildirimler";
    case "settings": return "/ayarlar";
    default: return "/";
  }
}
