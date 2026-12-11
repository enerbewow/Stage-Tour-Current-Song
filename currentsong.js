#!/usr/bin/env node
// currentsong.js - watches a RebirthClient Player.log and writes currentsong.txt
//
// Usage:  node currentsong.js
// Settings are read from settings.txt (next to this script). No dependencies, Node.js 16+.

const fs = require('fs');
const path = require('path');
const os = require('os');

// ---------- Settings ----------

const settingsPath = path.join(__dirname, 'settings.txt');
const DEFAULT_SETTINGS = `# currentsong settings
# Type paths exactly as they appear in Explorer, no quotes or escaping needed.
# Lines starting with # are ignored.

# Folder that contains Player.log (you can also put the full path to the .log file).
# Leave empty to use the default for the current Windows user:
#   %USERPROFILE%\\AppData\\LocalLow\\RedOctane Games\\Stage Tour
playerLogFolder=

# Folder where currentsong.txt is written. Leave empty to use the same folder as this script.
outputFolder=
`;

function loadSettings() {
  if (!fs.existsSync(settingsPath)) {
    fs.writeFileSync(settingsPath, DEFAULT_SETTINGS, 'utf8');
    console.log(`Created ${settingsPath}`);
  }
  const s = { playerLogFolder: '', outputFolder: '' };
  const text = fs.readFileSync(settingsPath, 'utf8').replace(/^\uFEFF/, '');
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq < 0) continue;
    const key = line.slice(0, eq).trim();
    let value = line.slice(eq + 1).trim().replace(/^["']|["']$/g, '');
    if (key in s) s[key] = value;
  }
  return s;
}

const settings = loadSettings();

// Lets you use things like %USERPROFILE% in settings
function expandEnv(p) {
  return p.replace(/%([^%]+)%/g, (m, name) => process.env[name] ?? m);
}

// Default works on every Windows PC: <user profile>\AppData\LocalLow\RedOctane Games\Stage Tour
const defaultLogFolder = path.join(os.homedir(), 'AppData', 'LocalLow', 'RedOctane Games', 'Stage Tour');

let logPath = path.resolve(settings.playerLogFolder ? expandEnv(settings.playerLogFolder) : defaultLogFolder);
if (!/\.log$/i.test(logPath)) logPath = path.join(logPath, 'Player.log');

const outDir = settings.outputFolder ? path.resolve(expandEnv(settings.outputFolder)) : __dirname;
const outPath = path.join(outDir, 'currentsong.txt');
const songsPath = path.join(__dirname, 'songs.txt');
const POLL_MS = 500;

try {
  fs.mkdirSync(outDir, { recursive: true });
} catch (e) {
  console.error(`Cannot create output folder ${outDir}: ${e.message}`);
  process.exit(1);
}

// ---------- Song list ----------

// lowercase, remove accents, drop everything that isn't a-z / 0-9
function norm(s) {
  return s
    .replace(/Æ/g, 'AE').replace(/æ/g, 'ae')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

const songMap = new Map(); // normalized "artistsong" -> { artist, song }

function loadSongs() {
  songMap.clear();
  let text = '';
  try {
    text = fs.readFileSync(songsPath, 'utf8');
  } catch (e) {
    console.warn(`Could not read song list (${songsPath}): ${e.message}`);
    return;
  }
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.replace(/^\uFEFF/, '');
    if (!line.trim()) continue;
    const idx = line.indexOf('\t');
    if (idx < 0) continue;
    const artist = line.slice(0, idx).trim();
    const song = line.slice(idx + 1).trim();
    const entry = { artist, song };
    const artistNoFeat = artist.replace(/\s+feat\..*$/i, '');
    songMap.set(norm(artist) + norm(song), entry);
    songMap.set(norm(artistNoFeat) + norm(song), entry); // in case the ID leaves out "feat. ..."
  }
  console.log(`Loaded ${songMap.size} song keys from ${songsPath}`);
}

function lookupSong(songId) {
  const hit = songMap.get(norm(songId));
  if (hit) return hit;
  // Fallback: ID is "artist_song" -> try ignoring extra text in the artist part
  const us = songId.indexOf('_');
  if (us > 0) {
    const idArtist = norm(songId.slice(0, us));
    const idSong = norm(songId.slice(us + 1));
    for (const [, e] of songMap) {
      if (norm(e.song) === idSong && norm(e.artist).startsWith(idArtist)) return e;
    }
  }
  return null;
}

// ---------- State + output ----------

let speed = 100;
let current = ''; // text that should be in currentsong.txt
let lastWritten = null;

function writeIfChanged() {
  if (current === lastWritten) return;
  try {
    fs.writeFileSync(outPath, current, 'utf8');
    lastWritten = current;
    console.log(current ? `Now playing: ${current}` : 'Cleared currentsong.txt');
  } catch (e) {
    console.error(`Failed to write ${outPath}: ${e.message}`);
  }
}

function handleLine(line) {
  let m;

  if (line.includes('Loading game...')) {
    speed = 100;
    current = '';
    return;
  }
  if (line.includes('Ending performance tracking replay...')) { // song finished
    current = '';
    return;
  }
  if (line.includes('Starting the UnloadVenueRoutine')) { // quit from song
    current = '';
    return;
  }
  if (line.includes('Initializing gameplay...')) {
    speed = 100;
    return;
  }
  if ((m = line.match(/Speed Percentage:\s*(\d+(?:\.\d+)?)\s*%/))) {
    speed = parseFloat(m[1]);
    return;
  }
  if ((m = line.match(/Song ID:\s*(\S+)/))) {
    const id = m[1];
    const entry = lookupSong(id);
    let text = entry ? `${entry.artist} - ${entry.song}` : id; // unknown song: show raw ID
    if (!entry) console.warn(`Song ID not in song list: ${id}`);
    if (speed > 100) text += ` (${Number.isInteger(speed) ? speed : speed.toFixed(1)}%)`;
    current = text;
  }
}

// ---------- Log tailing ----------

let position = 0;
let leftover = '';
let warnedMissing = false;

function readNew() {
  let stat;
  try {
    stat = fs.statSync(logPath);
    warnedMissing = false;
  } catch {
    if (!warnedMissing) {
      console.warn(`Log not found yet: ${logPath} (waiting...)`);
      warnedMissing = true;
    }
    return;
  }

  if (stat.size < position) { // log was recreated (new game launch)
    position = 0;
    leftover = '';
    speed = 100;
    current = '';
  }
  if (stat.size === position) return;

  const fd = fs.openSync(logPath, 'r');
  try {
    const len = stat.size - position;
    const buf = Buffer.alloc(len);
    fs.readSync(fd, buf, 0, len, position);
    position = stat.size;

    const text = leftover + buf.toString('utf8');
    const lines = text.split(/\r?\n/);
    leftover = lines.pop(); // possibly incomplete last line
    for (const line of lines) handleLine(line);
  } finally {
    fs.closeSync(fd);
  }
  writeIfChanged();
}

loadSongs();
console.log(`Watching: ${logPath}`);
console.log(`Writing:  ${outPath}`);

// Reads the whole existing log first, so it picks up a song that's already playing.
readNew();
writeIfChanged();
setInterval(readNew, POLL_MS);
