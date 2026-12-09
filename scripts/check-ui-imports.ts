// CI guard (6.13): nothing in packages/ui may import the database, server-only code or private env,
// so the shared screens can also run from the apps' local copy offline.
import { Glob } from 'bun';

const FORBIDDEN = [
	/from ['"]@gp\/db/,
	/from ['"]@gp\/server/,
	/from ['"]@gp\/sidecar/,
	/#lib\/server/,
	/\$app\/env\/private/,
	/\$env\/(static|dynamic)\/private/,
	/bun:sqlite/,
];
const bad: string[] = [];
for await (const file of new Glob('packages/ui/src/**/*.{ts,svelte}').scan('.')) {
	const text = await Bun.file(file).text();
	for (const re of FORBIDDEN) if (re.test(text)) bad.push(`${file}: ${re.source}`);
}
if (bad.length) {
	console.error(`packages/ui must not import server code:\n  ${bad.join('\n  ')}`);
	process.exit(1);
}
console.log('packages/ui imports are clean');
