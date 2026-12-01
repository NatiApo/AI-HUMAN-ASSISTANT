import { createApp } from './app.js';
import { llmConfigured, providerName } from './providers/llm.js';

if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32 || process.env.JWT_SECRET.startsWith('change_this')) {
  console.error('JWT_SECRET is missing, too short or still the example value. Use 32+ random characters (setup-windows.ps1 makes one). See backend/.env.example');
  process.exit(1);
}
for (const k of ['DB_HOST', 'DB_USER', 'DB_PASSWORD', 'DB_NAME']) {
  if (!process.env[k]) { console.error(`${k} is missing. See backend/.env.example`); process.exit(1); }
}
const port = Number(process.env.PORT || 4000);
createApp().listen(port, '0.0.0.0', () => {
  console.log(`AI HUMAN is running on port ${port}`);
  if (!llmConfigured()) console.warn(`Warning: the AI key for "${providerName()}" is not set, so chat will not answer yet.`);
});
