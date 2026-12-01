// Express API routes for KapsApp Multi-Source Snow Forecast & Cached Weather Data

import type { Express, Request, Response } from "express";
import { resolveAyvalikUser } from "./ayvalikAuth";
import {
  createSnowForecastService,
  sanitizeLocationName,
  validateCoordinates,
  type SnowServiceDependencies,
} from "./snowForecastService";

export interface WeatherRouteOptions extends SnowServiceDependencies {
  /** Optional custom auth resolver for unit/integration testing */
  resolveUser?: (req: Request) => Promise<any>;
}

export function registerWeatherRoutes(app: Express, db: any, options: WeatherRouteOptions = {}) {
  const snowService = createSnowForecastService(options);
  const resolveUser = options.resolveUser ?? ((req: Request) => resolveAyvalikUser(req, db));

  app.get("/api/weather/snow-forecast", async (req: Request, res: Response) => {
    res.setHeader("Cache-Control", "private, no-store");
    try {
      const user = await resolveUser(req);
      if (!user) {
        return res.status(401).json({
          success: false,
          error: "Kar tahmini verilerini görüntülemek için giriş yapmanız gerekiyor.",
        });
      }

      const coords = validateCoordinates(req.query.lat, req.query.lon);
      if (!coords) {
        return res.status(400).json({
          success: false,
          error: "Geçersiz konum koordinatları. Enlem (-90..90) ve boylam (-180..180) gereklidir.",
        });
      }

      const name = sanitizeLocationName(req.query.name);
      const city = req.query.city ? sanitizeLocationName(req.query.city) : undefined;
      const district = req.query.district ? sanitizeLocationName(req.query.district) : undefined;
      const country = req.query.country ? sanitizeLocationName(req.query.country) : undefined;
      const forceRefresh = req.query.force === "1" || req.query.refresh === "1";

      const report = await snowService.getSnowForecast({
        lat: coords.lat,
        lon: coords.lon,
        name,
        city,
        district,
        country,
        forceRefresh,
      });

      return res.json({
        success: true,
        report,
      });
    } catch (err: any) {
      console.error("[WeatherRoutes] Snow forecast error:", err?.message || err);
      return res.status(503).json({
        success: false,
        error: "Kar tahmini servisleri şu anda yanıt vermiyor. Lütfen birkaç dakika sonra tekrar deneyin.",
      });
    }
  });

  return { snowService };
}
