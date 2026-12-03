import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { AgentHttpError, runBiChatAgent } from './server/agent.ts';
import type { ChatHistoryTurn } from './server/agent.ts';
import type { BigQueryConfigInput, BiFilterInput } from './server/bigqueryTools.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT) || 3000;
  const isProd = process.env.NODE_ENV === 'production';

  app.disable('x-powered-by');

  app.use('/api', (_req, res, next) => {
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    next();
  });

  app.use('/api', express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => {
    return res.status(200).json({
      ok: true,
      hasGeminiKey: Boolean(process.env.GEMINI_API_KEY?.trim()),
      mode: isProd ? 'production' : 'development',
    });
  });

  app.post(['/api/chat', '/api/chat/'], async (req, res) => {
    try {
      const authHeader = req.headers.authorization;
      const accessToken =
        typeof authHeader === 'string' && authHeader.startsWith('Bearer ')
          ? authHeader.slice(7).trim()
          : '';

      if (!accessToken) {
        return res.status(401).json({
          error: {
            code: 'MISSING_OAUTH_TOKEN',
            message:
              'Sesión OAuth requerida. Conecta con Google en el dashboard antes de usar el asistente.',
          },
        });
      }

      const body = (req.body ?? {}) as {
        message?: unknown;
        history?: unknown;
        config?: unknown;
        filters?: unknown;
        activeSection?: unknown;
      };

      const message = typeof body.message === 'string' ? body.message.trim() : '';
      if (!message) {
        return res.status(400).json({
          error: {
            code: 'INVALID_REQUEST',
            message: 'El mensaje de consulta no puede estar vacío.',
          },
        });
      }

      const history: ChatHistoryTurn[] = Array.isArray(body.history)
        ? body.history
            .filter(
              (item): item is ChatHistoryTurn =>
                Boolean(item) &&
                typeof item === 'object' &&
                ((item as { role?: unknown }).role === 'user' ||
                  (item as { role?: unknown }).role === 'assistant') &&
                typeof (item as { text?: unknown }).text === 'string'
            )
            .slice(-10)
        : [];

      const rawConfig = (body.config ?? {}) as Partial<BigQueryConfigInput>;
      const config: BigQueryConfigInput = {
        projectId: String(rawConfig.projectId ?? 'gen-lang-client-0392910219'),
        datasetId: String(rawConfig.datasetId ?? 'analisis'),
        viewName: String(rawConfig.viewName ?? 'ventas_integradas'),
        location: String(rawConfig.location ?? 'EU'),
      };

      const rawFilters = (body.filters ?? {}) as Partial<BiFilterInput>;
      const filters: BiFilterInput = {
        dateFrom: String(rawFilters.dateFrom ?? ''),
        dateTo: String(rawFilters.dateTo ?? ''),
        granularity:
          rawFilters.granularity === 'day' ||
          rawFilters.granularity === 'week' ||
          rawFilters.granularity === 'month'
            ? rawFilters.granularity
            : 'month',
        system:
          rawFilters.system === 'ERP' || rawFilters.system === 'SHOP'
            ? rawFilters.system
            : 'ALL',
        channel: String(rawFilters.channel ?? 'ALL'),
        country: String(rawFilters.country ?? 'ALL'),
        region: String(rawFilters.region ?? 'ALL'),
        status: String(rawFilters.status ?? 'ALL'),
        validityMode:
          rawFilters.validityMode === 'all' || rawFilters.validityMode === 'excluded_only'
            ? rawFilters.validityMode
            : 'valid_only',
        search: String(rawFilters.search ?? ''),
      };

      const activeSection =
        typeof body.activeSection === 'string' ? body.activeSection : 'dashboard';

      const output = await runBiChatAgent({
        accessToken,
        message,
        history,
        config,
        filters,
        activeSection,
      });

      return res.status(200).json(output);
    } catch (err: unknown) {
      if (err instanceof AgentHttpError) {
        return res.status(err.status).json({
          error: {
            code: err.code,
            message: err.message,
            ...(err.details ? { details: err.details } : {}),
          },
        });
      }

      const fallbackMessage =
        err instanceof Error
          ? err.message
          : 'Error inesperado al procesar la consulta del agente BI.';
      return res.status(500).json({
        error: {
          code: 'AGENT_INTERNAL_ERROR',
          message: fallbackMessage,
        },
      });
    }
  });

  app.use('/api', (req, res) => {
    return res.status(404).json({
      error: {
        code: 'API_ROUTE_NOT_FOUND',
        message: `Ruta de API no encontrada: ${req.method} ${req.originalUrl}`,
      },
    });
  });

  app.use(
    (
      err: unknown,
      req: express.Request,
      res: express.Response,
      next: express.NextFunction
    ) => {
      if (req.path.startsWith('/api')) {
        const isSyntax =
          err instanceof SyntaxError && 'status' in err && (err as { status?: number }).status === 400;
        return res.status(isSyntax ? 400 : 500).json({
          error: {
            code: isSyntax ? 'INVALID_JSON_BODY' : 'API_MIDDLEWARE_ERROR',
            message: isSyntax
              ? 'El cuerpo de la petición no es un JSON válido.'
              : err instanceof Error
                ? err.message
                : 'Error interno en el servidor API.',
          },
        });
      }
      return next(err);
    }
  );

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build dist/index.html not found.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Conservas del Andarax BI server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
