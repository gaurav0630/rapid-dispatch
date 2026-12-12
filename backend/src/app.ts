import express, { type Express } from 'express';
import cors from 'cors';

// createApp() is separate from index.ts so tests can build the app without opening a port.
export function createApp(): Express {
  const app = express();
  app.use(cors());
  app.use(express.json());

  app.get('/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  return app;
}
