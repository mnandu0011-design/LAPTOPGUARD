import test from 'node:test';
import assert from 'node:assert/strict';
import { parseIntent } from '../src/services/voiceIntents.js';

const cases = [
  ['Where is my laptop?', 'where'], ['where is my laptop', 'where'], ['Find my laptop', 'ring'], ['Locate my device', 'where'],
  ['Make my laptop ring', 'ring'], ['make my laptop ring please', 'ring'], ['Stop laptop sound', 'stop'], ['stop the sound', 'stop'],
  ['Show laptop location', 'where'], ['Check laptop status', 'status'], ['what is my laptop status', 'status'],
];
for (const [text, id] of cases) test(`"${text}" -> ${id}`, () => assert.equal(parseIntent(text)?.id, id));
test('unsupported phrases are not commands', () => {
  for (const t of ['', 'what is the weather', 'play some music', 'hello', 'delete my laptop']) assert.equal(parseIntent(t), null, t);
});
