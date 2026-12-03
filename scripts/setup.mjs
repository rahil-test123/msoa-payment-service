import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
if (existsSync('.env')) {
  console.log('.env already exists; configuration preserved.');
} else {
  writeFileSync('.env', readFileSync('.env.example', 'utf8').replace(
    'replace-with-one-shared-random-key-of-at-least-32-characters', randomBytes(32).toString('hex')));
  console.log('Created .env with a random internal key. Do not commit this file.');
}
