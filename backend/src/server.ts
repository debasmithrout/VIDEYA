import { buildApp } from './app.js';
import { loadEnv } from './config/env.js';

async function startServer(): Promise<void> {
  const env = loadEnv();
  const app = await buildApp({ env });

  let shuttingDown = false;

  const shutdown = async (signal: string): Promise<void> => {
    if (shuttingDown) return;
    shuttingDown = true;

    app.log.info({ signal }, 'Graceful shutdown initiated');
    try {
      await app.close();
      app.log.info('VIDEYA backend server closed cleanly');
      process.exit(0);
    } catch (err) {
      app.log.error({ err }, 'Error during graceful shutdown');
      process.exit(1);
    }
  };

  process.on('SIGINT', () => {
    void shutdown('SIGINT');
  });
  process.on('SIGTERM', () => {
    void shutdown('SIGTERM');
  });

  try {
    await app.listen({ host: env.host, port: env.port });
    app.log.info(
      {
        host: env.host,
        port: env.port,
        apiPrefix: env.apiPrefix,
        environment: env.nodeEnv,
      },
      'VIDEYA backend server listening'
    );
  } catch (err) {
    app.log.fatal({ err }, 'Failed to start VIDEYA backend server');
    process.exit(1);
  }
}

void startServer();
