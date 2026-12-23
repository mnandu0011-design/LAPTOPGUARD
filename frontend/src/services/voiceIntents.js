// Pure speech-to-command mapping. Understanding the words is NOT success: the Voice page only reports
// success after the laptop agent acknowledges the command.
export const COMMANDS = [
  { id: 'stop', label: 'Stop laptop sound', example: 'Stop laptop sound' },
  { id: 'status', label: 'Check laptop status', example: 'Check laptop status' },
  { id: 'where', label: 'Show laptop location', example: 'Where is my laptop? / Locate my device / Show laptop location' },
  { id: 'ring', label: 'Make the laptop ring', example: 'Find my laptop / Make my laptop ring' },
];
const THING = '(laptop|computer|device|notebook|pc)';
export function parseIntent(text) {
  const t = String(text || '').toLowerCase().replace(/[?.!,]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!t) return null;
  if (new RegExp(`\\b(stop|silence|cancel|quiet|end|turn off|switch off)\\b.*\\b(sound|ring|ringing|alarm|beep|alert|${THING})\\b`).test(t)) return COMMANDS[0];
  if (new RegExp(`\\b(check|show|what is|what's|get|tell me)\\b.*\\b(status|state|health)\\b`).test(t) || new RegExp(`\\b${THING}\\b.*\\bstatus\\b`).test(t)) return COMMANDS[1];
  if (new RegExp(`\\bwhere\\b.*\\b${THING}\\b|\\blocate\\b|\\b(show|open|display)\\b.*\\blocation\\b|\\btrack\\b.*\\b${THING}\\b`).test(t)) return COMMANDS[2];
  if (new RegExp(`\\bfind\\b.*\\b${THING}\\b|\\b(ring|beep|play|sound)\\b.*\\b${THING}\\b|\\bmake\\b.*\\b${THING}\\b.*\\b(ring|beep|sound)\\b|\\bring\\b.*\\b(my|the)\\b`).test(t)) return COMMANDS[3];
  return null;
}
