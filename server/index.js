import { createApp } from './app.js';

const { server, config } = createApp();

server.listen(config.port, () => {
  console.log(`TaskFlow server listening on http://localhost:${config.port}`);
});
