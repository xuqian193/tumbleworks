// Tumbleworks — config.js
// Every tuning number in one place, so balance changes never touch the engine.

export const VIEW = { W: 1280, H: 720 };

export const WORLD = {
  gravity: 1400,
  groundY: 620, // top of the ground strip (toolbar starts at 656)
  wallThickness: 60,
  maxBodies: 140,
  maxJoints: 120,
};

export const CHALLENGES = [
  {
    id: 'bridge',
    name: 'Bridge the Gap',
    short: 'Bridge',
    brief: 'Span the chasm with your own parts. Then drive the cart across — if the bridge holds, you win.',
    budget: 14,
    par: 9,
    winText: 'The cart made it across!',
  },
  {
    id: 'tower',
    name: 'Tower Up',
    short: 'Tower',
    brief: 'Build a tower whose top reaches the ribbon (y = 240) and survives 5 seconds of wind without falling below it.',
    budget: 18,
    par: 12,
    winText: 'Tower standing tall!',
  },
  {
    id: 'knockdown',
    name: 'Knockdown',
    short: 'Knockdown',
    brief: 'A wrecking ball hangs over the brick tower. Build a launcher — or just drop something heavy — and knock the crown off its perch.',
    budget: 10,
    par: 6,
    winText: 'Crown down! Demolition complete.',
  },
];

export const TOOL_DEFS = [
  { id: 'plank-wood', key: '1', name: 'Wood plank', desc: 'Light beam.', material: 'wood', shape: 'plank', w: 120, h: 14 },
  { id: 'plank-steel', key: '2', name: 'Steel beam', desc: 'Heavy, stiff.', material: 'steel', shape: 'plank', w: 120, h: 12 },
  { id: 'brick', key: '3', name: 'Brick', desc: 'Heavy block.', material: 'brick', shape: 'box', w: 54, h: 40 },
  { id: 'ball', key: '4', name: 'Bouncy ball', desc: 'Bounces.', material: 'rubber', shape: 'ball', r: 22 },
  { id: 'wheel', key: '5', name: 'Wheel', desc: 'Rolls freely.', material: 'rubber', shape: 'wheel', r: 26 },
  { id: 'rope', key: '6', name: 'Rope', desc: 'Tie two parts.', material: 'rope', shape: 'rope' },
  { id: 'pin', key: '7', name: 'Anchor pin', desc: 'Pin to the sky.', material: 'steel', shape: 'pin' },
  { id: 'grab', key: '8', name: 'Grab hand', desc: 'Drag anything.', material: 'wood', shape: 'grab' },
  { id: 'erase', key: '9', name: 'Eraser', desc: 'Remove a part.', material: 'wood', shape: 'erase' },
];

export const AUDIO = {
  musicNotes: [0, 3, 5, 7, 10, 12, 10, 7, 5, 3], // pentatonic steps, A minor
  musicBpm: 96,
};
