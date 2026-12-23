import fs from 'node:fs';
const publicFiles=['index.html','app.html','style.css','landing.css','app.js','engine.js','schematic.js','spice.js'];fs.mkdirSync('dist',{recursive:true});for(const name of publicFiles)fs.copyFileSync(`src/${name}`,`dist/${name}`);console.log('Built CircuitFlow v1.0 client assets.');
