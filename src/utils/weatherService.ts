import {
  computeDaylightDurationTr,
  extractIsoDate,
  extractLocalHourMinute,
  formatTurkishDate,
  formatTurkishFullDate,
  getTurkishWeekday,
} from '../shared/snowForecast';

export interface WeatherLocation {
  name: string;
  district?: string;
  city?: string;
  country?: string;
  latitude: number;
  longitude: number;
  isDefault?: boolean;
}

export interface CurrentWeather {
  temperature: number;
  apparentTemperature: number;
  relativeHumidity: number;
  precipitation: number;
  rain: number;
  showers: number;
  snowfall: number;
  weatherCode: number;
  cloudCover: number;
  surfacePressure: number;
  windSpeed: number;
  windDirection: number;
  windGusts: number;
  isDay: boolean;
  time: string;
}

export interface HourlyForecastItem {
  time: string;
  date?: string;
  hourLabel: string;
  temperature: number;
  apparentTemperature: number;
  precipitationProbability: number;
  precipitation: number;
  rain?: number;
  snowfall?: number;
  relativeHumidity?: number;
  weatherCode: number;
  windSpeed: number;
  windGusts: number;
  uvIndex: number;
  visibility: number;
  isDay: boolean;
}

export interface DailyForecastItem {
  date: string;
  dayLabel: string;
  dateFormattedTr?: string;
  fullDateLabelTr?: string;
  weatherCode: number;
  temperatureMax: number;
  temperatureMin: number;
  apparentTemperatureMax: number;
  apparentTemperatureMin: number;
  precipitationSum: number;
  snowfallSum?: number;
  precipitationProbabilityMax: number;
  windSpeedMax: number;
  uvIndexMax: number;
  sunrise: string;
  sunset: string;
  daylightDurationTr?: string | null;
}

export interface WeatherAlert {
  id: string;
  severity: 'warning' | 'danger' | 'info';
  title: string;
  description: string;
  icon: string;
}

export interface WeatherData {
  location: WeatherLocation;
  timezone?: string;
  elevationM?: number | null;
  current: CurrentWeather;
  hourly: HourlyForecastItem[];
  allHourly?: HourlyForecastItem[];
  daily: DailyForecastItem[];
  alerts: WeatherAlert[];
  lastUpdated: number;
}

export interface WeatherInfoMeta {
  label: string;
  iconName: string;
  emoji: string;
  description: string;
  bgGradientDay: string;
  bgGradientNight: string;
}

export const WMO_WEATHER_MAP: Record<number, WeatherInfoMeta> = {
  0: {
    label: 'Açık',
    iconName: 'Sun',
    emoji: '☀️',
    description: 'Gökyüzü tamamen açık, pırıl pırıl güneşli.',
    bgGradientDay: 'from-sky-400 via-blue-500 to-indigo-600',
    bgGradientNight: 'from-slate-900 via-indigo-950 to-blue-950',
  },
  1: {
    label: 'Çoğunlukla Açık',
    iconName: 'CloudSun',
    emoji: '🌤️',
    description: 'Genel olarak açık, yer yer ince bulutlar.',
    bgGradientDay: 'from-sky-400 via-blue-500 to-indigo-500',
    bgGradientNight: 'from-slate-900 via-slate-800 to-indigo-950',
  },
  2: {
    label: 'Parçalı Bulutlu',
    iconName: 'CloudSun',
    emoji: '⛅',
    description: 'Güneş ve bulutlar bir arada.',
    bgGradientDay: 'from-blue-400 via-sky-500 to-slate-600',
    bgGradientNight: 'from-slate-900 via-slate-800 to-blue-950',
  },
  3: {
    label: 'Çok Bulutlu / Kapalı',
    iconName: 'Cloud',
    emoji: '☁️',
    description: 'Gökyüzü yoğun bulut örtüsüyle kaplı.',
    bgGradientDay: 'from-slate-500 via-slate-600 to-zinc-700',
    bgGradientNight: 'from-zinc-900 via-slate-900 to-neutral-950',
  },
  45: {
    label: 'Sisli',
    iconName: 'CloudFog',
    emoji: '🌫️',
    description: 'Görüş mesafesi düşük, yoğun sis tabakası.',
    bgGradientDay: 'from-slate-400 via-zinc-500 to-stone-600',
    bgGradientNight: 'from-zinc-900 via-neutral-900 to-slate-950',
  },
  48: {
    label: 'Kırağılı Sis',
    iconName: 'CloudFog',
    emoji: '🌫️',
    description: 'Buz parçacıklı yoğun sis.',
    bgGradientDay: 'from-slate-400 via-slate-500 to-cyan-700',
    bgGradientNight: 'from-slate-900 via-cyan-950 to-neutral-950',
  },
  51: {
    label: 'Hafif Çisenti',
    iconName: 'CloudDrizzle',
    emoji: '🌦️',
    description: 'Hafif ve ince taneli yağış.',
    bgGradientDay: 'from-sky-500 via-blue-600 to-slate-700',
    bgGradientNight: 'from-slate-900 via-blue-950 to-slate-900',
  },
  53: {
    label: 'Çisenti',
    iconName: 'CloudDrizzle',
    emoji: '🌧️',
    description: 'Orta kuvvette sürekli çisenti.',
    bgGradientDay: 'from-blue-500 via-slate-600 to-slate-700',
    bgGradientNight: 'from-slate-900 via-slate-950 to-blue-950',
  },
  55: {
    label: 'Yoğun Çisenti',
    iconName: 'CloudDrizzle',
    emoji: '🌧️',
    description: 'Görüşü etkileyen yoğun çisenti yağışı.',
    bgGradientDay: 'from-blue-600 via-slate-700 to-slate-800',
    bgGradientNight: 'from-slate-950 via-blue-950 to-black',
  },
  56: {
    label: 'Dondurucu Çisenti',
    iconName: 'CloudSnow',
    emoji: '🌨️',
    description: 'Yere çarptığında donan soğuk çisenti.',
    bgGradientDay: 'from-cyan-600 via-blue-700 to-slate-800',
    bgGradientNight: 'from-cyan-950 via-slate-950 to-black',
  },
  57: {
    label: 'Yoğun Dondurucu Çisenti',
    iconName: 'CloudSnow',
    emoji: '🌨️',
    description: 'Zemin donmasına sebep olan dondurucu yağış.',
    bgGradientDay: 'from-cyan-700 via-slate-700 to-slate-900',
    bgGradientNight: 'from-cyan-950 via-slate-950 to-black',
  },
  61: {
    label: 'Hafif Yağmurlu',
    iconName: 'CloudRain',
    emoji: '🌧️',
    description: 'Aralıklı hafif yağmur.',
    bgGradientDay: 'from-blue-500 via-sky-600 to-slate-700',
    bgGradientNight: 'from-slate-900 via-blue-950 to-slate-950',
  },
  63: {
    label: 'Orta Yağmurlu',
    iconName: 'CloudRain',
    emoji: '🌧️',
    description: 'Sürekli normal kuvvette yağmur.',
    bgGradientDay: 'from-blue-600 via-indigo-700 to-slate-800',
    bgGradientNight: 'from-blue-950 via-slate-900 to-black',
  },
  65: {
    label: 'Kuvvetli Yağmurlu',
    iconName: 'CloudRain',
    emoji: '🌧️',
    description: 'Şiddetli ve yoğun yağmur.',
    bgGradientDay: 'from-blue-700 via-indigo-800 to-slate-900',
    bgGradientNight: 'from-blue-950 via-indigo-950 to-black',
  },
  66: {
    label: 'Dondurucu Yağmur',
    iconName: 'CloudSnow',
    emoji: '🌨️',
    description: 'Hafif dondurucu yağmur, buzlanma riski.',
    bgGradientDay: 'from-cyan-600 via-blue-700 to-slate-800',
    bgGradientNight: 'from-cyan-950 via-slate-900 to-black',
  },
  67: {
    label: 'Kuvvetli Dondurucu Yağmur',
    iconName: 'CloudSnow',
    emoji: '🌨️',
    description: 'Kuvvetli buz yağmuru ve gizli buzlanma.',
    bgGradientDay: 'from-cyan-700 via-slate-800 to-slate-950',
    bgGradientNight: 'from-cyan-950 via-slate-950 to-black',
  },
  71: {
    label: 'Hafif Kar Yağışlı',
    iconName: 'CloudSnow',
    emoji: '❄️',
    description: 'Uçuşan hafif kar taneleri.',
    bgGradientDay: 'from-sky-300 via-indigo-400 to-slate-600',
    bgGradientNight: 'from-slate-900 via-slate-800 to-indigo-950',
  },
  73: {
    label: 'Kar Yağışlı',
    iconName: 'CloudSnow',
    emoji: '🌨️',
    description: 'Normal kuvvette lapa lapa kar yağışı.',
    bgGradientDay: 'from-indigo-400 via-slate-500 to-slate-700',
    bgGradientNight: 'from-indigo-950 via-slate-900 to-slate-950',
  },
  75: {
    label: 'Yoğun Kar Fırtınası',
    iconName: 'CloudSnow',
    emoji: '❄️',
    description: 'Zemini hızla kaplayan yoğun tipi ve kar.',
    bgGradientDay: 'from-slate-500 via-indigo-600 to-slate-800',
    bgGradientNight: 'from-slate-950 via-indigo-950 to-black',
  },
  77: {
    label: 'Kar Taneleri / Granül',
    iconName: 'CloudSnow',
    emoji: '🌨️',
    description: 'İnce sert kar kristalleri.',
    bgGradientDay: 'from-sky-400 via-slate-500 to-slate-700',
    bgGradientNight: 'from-slate-900 via-slate-950 to-black',
  },
  80: {
    label: 'Hafif Sağanak',
    iconName: 'CloudRain',
    emoji: '🌦️',
    description: 'Kısa süreli hafif sağanak geçişleri.',
    bgGradientDay: 'from-blue-400 via-indigo-600 to-slate-700',
    bgGradientNight: 'from-slate-900 via-blue-950 to-black',
  },
  81: {
    label: 'Sağanak Yağışlı',
    iconName: 'CloudRain',
    emoji: '🌧️',
    description: 'Kuvvetli ani sağanak yağmur.',
    bgGradientDay: 'from-blue-600 via-indigo-700 to-slate-800',
    bgGradientNight: 'from-blue-950 via-slate-950 to-black',
  },
  82: {
    label: 'Şiddetli Sağanak',
    iconName: 'CloudRain',
    emoji: '⛈️',
    description: 'Su baskını riski oluşturan şiddetli sağanak.',
    bgGradientDay: 'from-blue-700 via-indigo-800 to-slate-900',
    bgGradientNight: 'from-indigo-950 via-slate-950 to-black',
  },
  85: {
    label: 'Hafif Kar Sağanağı',
    iconName: 'CloudSnow',
    emoji: '🌨️',
    description: 'Aralıklı hafif kar sağanakları.',
    bgGradientDay: 'from-sky-400 via-indigo-500 to-slate-700',
    bgGradientNight: 'from-slate-900 via-indigo-950 to-black',
  },
  86: {
    label: 'Yoğun Kar Sağanağı',
    iconName: 'CloudSnow',
    emoji: '❄️',
    description: 'Ani ve kuvvetli kar sağanağı.',
    bgGradientDay: 'from-slate-500 via-indigo-700 to-slate-900',
    bgGradientNight: 'from-indigo-950 via-slate-950 to-black',
  },
  95: {
    label: 'Gök Gürültülü Fırtına',
    iconName: 'CloudLightning',
    emoji: '⛈️',
    description: 'Şimşek ve gök gürültüsü eşliğinde fırtına.',
    bgGradientDay: 'from-slate-700 via-indigo-900 to-slate-950',
    bgGradientNight: 'from-slate-950 via-indigo-950 to-black',
  },
  96: {
    label: 'Dolulu Fırtına',
    iconName: 'CloudLightning',
    emoji: '⛈️',
    description: 'Hafif dolu yağışlı gök gürültülü fırtına.',
    bgGradientDay: 'from-slate-800 via-indigo-900 to-slate-950',
    bgGradientNight: 'from-slate-950 via-purple-950 to-black',
  },
  99: {
    label: 'Şiddetli Dolulu Fırtına',
    iconName: 'CloudLightning',
    emoji: '⚡',
    description: 'Kuvvetli dolu ve şiddetli fırtına uyarısı!',
    bgGradientDay: 'from-purple-900 via-slate-900 to-black',
    bgGradientNight: 'from-purple-950 via-slate-950 to-black',
  },
};

export const DEFAULT_ISTANBUL_LOCATION: WeatherLocation = {
  name: 'İstanbul (Varsayılan Konum)',
  district: 'Fatih',
  city: 'İstanbul',
  country: 'Türkiye',
  latitude: 41.0082,
  longitude: 28.9784,
  isDefault: true,
};

export function getWeatherMeta(code: number, isDay = true): WeatherInfoMeta {
  const meta = WMO_WEATHER_MAP[code] || WMO_WEATHER_MAP[0];
  if (!isDay && code === 0) {
    return {
      ...meta,
      label: 'Açık Gece',
      iconName: 'Moon',
      emoji: '🌙',
      description: 'Gökyüzü açık, yıldızlı ve berrak bir gece.',
    };
  }
  return meta;
}

export function getUVLevelText(uv: number): { text: string; color: string; desc: string } {
  if (uv <= 2) return { text: 'Düşük', color: 'text-emerald-400', desc: 'Korunma gerektirmez, güvenle dışarı çıkabilirsiniz.' };
  if (uv <= 5) return { text: 'Orta', color: 'text-yellow-400', desc: 'Öğle saatlerinde gölgede kalın, şapka kullanın.' };
  if (uv <= 7) return { text: 'Yüksek', color: 'text-amber-500', desc: 'Güneş kremi ve gözlük kullanımı önerilir.' };
  if (uv <= 10) return { text: 'Çok Yüksek', color: 'text-rose-500', desc: '11:00 - 16:00 arası doğrudan güneşe çıkmaktan kaçının.' };
  return { text: 'Aşırı Tehlikeli', color: 'text-purple-400', desc: 'Tüm açık hava faaliyetlerinde azami korunun!' };
}

export function getWindDirectionText(degrees: number): string {
  const directions = ['Kuzey (K)', 'Kuzeydoğu (KD)', 'Doğu (D)', 'Güneydoğu (GD)', 'Güney (G)', 'Güneybatı (GB)', 'Batı (B)', 'Kuzeybatı (KB)'];
  const index = Math.round((degrees % 360) / 45) % 8;
  return directions[index];
}

/**
 * Reverse geocode coordinates using BigDataCloud's free reverse geocoding API with Turkish locale
 */
export async function reverseGeocode(lat: number, lon: number): Promise<{ district?: string; city?: string; displayName: string }> {
  try {
    const url = `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${lat}&longitude=${lon}&localityLanguage=tr`;
    const res = await fetch(url);
    if (!res.ok) throw new Error('Geocoding failed');
    const data = await res.json();

    const district = data.locality || data.localityInfo?.administrative?.[3]?.name || data.localityInfo?.administrative?.[2]?.name || '';
    const city = data.city || data.principalSubdivision || '';
    const country = data.countryName || 'Türkiye';

    let displayName = '';
    if (district && city && district !== city) {
      displayName = `${district}, ${city}`;
    } else if (city) {
      displayName = `${city}, ${country}`;
    } else if (district) {
      displayName = `${district}, ${country}`;
    } else {
      displayName = `${lat.toFixed(2)}°K, ${lon.toFixed(2)}°D`;
    }

    return { district, city, displayName };
  } catch (err) {
    return {
      displayName: `${lat.toFixed(2)}°K, ${lon.toFixed(2)}°D`,
    };
  }
}

/**
 * Search locations via Open-Meteo Geocoding API
 */
export async function searchLocations(query: string): Promise<WeatherLocation[]> {
  if (!query || query.trim().length < 2) return [];
  try {
    const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(query.trim())}&count=6&language=tr&format=json`;
    const res = await fetch(url);
    if (!res.ok) return [];
    const data = await res.json();
    if (!data.results || !Array.isArray(data.results)) return [];

    return data.results.map((r: any) => ({
      name: `${r.name}${r.admin1 ? `, ${r.admin1}` : ''}${r.country ? ` (${r.country})` : ''}`,
      district: r.admin2 || r.admin1,
      city: r.name,
      country: r.country,
      latitude: r.latitude,
      longitude: r.longitude,
      isDefault: false,
    }));
  } catch {
    return [];
  }
}

/**
 * Analyze weather data to find critical meteorological warnings
 */
export function analyzeWeatherAlerts(current: CurrentWeather, hourly: HourlyForecastItem[], daily: DailyForecastItem[]): WeatherAlert[] {
  const alerts: WeatherAlert[] = [];

  // 1. High Wind / Wind Gust Alert
  if (current.windGusts >= 60 || current.windSpeed >= 45) {
    alerts.push({
      id: 'high-wind',
      severity: 'danger',
      title: '🌪️ Şiddetli Fırtına & Rüzgar Uyarısı',
      description: `Rüzgar hamlesi ${Math.round(current.windGusts)} km/s hızına ulaşıyor. Çatı uçması, ağaç devrilmesi ve ulaşımda aksamalara karşı tedbirli olun.`,
      icon: 'Wind',
    });
  } else if (current.windGusts >= 45 || current.windSpeed >= 32) {
    alerts.push({
      id: 'moderate-wind',
      severity: 'warning',
      title: '💨 Kuvvetli Rüzgar Uyarısı',
      description: `Rüzgar hızının ${Math.round(current.windSpeed)} km/s (${Math.round(current.windGusts)} km/s hamle) olması beklenmektedir.`,
      icon: 'Wind',
    });
  }

  // 2. Thunderstorm / Lightning Alert
  if ([95, 96, 99].includes(current.weatherCode)) {
    alerts.push({
      id: 'thunderstorm',
      severity: 'danger',
      title: '⚡ Gök Gürültülü Şiddetli Fırtına',
      description: 'Yıldırım düşmesi, ani su baskını ve yerel dolu riski mevcuttur. Açık alanlarda bulunmaktan kaçının.',
      icon: 'CloudLightning',
    });
  }

  // 3. Heavy Rain / Torrential Precipitation
  if (current.precipitation >= 8 || [65, 82].includes(current.weatherCode)) {
    alerts.push({
      id: 'heavy-rain',
      severity: 'danger',
      title: '🌊 Yoğun Sağanak Yağış & Su Baskını Tehlikesi',
      description: 'Kuvvetli yağış nedeniyle cadde ve sokaklarda su birikintisi, alt geçit tıkanmaları meydana gelebilir.',
      icon: 'CloudRain',
    });
  } else {
    // Check if rain probability is extremely high in next 6 hours
    const next6HoursRain = hourly.slice(0, 6).find((h) => h.precipitationProbability >= 80 && h.precipitation >= 2);
    if (next6HoursRain) {
      alerts.push({
        id: 'upcoming-rain',
        severity: 'warning',
        title: `🌧️ Yaklaşan Kuvvetli Yağış (${next6HoursRain.hourLabel})`,
        description: `Önümüzdeki saatlerde yağış olasılığı %${next6HoursRain.precipitationProbability} seviyesine çıkacaktır. Yanınıza şemsiye almayı unutmayın.`,
        icon: 'Umbrella',
      });
    }
  }

  // 4. Freezing / Ice / Snow
  if (current.temperature <= 0 || [71, 73, 75, 85, 86].includes(current.weatherCode)) {
    alerts.push({
      id: 'frost-snow',
      severity: 'warning',
      title: '❄️ Don ve Gizli Buzlanma Riski',
      description: `Hava sıcaklığı ${current.temperature}°C. Karayollarında ve yaya kaldırımlarında kayma tehlikesine karşı dikkatli olun.`,
      icon: 'CloudSnow',
    });
  }

  // 5. Extreme UV Alert (if current daytime or upcoming max)
  const todayMaxUV = daily[0]?.uvIndexMax || 0;
  if (todayMaxUV >= 8 && current.isDay) {
    alerts.push({
      id: 'uv-danger',
      severity: 'warning',
      title: `☀️ Çok Yüksek UV İndeksi (${todayMaxUV})`,
      description: 'Güneş ışınları tehlikeli seviyede. Açık tenlilerde güneş yanığı ve göz rahatsızlığı riski yüksektir.',
      icon: 'Sun',
    });
  }

  // 6. Dense Fog Alert
  if ([45, 48].includes(current.weatherCode) || (hourly[0]?.visibility && hourly[0].visibility < 1500)) {
    alerts.push({
      id: 'fog-warning',
      severity: 'warning',
      title: '🌫️ Yoğun Sis & Düşük Görüş Mesafesi',
      description: 'Görüş mesafesi belirgin şekilde düşmüştür. Araç kullananların takip mesafesini artırması önerilir.',
      icon: 'CloudFog',
    });
  }

  return alerts;
}

/**
 * Fetch complete weather forecast from Open-Meteo
 */
export function parseOpenMeteoWeatherResponse(
  data: any,
  lat: number,
  lon: number,
  locationName?: string
): WeatherData {
  // Current
  const current: CurrentWeather = {
    temperature: Math.round(data.current.temperature_2m),
    apparentTemperature: Math.round(data.current.apparent_temperature),
    relativeHumidity: data.current.relative_humidity_2m,
    precipitation: data.current.precipitation,
    rain: data.current.rain,
    showers: data.current.showers,
    snowfall: data.current.snowfall,
    weatherCode: data.current.weather_code,
    cloudCover: data.current.cloud_cover,
    surfacePressure: Math.round(data.current.surface_pressure || data.current.pressure_msl),
    windSpeed: Math.round(data.current.wind_speed_10m),
    windDirection: data.current.wind_direction_10m,
    windGusts: Math.round(data.current.wind_gusts_10m),
    isDay: Boolean(data.current.is_day),
    time: data.current.time,
  };

  // Current hour index in the location's local time (returned by timezone=auto)
  const currentIsoPrefix = String(data.current.time || '').substring(0, 13);
  let startHourIdx = Array.isArray(data.hourly?.time)
    ? data.hourly.time.findIndex((t: string) => t.startsWith(currentIsoPrefix))
    : -1;
  if (startHourIdx === -1) startHourIdx = 0;

  const buildHourlyItem = (i: number, markNow: boolean): HourlyForecastItem => {
    const rawTime = String(data.hourly.time[i] || '');
    const hourLabel = markNow ? 'Şimdi' : extractLocalHourMinute(rawTime);
    return {
      time: rawTime,
      date: extractIsoDate(rawTime),
      hourLabel,
      temperature: Math.round(data.hourly.temperature_2m[i]),
      apparentTemperature: Math.round(data.hourly.apparent_temperature[i]),
      precipitationProbability: data.hourly.precipitation_probability?.[i] || 0,
      precipitation: Number(data.hourly.precipitation?.[i] || 0),
      rain: Number(data.hourly.rain?.[i] || 0),
      snowfall: Number(data.hourly.snowfall?.[i] || 0),
      relativeHumidity:
        typeof data.hourly.relative_humidity_2m?.[i] === 'number'
          ? Math.round(data.hourly.relative_humidity_2m[i])
          : undefined,
      weatherCode: data.hourly.weather_code[i],
      windSpeed: Math.round(data.hourly.wind_speed_10m[i] || 0),
      windGusts: Math.round(data.hourly.wind_gusts_10m[i] || 0),
      uvIndex: Math.round(data.hourly.uv_index?.[i] || 0),
      visibility: Math.round((data.hourly.visibility?.[i] || 10000) / 1000), // in km
      isDay: Boolean(data.hourly.is_day?.[i]),
    };
  };

  const hourly: HourlyForecastItem[] = [];
  const totalHours = Math.min(startHourIdx + 36, data.hourly.time.length);
  for (let i = startHourIdx; i < totalHours; i++) {
    hourly.push(buildHourlyItem(i, i === startHourIdx));
  }

  // Full 7-Day Hourly breakdown (168 hours) in location's exact local timezone
  const allHourly: HourlyForecastItem[] = [];
  for (let i = 0; i < data.hourly.time.length; i++) {
    allHourly.push(buildHourlyItem(i, i === startHourIdx));
  }

  // Daily (7-day forecast) — strictly timezone-safe calendar weekday labels
  const daily: DailyForecastItem[] = [];
  for (let d = 0; d < Math.min(7, data.daily.time.length); d++) {
    const rawDate = String(data.daily.time[d] || '').slice(0, 10);
    const dayLabel = d === 0 ? 'Bugün' : d === 1 ? 'Yarın' : getTurkishWeekday(rawDate);
    const sunriseIso = data.daily.sunrise?.[d];
    const sunsetIso = data.daily.sunset?.[d];

    daily.push({
      date: rawDate,
      dayLabel,
      dateFormattedTr: formatTurkishDate(rawDate),
      fullDateLabelTr: formatTurkishFullDate(rawDate),
      weatherCode: data.daily.weather_code[d],
      temperatureMax: Math.round(data.daily.temperature_2m_max[d]),
      temperatureMin: Math.round(data.daily.temperature_2m_min[d]),
      apparentTemperatureMax: Math.round(data.daily.apparent_temperature_max[d]),
      apparentTemperatureMin: Math.round(data.daily.apparent_temperature_min[d]),
      precipitationSum: Number(data.daily.precipitation_sum?.[d] || 0),
      snowfallSum: Number(data.daily.snowfall_sum?.[d] || 0),
      precipitationProbabilityMax: data.daily.precipitation_probability_max?.[d] || 0,
      windSpeedMax: Math.round(data.daily.wind_speed_10m_max?.[d] || 0),
      uvIndexMax: Math.round(data.daily.uv_index_max?.[d] || 0),
      sunrise: sunriseIso ? extractLocalHourMinute(sunriseIso) : '06:00',
      sunset: sunsetIso ? extractLocalHourMinute(sunsetIso) : '19:30',
      daylightDurationTr: computeDaylightDurationTr(sunriseIso, sunsetIso),
    });
  }

  const alerts = analyzeWeatherAlerts(current, hourly, daily);

  return {
    location: {
      name: locationName || 'Bilinmeyen Konum',
      latitude: lat,
      longitude: lon,
    },
    timezone: typeof data.timezone === 'string' ? data.timezone : 'Europe/Istanbul',
    elevationM: typeof data.elevation === 'number' ? Math.round(data.elevation) : null,
    current,
    hourly,
    allHourly,
    daily,
    alerts,
    lastUpdated: Date.now(),
  };
}

/**
 * Extract hourly forecast items strictly matching a target ISO date (YYYY-MM-DD).
 * Never silently falls back to Day 0 hours when a future date is requested.
 */
export function getHourlyForecastForDate(
  weatherData: WeatherData | null,
  targetDate: string | null | undefined
): HourlyForecastItem[] {
  if (!weatherData) return [];
  const normalizedTarget = extractIsoDate(targetDate || '');
  const sourceList =
    weatherData.allHourly && weatherData.allHourly.length > 0
      ? weatherData.allHourly
      : weatherData.hourly;

  if (!normalizedTarget) {
    return weatherData.hourly;
  }

  return sourceList.filter((item) => {
    const itemDate = item.date || extractIsoDate(item.time);
    return itemDate === normalizedTarget;
  });
}

export async function fetchWeatherForecast(lat: number, lon: number, locationName?: string): Promise<WeatherData> {
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,relative_humidity_2m,apparent_temperature,is_day,precipitation,rain,showers,snowfall,weather_code,cloud_cover,pressure_msl,surface_pressure,wind_speed_10m,wind_direction_10m,wind_gusts_10m&hourly=temperature_2m,apparent_temperature,relative_humidity_2m,precipitation_probability,precipitation,rain,showers,snowfall,weather_code,wind_speed_10m,wind_gusts_10m,uv_index,visibility,is_day&daily=weather_code,temperature_2m_max,temperature_2m_min,apparent_temperature_max,apparent_temperature_min,sunrise,sunset,uv_index_max,precipitation_sum,snowfall_sum,precipitation_probability_max,wind_speed_10m_max&forecast_days=7&timezone=auto`;

  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Open-Meteo API hatası: ${res.status}`);
  }

  const data = await res.json();
  return parseOpenMeteoWeatherResponse(data, lat, lon, locationName);
}

/**
 * Storage helpers for caching weather data and active location
 */
const WEATHER_CACHE_KEY = 'kaps_weather_cached_data';
const WEATHER_LOCATION_KEY = 'kaps_weather_active_location';

export function getCachedWeather(expectedLocation?: WeatherLocation | null): WeatherData | null {
  try {
    const raw = localStorage.getItem(WEATHER_CACHE_KEY);
    if (!raw) return null;
    const parsed: WeatherData = JSON.parse(raw);
    if (!parsed || !parsed.current || !Array.isArray(parsed.daily)) return null;
    // Reject legacy caches missing full 7-day allHourly data so future-day hourly always works
    if (!Array.isArray(parsed.allHourly) || parsed.allHourly.length < 48) return null;
    if (expectedLocation && parsed.location) {
      const dLat = Math.abs(parsed.location.latitude - expectedLocation.latitude);
      const dLon = Math.abs(parsed.location.longitude - expectedLocation.longitude);
      if (dLat > 0.05 || dLon > 0.05) return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function saveCachedWeather(data: WeatherData) {
  try {
    localStorage.setItem(WEATHER_CACHE_KEY, JSON.stringify(data));
    // Dispatch custom event so sidebar badge can update instantly
    window.dispatchEvent(new CustomEvent('kaps:weather_updated', { detail: data }));
  } catch {}
}

export function getSavedWeatherLocation(): WeatherLocation | null {
  try {
    const raw = localStorage.getItem(WEATHER_LOCATION_KEY);
    if (!raw) return null;
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export function saveWeatherLocation(loc: WeatherLocation) {
  try {
    localStorage.setItem(WEATHER_LOCATION_KEY, JSON.stringify(loc));
    window.dispatchEvent(new CustomEvent('kaps:weather_location_changed', { detail: loc }));
  } catch {}
}

export interface SmartWeatherAdvice {
  type: 'rain' | 'temp_drop' | 'tomorrow_cold' | 'tomorrow_warm' | 'uv' | 'wind' | 'calm';
  title: string;
  message: string;
  iconType: 'umbrella' | 'wind' | 'sun' | 'sparkles' | 'thermometer';
  accentColor: string;
}

export interface DayAdviceDetail {
  dayIndex: number;
  dayName: string;
  dateLabel: string;
  weatherLabel: string;
  emoji: string;
  weatherCode: number;
  tempMax: number;
  tempMin: number;
  tempDiffText: string;
  rainProbability: number;
  rainText: string;
  windSpeedMax: number;
  windText: string;
  clothingAdvice: string;
  activityAdvice: string;
  summaryText: string;
}

export interface ThreeDayWeatherAdvice {
  todaySummary: SmartWeatherAdvice;
  tomorrowQuickSummary: string;
  days: DayAdviceDetail[];
  disclaimer: string;
}

export function getSmartWeatherAdvice(weatherData: WeatherData | null): SmartWeatherAdvice {
  if (!weatherData) {
    return {
      type: 'calm',
      title: 'GÜNÜN TAVSİYESİ',
      message: 'Bugün hava dengeli ve sakin görünüyor, günün tadını çıkar!',
      iconType: 'sparkles',
      accentColor: 'text-amber-400'
    };
  }

  const { current, hourly, daily } = weatherData;
  const now = new Date();
  const currentHour = now.getHours();

  // 1. Yağmur ve Şemsiye Uyarısı: Önümüzdeki 6 saat içinde yağış ihtimali %45 ve üzerindeyse
  const next6Hours = (hourly || []).slice(0, 6);
  const rainHourIndex = next6Hours.findIndex(
    (h) => (h.precipitationProbability >= 45 || h.precipitation >= 0.4 || [51, 53, 55, 61, 63, 65, 80, 81, 82, 95, 96].includes(h.weatherCode))
  );

  if (rainHourIndex !== -1) {
    const rainItem = next6Hours[rainHourIndex];
    const hoursAway = rainHourIndex === 0 ? 1 : rainHourIndex + 1;
    const prob = Math.max(rainItem.precipitationProbability || 50, 45);
    return {
      type: 'rain',
      title: 'GÜNÜN TAVSİYESİ',
      message: `Yaklaşık ${hoursAway} saat sonra yağmur bekleniyor (%${prob} ihtimal). Çıkarken şemsiyeni yanına almayı unutma!`,
      iconType: 'umbrella',
      accentColor: 'text-sky-300'
    };
  }

  // 2. Ani Sıcaklık Düşüşü: İlerleyen saatlerde sıcaklık 5°C'den fazla aniden düşüyorsa
  const minUpcomingTemp = next6Hours.reduce(
    (min, h) => (h.temperature < min ? h.temperature : min),
    current.temperature
  );
  if (current.temperature - minUpcomingTemp >= 5) {
    return {
      type: 'temp_drop',
      title: 'GÜNÜN TAVSİYESİ',
      message: `Akşama doğru hava hissedilir şekilde soğuyacak (${minUpcomingTemp}°C). Yanına bir hırka veya ceket alsan iyi olur.`,
      iconType: 'wind',
      accentColor: 'text-indigo-300'
    };
  }

  // 3. Yarın ile Kıyaslama (Saat 17:00 Sonrası)
  if (currentHour >= 17 && daily && daily.length >= 2) {
    const todayAvg = (daily[0].temperatureMax + daily[0].temperatureMin) / 2;
    const tomorrowAvg = (daily[1].temperatureMax + daily[1].temperatureMin) / 2;
    const diff = Math.round(todayAvg - tomorrowAvg);

    if (diff >= 3) {
      return {
        type: 'tomorrow_cold',
        title: 'GÜNÜN TAVSİYESİ',
        message: `Yarın bugüne göre ortalama ${diff}°C daha soğuk olacak, biraz daha kalın giyinmeyi düşünebilirsin.`,
        iconType: 'thermometer',
        accentColor: 'text-blue-300'
      };
    } else if (tomorrowAvg - todayAvg >= 3) {
      return {
        type: 'tomorrow_warm',
        title: 'GÜNÜN TAVSİYESİ',
        message: 'Yarın hava bugünden daha ılık geçecek.',
        iconType: 'sun',
        accentColor: 'text-amber-300'
      };
    }
  }

  // 4. UV / Güneş Uyarısı: Gündüz saatlerinde UV indeksi >= 6 ise
  const maxUvUpcoming = next6Hours.reduce((max, h) => (h.uvIndex > max ? h.uvIndex : max), 0);
  if (current.isDay && (maxUvUpcoming >= 6 || (daily && daily[0]?.uvIndexMax >= 6))) {
    return {
      type: 'uv',
      title: 'GÜNÜN TAVSİYESİ',
      message: 'Öğle saatlerinde güneş oldukça etkili, güneş gözlüğü veya koruyucu kullanmak faydalı olabilir.',
      iconType: 'sun',
      accentColor: 'text-amber-400'
    };
  }

  // 5. Rüzgar Uyarısı: Rüzgar hızı 35 km/s üzerindeyse
  if (current.windSpeed >= 35 || current.windGusts >= 45) {
    return {
      type: 'wind',
      title: 'GÜNÜN TAVSİYESİ',
      message: 'Bugün sert bir rüzgar var, dışarı çıkarken rüzgarlık tercih edebilirsin.',
      iconType: 'wind',
      accentColor: 'text-teal-300'
    };
  }

  // 6. Varsayılan Durum: Kritik bir hava olayı yoksa
  return {
    type: 'calm',
    title: 'GÜNÜN TAVSİYESİ',
    message: 'Bugün hava dengeli ve sakin görünüyor, günün tadını çıkar!',
    iconType: 'sparkles',
    accentColor: 'text-amber-400'
  };
}

export function getDetailed3DayAdvice(weatherData: WeatherData | null): ThreeDayWeatherAdvice {
  const todaySummary = getSmartWeatherAdvice(weatherData);
  const disclaimer = "ⓘ Hava durumu tahminleri meteorolojik modellemelere dayanmaktadır. Özellikle 48 saat sonrasına ait veriler değişkenlik gösterebilir; plan yaparken anlık güncellemeleri kontrol etmeyi unutmayın.";

  if (!weatherData || !weatherData.daily || weatherData.daily.length === 0) {
    return {
      todaySummary,
      tomorrowQuickSummary: "Yarın için hava koşulları değişkenlik gösterebilir; anlık güncellemeleri kontrol edebilirsiniz.",
      days: [],
      disclaimer
    };
  }

  const daily = weatherData.daily;
  const today = daily[0];
  const todayAvg = Math.round((today.temperatureMax + today.temperatureMin) / 2);

  // 1. Gün: Yarın
  const day1 = daily[1] || today;
  const day1Avg = Math.round((day1.temperatureMax + day1.temperatureMin) / 2);
  const diff1 = day1Avg - todayAvg;
  const diff1Max = Math.round(day1.temperatureMax - today.temperatureMax);
  const rain1Prob = day1.precipitationProbabilityMax || 0;
  const meta1 = getWeatherMeta(day1.weatherCode, true);

  const tempDiff1Text = diff1Max < -1 
    ? `Bugüne göre ${Math.abs(diff1Max)}°C daha soğuk` 
    : diff1Max > 1 
      ? `Bugüne göre ${diff1Max}°C daha ılık` 
      : `Bugünle benzer sıcaklıkta (${day1.temperatureMax}°C)`;

  let clothing1 = "Güneşli ama serin, hafif bir ceket veya hırka yeterli olacaktır.";
  if (day1.temperatureMax < 13) {
    clothing1 = "Hissedilir derecede soğuk; kalın bir mont, atkı veya kaban tercih etmelisin.";
  } else if (day1.temperatureMax > 23) {
    clothing1 = "Ilık ve ferah; hafif mevsimlik kıyafetler ve güneş gözlüğü ideal.";
  }
  if (rain1Prob >= 45) {
    clothing1 += " Şemsiyeni veya su geçirmez kapüşonlu bir montu yanına almayı unutma.";
  }

  const rain1Text = rain1Prob >= 50
    ? `Öğleden sonra yağış ihtimali yüksek (%${rain1Prob})`
    : rain1Prob >= 25
      ? `Yer yer hafif yağmur geçişleri olası (%${rain1Prob})`
      : `Belirgin bir yağış beklenmiyor (%${rain1Prob})`;

  const tomorrowQuickSummary = `Yarın bugüne kıyasla ${Math.abs(diff1Max) > 0 ? `${Math.abs(diff1Max)}°C ${diff1Max < 0 ? 'daha soğuk' : 'daha ılık'}` : 'benzer sıcaklıkta'} (${day1.temperatureMin}° / ${day1.temperatureMax}°C)${rain1Prob >= 45 ? ` ve yağış ihtimali yüksek (%${rain1Prob})` : ', belirgin bir yağış beklenmiyor'}; planlarını buna göre yapabilirsin.`;

  const day1Detail: DayAdviceDetail = {
    dayIndex: 1,
    dayName: "Yarın (1. Gün)",
    dateLabel: day1.dayLabel,
    weatherLabel: meta1.label,
    emoji: meta1.emoji,
    weatherCode: day1.weatherCode,
    tempMax: day1.temperatureMax,
    tempMin: day1.temperatureMin,
    tempDiffText: tempDiff1Text,
    rainProbability: rain1Prob,
    rainText: rain1Text,
    windSpeedMax: Math.round(day1.windSpeedMax || 0),
    windText: (day1.windSpeedMax || 0) > 30 ? `Sert rüzgarlı (${Math.round(day1.windSpeedMax)} km/s)` : `Hafif rüzgar (${Math.round(day1.windSpeedMax || 10)} km/s)`,
    clothingAdvice: clothing1,
    activityAdvice: rain1Prob >= 50 ? "Açık hava aktivitelerinde yağmura hazırlıklı olunmalı." : "Dış mekan yürüyüşleri ve günlük işler için elverişli.",
    summaryText: `${tempDiff1Text} geçecek. ${rain1Text}. ${clothing1}`
  };

  // 2. Gün: Sonraki Gün (Yarından Sonra)
  const day2 = daily[2] || day1;
  const meta2 = getWeatherMeta(day2.weatherCode, true);
  const diff2Max = Math.round(day2.temperatureMax - day1.temperatureMax);
  const rain2Prob = day2.precipitationProbabilityMax || 0;

  const tempDiff2Text = diff2Max > 1
    ? `Sıcaklık ${diff2Max}°C yükseliyor (${day2.temperatureMax}°C)`
    : diff2Max < -1
      ? `Sıcaklık ${Math.abs(diff2Max)}°C düşüyor (${day2.temperatureMax}°C)`
      : `Sıcaklık dengeli seyrediyor (${day2.temperatureMin}° / ${day2.temperatureMax}°C)`;

  const wind2Text = (day2.windSpeedMax || 0) > 35
    ? `Kuvvetli rüzgar bekleniyor (${Math.round(day2.windSpeedMax)} km/s)`
    : (day2.windSpeedMax || 0) > 20
      ? `Orta şiddette rüzgar (${Math.round(day2.windSpeedMax)} km/s)`
      : `Rüzgar sakin (${Math.round(day2.windSpeedMax || 8)} km/s)`;

  const day2Detail: DayAdviceDetail = {
    dayIndex: 2,
    dayName: "Sonraki Gün (2. Gün)",
    dateLabel: day2.dayLabel,
    weatherLabel: meta2.label,
    emoji: meta2.emoji,
    weatherCode: day2.weatherCode,
    tempMax: day2.temperatureMax,
    tempMin: day2.temperatureMin,
    tempDiffText: tempDiff2Text,
    rainProbability: rain2Prob,
    rainText: rain2Prob >= 40 ? `Aralıklı yağış görülebilir (%${rain2Prob})` : `Yağış beklenmiyor (%${rain2Prob})`,
    windSpeedMax: Math.round(day2.windSpeedMax || 0),
    windText: wind2Text,
    clothingAdvice: day2.temperatureMax < 15 ? "Rüzgarlık veya mevsimlik ceket önerilir." : "Rahat mevsimlik kıyafetler uygun.",
    activityAdvice: rain2Prob < 35 && (day2.windSpeedMax || 0) < 30 ? "Açık hava planları için dengeli bir gün." : "Rüzgara ve değişken hava şartlarına dikkat edilmeli.",
    summaryText: `${tempDiff2Text}. ${wind2Text}. ${rain2Prob >= 40 ? 'Aralıklı yağmur geçişleri olası.' : 'Genel olarak açık ve sakin bir gün.'}`
  };

  // 3. Gün: 2 Gün Sonrası
  const day3 = daily[3] || day2;
  const meta3 = getWeatherMeta(day3.weatherCode, true);
  const rain3Prob = day3.precipitationProbabilityMax || 0;

  let activity3 = "Açık hava etkinlikleri, yürüyüş ve spor için oldukça elverişli bir gün.";
  if (rain3Prob >= 50) {
    activity3 = "Açık hava planlarını kapalı mekanlara kaydırmayı düşünebilirsin; yağış ihtimali yüksek.";
  } else if (day3.temperatureMax < 10) {
    activity3 = "Soğuk hava dalgası sebebiyle dış mekan aktivitelerinde sıkı giyinilmeli.";
  } else if ((day3.windSpeedMax || 0) >= 35) {
    activity3 = "Sert rüzgar nedeniyle açık alanda rüzgarlık ve koruyucu giysiler önerilir.";
  }

  const day3Detail: DayAdviceDetail = {
    dayIndex: 3,
    dayName: "2 Gün Sonrası (3. Gün)",
    dateLabel: day3.dayLabel,
    weatherLabel: meta3.label,
    emoji: meta3.emoji,
    weatherCode: day3.weatherCode,
    tempMax: day3.temperatureMax,
    tempMin: day3.temperatureMin,
    tempDiffText: `Sıcaklık: ${day3.temperatureMin}° / ${day3.temperatureMax}°C`,
    rainProbability: rain3Prob,
    rainText: rain3Prob >= 45 ? `Yağış ihtimali %${rain3Prob}` : `Yağış ihtimali düşük (%${rain3Prob})`,
    windSpeedMax: Math.round(day3.windSpeedMax || 0),
    windText: `Maks Rüzgar: ${Math.round(day3.windSpeedMax || 12)} km/s`,
    clothingAdvice: day3.temperatureMax > 20 ? "Ilık ve güneşli, hafif kıyafetler." : "Mevsim standartlarında giyinilmesi önerilir.",
    activityAdvice: activity3,
    summaryText: `Genel hava eğilimi: ${meta3.label}. ${activity3}`
  };

  return {
    todaySummary,
    tomorrowQuickSummary,
    days: [day1Detail, day2Detail, day3Detail],
    disclaimer
  };
}


