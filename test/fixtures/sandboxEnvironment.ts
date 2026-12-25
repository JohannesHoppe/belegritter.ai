/** Läuft in der Abschottung und meldet, was dort aus der Umgebung ankommt. */
process.stdin.resume().on('end', () => console.log(JSON.stringify(Object.keys(process.env))));
