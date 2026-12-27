// reads raw keys as a full-screen console program does, and notes every chunk
const fs = require('fs'); const name = process.argv[2];
fs.writeFileSync(`C:/t/${name}.pid`, String(process.pid)); fs.writeFileSync(`C:/t/${name}.env`, JSON.stringify({ mark: process.env.TRIAL_MARK ?? null, dirty: process.env.TRIAL_DIRTY ?? null, wt: !!process.env.WT_SESSION, cwd: process.cwd(), cols: process.stdout.columns }));
process.stdin.setRawMode(true); process.stdout.write(`\x1b[?2004hSCREEN-${name} ready Привет\r\n`);
process.stdin.on('data', (d) => { fs.appendFileSync(`C:/t/${name}.keys`, `${JSON.stringify(d.toString('utf8'))}\n`); process.stdout.write(`got ${d.length}\r\n`); });
setInterval(() => {}, 1000);
